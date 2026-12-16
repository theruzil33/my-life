package com.theruzil.finance.operation;

import static org.assertj.core.api.Assertions.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import com.theruzil.finance.account.*;
import com.theruzil.finance.account.AccountService.*;
import com.theruzil.finance.category.*;
import com.theruzil.finance.operation.dto.OperationRequest;
import com.theruzil.finance.balance.BalanceService;

@SpringBootTest
class OperationRepositoryTest {
    @Autowired AccountService service;
    @Autowired Accounts accounts;
    @Autowired BalanceService balances;
    @Autowired CategoryRepository categories;
    @Autowired OperationService operations;
    @Autowired TransferService transfers;
    @Autowired MovementRepository movements;
    long user, card, bank, category;
    LocalDate day;

    @BeforeEach
    void setup() {
        user = java.util.concurrent.ThreadLocalRandom.current().nextLong(10000000, Long.MAX_VALUE);
        day = accounts.today();
        card = balances.get(user).accounts().get(0).id();
        bank = service.save(user,null,new Settings("Банк",null,null,BigDecimal.TEN,false,false)).id();
        category = categories.save(new Category(user,CategoryType.EXPENSE,"Еда",null,Instant.now())).getId();
    }

    private OperationRequest purchase(boolean topUp) {
        return new OperationRequest(category,day,BigDecimal.ONE,card,"Обед",
                topUp ? new OperationRequest.TopUp(bank, BigDecimal.TEN) : null);
    }

    @Test
    void linksAreOptionalAndOneTransferHasTwoDirections() {
        var op = operations.save(user,null,purchase(true));
        assertThat(balances.get(user).totalBalance()).isEqualByComparingTo("9");
        assertThat(balances.get(user).availableBalance()).isEqualByComparingTo("9");
        assertThat(movements.list(user,day,null)).hasSize(2);
        assertThat(movements.list(user,null,bank)).hasSize(1);
        assertThat(operations.list(user,day,day,bank)).isEmpty();
        assertThat(operations.save(user,op.id(),purchase(false)).transferId()).isEqualTo(op.transferId());
        operations.delete(user,op.id(),null);
        assertThat(transfers.list(user)).hasSize(1);
        transfers.delete(user,op.transferId());
        var next = operations.save(user,null,purchase(true));
        operations.delete(user,next.id(),next.transferId());
        assertThat(movements.list(user,day,null)).isEmpty();
    }

    @Test
    void archiveRequiresConfirmedBalanceAndProtectsBothSides() {
        operations.save(user,null,purchase(false));
        service.archive(user,card,new Archive(BigDecimal.ONE.negate(),bank,bank));
        assertThat(balances.get(user).accounts()).hasSize(1);
        var transfer = transfers.list(user).get(0);
        assertThatThrownBy(() -> transfers.delete(user,transfer.id())).isInstanceOf(OperationNotFoundException.class);
        service.restore(user,card);
        service.order(user,java.util.List.of(bank,card));
        assertThat(balances.get(user).accounts().get(0).main()).isTrue();
        service.reconcile(user,card,new Reconciliation(BigDecimal.ZERO,BigDecimal.TEN,"Сверка"));
        service.reconcile(user,card,new Reconciliation(BigDecimal.TEN,BigDecimal.TEN,null));
        assertThat(movements.list(user,null,card)).hasSize(3);
        assertThat(balances.get(user).totalBalance()).isEqualByComparingTo("19");
    }

    @Test
    void importOnlyUpdatesImportedEntry() {
        operations.save(user,null,purchase(false));
        operations.importEntry(user,purchase(false));
        operations.importEntry(user,purchase(false));
        assertThat(operations.list(user,day,day,card)).hasSize(2);
        assertThat(balances.get(user).availableBalance()).isEqualByComparingTo("-2");
    }

    @Test
    void changingPaymentAccountUnlinksWithoutMovingMoneyTwice() {
        var original = operations.save(user,null,purchase(true));
        var edit = new OperationRequest(category,day,BigDecimal.ONE,bank,"Обед",null);
        assertThat(operations.save(user,original.id(),edit).transferId()).isNull();
        assertThat(transfers.list(user)).hasSize(1);
        assertThat(balances.get(user).availableBalance()).isEqualByComparingTo("10");
        assertThat(balances.get(user).totalBalance()).isEqualByComparingTo("9");
    }

    @Test
    void rejectsForeignTargetsAndFutureMovementsWhenArchiving() {
        long foreign = balances.get(user + 1).accounts().get(0).id();
        var invalid = new TransferService.Transfer(null,card,foreign,day,BigDecimal.ONE,null);
        assertThatThrownBy(() -> transfers.save(user,null,invalid)).isInstanceOf(OperationNotFoundException.class);
        transfers.save(user,null,new TransferService.Transfer(null,card,bank,day.plusDays(1),BigDecimal.ONE,null));
        assertThatThrownBy(() -> service.archive(user,card,new Archive(BigDecimal.ZERO,null,bank)))
                .isInstanceOf(Accounts.Conflict.class);
        assertThat(balances.get(user).accounts()).hasSize(2);
        assertThat(movements.list(user+1,null,card)).isEmpty();
    }

    @Test
    void switchesMainAccountAndRestoresWithoutTakingOverDefault() {
        service.save(user,bank,new Settings("Банк",null,null,BigDecimal.TEN,true,false));
        assertThat(balances.get(user).accounts().stream().filter(Account::main).map(Account::id))
                .containsExactly(bank);
        service.archive(user,bank,new Archive(BigDecimal.TEN,card,card));
        service.restore(user,bank);
        assertThat(balances.get(user).accounts().stream().filter(Account::main).map(Account::id))
                .containsExactly(card);
        assertThat(balances.get(user).availableBalance()).isEqualByComparingTo("10");
    }
}

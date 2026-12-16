package com.theruzil.finance.account;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import com.theruzil.finance.account.AccountService.Archive;
import com.theruzil.finance.account.AccountService.Reconciliation;
import com.theruzil.finance.balance.InvalidBalanceDataException;

class AccountServiceTest {
    private final Accounts accounts = mock(Accounts.class);
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final TransferService transfers = mock(TransferService.class);
    private final AccountService service = new AccountService(accounts, db, transfers);
    private final LocalDate today = LocalDate.of(2026, 12, 15);

    @BeforeEach
    void setup() {
        when(accounts.today()).thenReturn(today);
        when(accounts.list(1, today)).thenReturn(List.of(
                new Account(2L,"Основной","","",true,true,false,BigDecimal.ZERO,BigDecimal.TEN)));
    }

    @Test
    void rejectsStaleReconciliationAndArchiveBeforeWriting() {
        assertThatThrownBy(() -> service.reconcile(1,2,new Reconciliation(BigDecimal.ZERO,BigDecimal.ONE,null)))
                .isInstanceOf(Accounts.Conflict.class);
        assertThatThrownBy(() -> service.archive(1,2,new Archive(BigDecimal.ZERO,3L,3L)))
                .isInstanceOf(Accounts.Conflict.class);
        verifyNoInteractions(db, transfers);
    }

    @Test
    void zeroDifferenceDoesNotCreateAnEntry() {
        service.reconcile(1,2,new Reconciliation(BigDecimal.TEN,new BigDecimal("10.00"),null));
        verifyNoInteractions(db);
    }

    @Test
    void cannotArchiveTheOnlyMainAccountOrDeleteIt() {
        when(db.queryForObject(anyString(), eq(Long.class), eq(1L), eq(2L), eq(today))).thenReturn(0L);
        assertThatThrownBy(() -> service.archive(1,2,new Archive(BigDecimal.TEN,3L,null)))
                .isInstanceOf(InvalidBalanceDataException.class);
        assertThatThrownBy(() -> service.delete(1,2)).isInstanceOf(Accounts.Conflict.class);
        verifyNoInteractions(transfers);
    }

    @Test
    void cannotUseTheSameAccountForBothSides() {
        var request = new TransferService.Transfer(null,2L,2L,today,BigDecimal.ONE,null);
        assertThatThrownBy(() -> new TransferService(accounts,db).save(1,null,request))
                .isInstanceOf(com.theruzil.finance.operation.InvalidOperationDataException.class);
        verifyNoInteractions(db);
    }
}

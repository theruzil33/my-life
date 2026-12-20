package com.theruzil.finance.loan;

import com.theruzil.finance.account.*;
import com.theruzil.finance.category.*;
import com.theruzil.finance.loan.LoanService.*;
import com.theruzil.finance.loan.LoanBook.*;
import com.theruzil.finance.operation.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.assertj.core.api.Assertions.*;
import static java.math.BigDecimal.*;

@SpringBootTest
@AutoConfigureMockMvc
class LoansTest {
    @Autowired LoanService service;
    @Autowired LoanBook book;
    @Autowired LoanController controller;
    @Autowired AccountService accounts;
    @Autowired Accounts store;
    @Autowired OperationService operations;
    @Autowired TransferService transfers;
    @Autowired CategoryRepository categories;
    @Autowired MockMvc api;
    @Autowired org.springframework.jdbc.core.JdbcTemplate db;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
    long user, account, category;
    LocalDate today;
    Schedule schedule;
    long id;

    @BeforeEach void setup() {
        user=ThreadLocalRandom.current().nextLong(10000000,Long.MAX_VALUE);
        today=store.today();
        account=store.initialize(user,today).get(0).id();
        accounts.save(user,account,new AccountService.Settings("Счёт",null,null,valueOf(1000),true,true));
        category=categories.save(new Category(user,CategoryType.EXPENSE,"Кредиты",null,Instant.now())).getId();
        service.configure(user,new Settings(account,category,today,LocalTime.MIDNIGHT,true));
        schedule=new Schedule(UUID.randomUUID().toString(),valueOf(300),List.of(
                new Schedule.Row(today.minusMonths(1),valueOf(110),valueOf(200)),
                new Schedule.Row(today,valueOf(110),valueOf(100)),
                new Schedule.Row(today.plusMonths(1),valueOf(110),ZERO)));
        id=service.save(user,contract(null,0,schedule));
    }

    Contract contract(Long target,long revision,Schedule rows) {
        return new Contract(target,revision,null,"LOAN",TEN,true,rows,null,null);
    }

    Loan loan() { return book.read(user).find(id); }

    @Test void raceCorrectionCancellationAndRepeat() throws Exception {
        var before=loan();
        long due=before.rows().get(1).id();
        assertThat(before.name()).isEqualTo("Сбер 300");
        assertThat(before.debt()).isEqualByComparingTo("200");
        assertThat(controller.plan(user,today).amount()).isEqualByComparingTo("110");
        var pool=Executors.newFixedThreadPool(2);
        try {
            Runnable run=()->service.automatic(user,id,due);
            var first=pool.submit(run);
            var second=pool.submit(run);
            first.get();
            second.get();
        } finally { pool.shutdownNow(); }
        var entries=operations.list(user,today,today,null);
        assertThat(entries).hasSize(1);
        assertThat(entries.get(0).loanSource()).isEqualTo("AUTO");
        assertThat(loan().debt()).isEqualByComparingTo("100");
        assertThatThrownBy(()->service.save(user,contract(id,before.revision(),schedule))).isInstanceOf(Accounts.Conflict.class);
        long receipt=entries.get(0).id();
        controller.correct(user,id,receipt,new Payment(loan().revision(),due,today,valueOf(108),valueOf(8),"EDIT",null));
        assertThat(loan().debt()).isEqualByComparingTo("100");
        operations.delete(user,receipt,null);
        service.save(user,contract(id,loan().revision(),schedule));
        service.automatic(user,id,due);
        assertThat(loan().due(due).hold()).isTrue();
        assertThat(loan().debt()).isEqualByComparingTo("200");
        assertThat(operations.list(user,today,today,null)).isEmpty();
    }

    @Test void cardPartialPaymentAndCorrection() {
        var card=accounts.save(user,null,new AccountService.Settings("Карта",null,null,valueOf(-500),false,false));
        long key=service.save(user,new Contract(null,0,null,"CARD",null,true,null,card.id(),valueOf(1000)));
        service.pay(user,key,new Payment(1,null,today,valueOf(300),null,"STATEMENT",null));
        var bill=book.read(user).find(key).rows().get(0);
        service.pay(user,key,new Payment(2,bill.id(),today,TEN,null,"PAY",null));
        service.automatic(user,key,bill.id());
        service.automatic(user,key,bill.id());
        assertThat(transfers.list(user)).hasSize(2);
        assertThat(operations.list(user,today,today,null)).isEmpty();
        var after=book.read(user).find(key);
        assertThat(after.debt()).isEqualByComparingTo("200");
        long auto=after.due(bill.id()).receipts().stream().filter(r->r.source().equals("AUTO")).findFirst().orElseThrow().id();
        controller.correct(user,key,auto,new Payment(after.revision(),bill.id(),today,valueOf(280),ZERO,"EDIT",null));
        assertThat(book.read(user).find(key).due(bill.id()).outstanding()).isEqualByComparingTo(TEN);
        transfers.delete(user,auto);
        service.automatic(user,key,bill.id());
        assertThat(transfers.list(user)).hasSize(1);
    }

    @Test void scenariosAndEarlyPayment() {
        var options=new LoanPlanner.Options(valueOf(30),true,true,List.of(id),null);
        assertThat(controller.simulate(user,options)).hasSize(5);
        assertThat(controller.simulate(user,new LoanPlanner.Options(TEN,false,true,null,id))).hasSize(3);
        assertThat(loan().revision()).isOne();
        service.pay(user,id,new Payment(1,null,today,TEN,ZERO,"TERM",null));
        assertThat(loan().review()).isTrue();
        assertThat(loan().debt()).isEqualByComparingTo("190");
        assertThatThrownBy(()->service.save(user,contract(id,2,schedule))).hasMessageContaining("расходится");
        assertThat(loan().revision()).isEqualTo(2);
        var replacement=new Schedule(null,valueOf(190),List.of(new Schedule.Row(today.plusMonths(1),valueOf(195),ZERO)));
        service.save(user,contract(id,2,replacement));
        assertThat(loan().review()).isFalse();
        assertThat(loan().debt()).isEqualByComparingTo("190");
    }

    @Test void forecastAndIsolation() throws Exception {
        assertThat(controller.forecast(user,today.plusDays(1),valueOf(900)).free()).isEqualByComparingTo("-10");
        api.perform(get("/loans")).andExpect(status().isUnauthorized());
        api.perform(get("/loans").header("X-User-Id",user)).andExpect(status().isOk())
                .andExpect(jsonPath("$.loans[0].rows.length()").value(3));
        api.perform(get("/loans").header("X-User-Id",user+1)).andExpect(jsonPath("$.loans").isEmpty());
        assertThatThrownBy(()->service.configure(user+1,new Settings(account,category,today,LocalTime.NOON,true)))
                .hasMessageContaining("доступный");
        assertThatThrownBy(()->service.save(user,contract(null,0,schedule))).isInstanceOf(Accounts.Conflict.class);
        assertThatThrownBy(()->accounts.save(user,account,new AccountService.Settings("Счёт",null,null,TEN,true,false)))
                .isInstanceOf(Accounts.Conflict.class);
    }

    @Test void pausedAndInsufficient() {
        long due=loan().rows().get(1).id();
        accounts.save(user,account,new AccountService.Settings("Счёт",null,null,TEN,true,true));
        new LoanScheduler(db,service,store).process();
        assertThat(loan().due(due).receipts()).isEmpty();
        accounts.save(user,account,new AccountService.Settings("Счёт",null,null,valueOf(1000),true,true));
        service.configure(user,new Settings(account,category,today,LocalTime.MIDNIGHT,false));
        assertThat(controller.plan(user,today)).isNull();
        service.configure(user,new Settings(account,category,today,LocalTime.MIDNIGHT,true));
        service.automatic(user,id,due);
        assertThat(loan().due(due).receipts()).isEmpty();
        assertThat(loan().due(due).hold()).isTrue();
    }

    @Test void failureRollsBackScheduleAndExpense() {
        long due=loan().rows().get(1).id();
        var tx=new org.springframework.transaction.support.TransactionTemplate(transactions);
        assertThatThrownBy(()->tx.executeWithoutResult(status -> {
            service.automatic(user,id,due);
            assertThat(loan().due(due).receipts()).hasSize(1);
            throw new IllegalStateException("Отказ");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(loan().revision()).isOne();
        assertThat(operations.list(user,today,today,null)).isEmpty();
    }
    @Test void fixedTimeAndVariableIncome() {
        var clock=Clock.fixed(today.atTime(8,30).toInstant(ZoneOffset.UTC),ZoneOffset.UTC);
        var task=new LoanService(book,store,clock,db);
        service.configure(user,new Settings(account,category,today,LocalTime.of(9,0),true));
        long due=loan().rows().get(1).id();
        task.automatic(user,id,due);
        assertThat(loan().due(due).receipts()).isEmpty();
        var income=categories.save(new Category(user,CategoryType.INCOME,"Зарплата",null,Instant.now())).getId();
        var forecast=controller.forecast(user,null,ZERO);
        assertThat(forecast.free()).isEqualByComparingTo("890");
        for (var amount:List.of(valueOf(127),valueOf(86))) {
            operations.save(user,null,new com.theruzil.finance.operation.dto.OperationRequest(income,today,amount,account,null,null));
        }
        assertThat(controller.forecast(user,null,ZERO).free()).isEqualByComparingTo("1103");
        new LoanService(book,store,Clock.offset(clock,Duration.ofMinutes(30)),db).automatic(user,id,due);
        assertThat(loan().due(due).receipts()).hasSize(1);
        assertThat(controller.forecast(user,null,ZERO).free()).isEqualByComparingTo("1103");
    }
}

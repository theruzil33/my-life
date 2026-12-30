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
        setupSchedule(store.today());
    }

    private void setupSchedule(LocalDate dueDate) {
        user=ThreadLocalRandom.current().nextLong(10000000,Long.MAX_VALUE);
        today=store.today();
        account=store.initialize(user,today).get(0).id();
        accounts.save(user,account,new AccountService.Settings("Счёт",null,null,valueOf(1000),true,true));
        category=categories.save(new Category(user,CategoryType.EXPENSE,"Кредиты",null,Instant.now())).getId();
        service.configure(user,new Settings(account,category,dueDate,LocalTime.MIDNIGHT,true));
        schedule=new Schedule(UUID.randomUUID().toString(),valueOf(300),List.of(
                new Schedule.Row(dueDate.minusMonths(1),valueOf(110),valueOf(200)),
                new Schedule.Row(dueDate,valueOf(110),valueOf(100)),
                new Schedule.Row(dueDate.plusMonths(1),valueOf(110),ZERO)));
        id=service.save(user,contract(null,0,schedule));
    }

    Contract contract(Long target,long revision,Schedule rows) {
        return new Contract(target,revision,null,"LOAN",TEN,true,rows,null,null);
    }

    Loan loan() { return book.read(user).find(id); }

    @Test void closeWithZeroAdjustmentPreservesManualExpenseAndStopsSchedule() {
        operations.save(user,null,new com.theruzil.finance.operation.dto.OperationRequest(
                category,today,valueOf(220),account,"Кредит уже оплачен",null));
        var expenses=operations.list(user,today,today,null);
        var before=loan();
        service.pay(user,id,new Payment(before.revision(),null,today,ZERO,ZERO,"ADJUST",null));
        service.automatic(user,id,before.rows().get(1).id());

        var closed=loan();
        assertThat(closed.debt()).isZero();
        assertThat(closed.review()).isFalse();
        assertThat(closed.rows()).extracting(Due::kind).containsExactly("PLAN","ADJUST");
        assertThat(closed.rows()).allSatisfy(d -> assertThat(d.outstanding()).isZero());
        assertThat(controller.plan(user,today).amount()).isZero();
        assertThat(controller.plan(user,today.plusMonths(1)).amount()).isZero();
        assertThat(operations.list(user,today,today,null)).isEqualTo(expenses);
        assertThat(store.list(user,today).get(0).balance()).isEqualByComparingTo("780");
    }

    @Test void raceCorrectionCancellationAndRepeat() throws Exception {
        var before=loan();
        long due=before.rows().get(1).id();
        var month=today.minusMonths(1).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",Locale.forLanguageTag("ru")));
        assertThat(before.name()).isEqualTo("Сбер 300 ("+month+")");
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
        assertThat(book.settings(user).startLocked()).isTrue();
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
        assertThat(book.settings(user).startLocked()).isFalse();
        service.pay(user,key,new Payment(2,bill.id(),today,TEN,null,"PAY",null));
        assertThat(book.settings(user).startLocked()).isTrue();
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

    @Test void restartBackdatesFundedPaymentOnce() {
        var dueDate=today.minusDays(1);
        setupSchedule(dueDate);
        var scheduler=new LoanScheduler(db,service,store);
        scheduler.process();
        scheduler.process();
        var due=loan().rows().get(1);
        assertThat(due.receipts()).extracting(Receipt::date).containsExactly(dueDate);
        assertThat(store.list(user,dueDate).get(0).balance()).isEqualByComparingTo("890");
        assertThat(loan().debt()).isEqualByComparingTo("100");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints={1,2})
    void remainingPaymentUsesTopUpDateEvenAfterDowntime(int daysLate) {
        var dueDate=today.minusDays(daysLate);
        var topUp=dueDate.plusDays(1);
        setupSchedule(dueDate);
        accounts.save(user,account,new AccountService.Settings("Счёт",null,null,valueOf(150),true,true));
        var second=service.save(user,contract(null,0,new Schedule(null,schedule.original(),schedule.rows())));
        assertThat(book.read(user).find(second).name()).isEqualTo(loan().name()+" · 2");
        var scheduler=new LoanScheduler(db,service,store);
        scheduler.process();
        assertThat(loan().rows().get(1).receipts()).extracting(Receipt::date).containsExactly(dueDate);
        assertThat(book.read(user).find(second).rows().get(1).receipts()).isEmpty();
        var income=categories.save(new Category(user,CategoryType.INCOME,"Пополнение",null,Instant.now())).getId();
        operations.save(user,null,new com.theruzil.finance.operation.dto.OperationRequest(
                income,topUp,valueOf(70),account,null,null));
        scheduler.process();
        scheduler.process();
        var due=book.read(user).find(second).rows().get(1);
        assertThat(due.date()).isEqualTo(dueDate);
        assertThat(due.receipts()).extracting(Receipt::date).containsExactly(topUp);
        assertThat(store.list(user,dueDate).get(0).balance()).isEqualByComparingTo("40");
        assertThat(store.list(user,today).get(0).balance()).isEqualByComparingTo("0");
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

    private Settings starts(LocalDate date) {
        return new Settings(account,category,date,LocalTime.MIDNIGHT,true);
    }

    private void assertStartLocked() {
        assertThat(controller.list(user).settings().startLocked()).isTrue();
        for (var date:List.of(today.minusDays(1),today.plusDays(1))) {
            assertThatThrownBy(()->service.configure(user,starts(date),true,today))
                    .hasMessageContaining("изменить начало учёта нельзя");
        }
        service.configure(user,new Settings(account,category,today,LocalTime.NOON,false));
        assertThat(book.settings(user).runAt()).isEqualTo(LocalTime.NOON);
        assertThat(book.settings(user).startLocked()).isTrue();
    }

    @Test void shiftBeforeFirstContract() {
        user=ThreadLocalRandom.current().nextLong(10000000,Long.MAX_VALUE);
        account=store.initialize(user,today).get(0).id();
        category=categories.save(new Category(user,CategoryType.EXPENSE,"Кредиты",null,Instant.now())).getId();
        service.configure(user,starts(today));
        service.configure(user,starts(today.plusDays(1)));
        assertThat(book.settings(user)).isEqualTo(starts(today.plusDays(1)));
        assertThat(book.read(user).loans()).isEmpty();
    }

    @Test void changeStartViaApiAndProtectAgainstStaleForms() throws Exception {
        var next=today.plusDays(1);
        String payload="""
                {"accountId":%d,"categoryId":%d,"starts":"%s","runAt":"09:00","enabled":true}
                """.formatted(account,category,next);
        api.perform(post("/loans/settings").header("X-User-Id",user).param("previousStart",today.toString())
                .contentType("application/json").content(payload)).andExpect(status().isOk());
        api.perform(get("/loans").header("X-User-Id",user)).andExpect(jsonPath("$.settings.startLocked").value(false))
                .andExpect(jsonPath("$.settings.starts").value(next.toString()))
                .andExpect(jsonPath("$.loans[0].rows[1].historical").value(true));
        assertThatThrownBy(()->service.configure(user,starts(today),true,today)).isInstanceOf(Accounts.Conflict.class);
        assertThatThrownBy(()->service.pay(user,id,new Payment(1,loan().rows().get(1).id(),today,TEN,ZERO,"PAY",null)))
                .isInstanceOf(Accounts.Conflict.class);
        service.automatic(user,id,loan().rows().get(1).id());
        assertThat(operations.list(user,today,today,null)).isEmpty();
        assertThat(controller.forecast(user,next,ZERO).loans()).isEqualByComparingTo("0");
        var earlier=payload.replace(next.toString(),today.toString());
        api.perform(post("/loans/settings").header("X-User-Id",user).contentType("application/json").content(earlier))
                .andExpect(status().is4xxClientError());
        assertThat(book.settings(user).starts()).isEqualTo(next);
        api.perform(post("/loans/settings").header("X-User-Id",user).param("confirmBackward","true")
                .contentType("application/json").content(earlier)).andExpect(status().isOk());
        assertThat(controller.forecast(user,next,ZERO).loans()).isEqualByComparingTo("110");
    }

    @Test void shiftSixteenSchedulesWithoutTouchingCombinedExpense() {
        for(int i=1;i<16;i++) service.save(user,contract(null,0,new Schedule(null,schedule.original(),schedule.rows())));
        operations.save(user,null,new com.theruzil.finance.operation.dto.OperationRequest(
                category,today,valueOf(500),account,"Все кредиты",null));
        var expense=operations.list(user,today,today,null);
        var before=book.read(user);
        var next=today.plusDays(1);
        service.configure(user,starts(next));
        assertThat(book.read(user).loans()).hasSize(16).allSatisfy(l->{
            assertThat(l.debt()).isEqualByComparingTo("100");
            assertThat(l.rows()).extracting(Due::historical).containsExactly(true,true,false);
            var prior=before.find(l.id());
            assertThat(l.rows()).extracting(Due::id).isEqualTo(prior.rows().stream().map(Due::id).toList());
            assertThat(l.name()).isEqualTo(prior.name());
            assertThat(l.rate()).isEqualTo(prior.rate());
            assertThat(l.automatic()).isEqualTo(prior.automatic());
        });
        service.configure(user,starts(schedule.rows().get(0).date()),true,next);
        assertThat(book.read(user).loans()).allSatisfy(l->{
            assertThat(l.debt()).isEqualByComparingTo("300");
            assertThat(l.rows()).noneMatch(Due::historical);
        });
        assertThat(operations.list(user,today,today,null)).isEqualTo(expense);
        assertThat(store.list(user,today).get(0).balance()).isEqualByComparingTo("500");
        assertThat(book.settings(user).startLocked()).isFalse();
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"AUTO","PAY","TERM","REDUCE","ADJUST"})
    void paymentOrReconciliationLocksStart(String kind) {
        var due=loan().rows().get(1);
        if (kind.equals("AUTO")) service.automatic(user,id,due.id());
        else service.pay(user,id,new Payment(1,due.id(),today,valueOf(110),TEN,kind,null));
        assertStartLocked();
    }
}

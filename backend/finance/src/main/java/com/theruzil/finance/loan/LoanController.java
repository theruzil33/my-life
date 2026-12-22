package com.theruzil.finance.loan;

import com.theruzil.finance.operation.OperationService;
import com.theruzil.finance.operation.dto.OperationRequest;
import com.theruzil.finance.account.TransferService;
import com.theruzil.finance.account.TransferService.Transfer;
import java.math.BigDecimal;
import java.time.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.loan.LoanBook.*;
import static com.theruzil.finance.web.UserIdFilter.USER_ID_ATTRIBUTE;
import static java.math.BigDecimal.ZERO;

@RestController
@RequestMapping("/loans")
public class LoanController {
    private final LoanBook book;
    private final org.springframework.jdbc.core.JdbcTemplate db;
    private final LoanService service;
    private final SberPdf pdf;
    private final Accounts accounts;
    private final OperationService operations;
    private final TransferService transfers;
    public LoanController(OperationService operations, TransferService transfers, LoanBook book,
                          LoanService service, SberPdf pdf, Accounts accounts, org.springframework.jdbc.core.JdbcTemplate db) {
        this.db=db;
        this.operations=operations;
        this.transfers=transfers;
        this.book=book;
        this.service=service;
        this.pdf=pdf;
        this.accounts=accounts;
    }

    @GetMapping
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Book list(@RequestAttribute(USER_ID_ATTRIBUTE) long user) {
        return book.read(user);
    }

    public record SettingsRequest(long accountId,long categoryId,LocalDate starts,LocalTime runAt,boolean enabled) {}

    @PostMapping("/settings")
    public void settings(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestBody SettingsRequest input,
                         @RequestParam(defaultValue="false") boolean confirmBackward,
                         @RequestParam(required=false) LocalDate previousStart) {
        var settings=new Settings(input.accountId(),input.categoryId(),input.starts(),input.runAt(),input.enabled());
        service.configure(user,settings,confirmBackward,previousStart);
    }

    public record Preview(Schedule schedule, Long matchId, long revision, RateEstimate estimate) {}
    @PostMapping("/preview")
    public Preview preview(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestParam MultipartFile file) {
        var schedule=pdf.read(file);
        var id=book.match(user,schedule.key());
        var settings=book.settings(user);
        var estimate=RateEstimate.from(schedule,settings==null ? accounts.today() : settings.starts());
        return new Preview(schedule,id,id==null?0:book.read(user).find(id).revision(),estimate);
    }

    @PostMapping
    public long save(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestBody LoanService.Contract contract) {
        return service.save(user,contract);
    }

    @PostMapping("/{id}/payments")
    public void pay(@RequestAttribute(USER_ID_ATTRIBUTE) long user,@PathVariable long id,@RequestBody LoanService.Payment data) {
        service.pay(user,id,data);
    }

    @PostMapping("/{id}/receipts/{receipt}")
    @Transactional
    public void correct(@RequestAttribute(USER_ID_ATTRIBUTE) long user,@PathVariable long id,@PathVariable long receipt,
                        @RequestBody LoanService.Payment data) {
        accounts.lock(user);
        var loan=book.read(user).find(id);
        if (loan.revision()!=data.revision()) throw new Accounts.Conflict("Обновите график перед исправлением");
        Schedule.require(data.dueId()!=null && loan.due(data.dueId()).receipts().stream()
                .anyMatch(r -> r.id()==receipt && r.date().equals(data.date())),"Платёж не найден");
        if (loan.cardId()==null) {
            var op=operations.list(user,data.date(),data.date(),null).stream().filter(o -> o.id()==receipt)
                    .findFirst().orElseThrow();
            operations.save(user,receipt,new OperationRequest(op.categoryId(),op.date(),data.amount(),
                    op.accountId(),op.comment(),null,data.interest()));
        } else {
            var t=transfers.list(user).stream().filter(r -> r.id()==receipt).findFirst().orElseThrow();
            transfers.save(user,receipt,new Transfer(receipt,t.sourceAccountId(),t.destinationAccountId(),
                    t.date(),data.amount(),t.comment()));
        }
    }

    public record Plan(long categoryId, BigDecimal amount) {}
    @PostMapping("/simulate")
    public java.util.List<LoanPlanner.Result> simulate(@RequestAttribute(USER_ID_ATTRIBUTE) long user,
            @RequestBody LoanPlanner.Options options) {
        return LoanPlanner.simulate(book.read(user),accounts.today(),options);
    }

    @GetMapping("/plan")
    public Plan plan(@RequestAttribute(USER_ID_ATTRIBUTE) long user,@RequestParam LocalDate from) {
        var settings=book.settings(user);
        var start=from.withDayOfMonth(1);
        if (settings==null || !settings.enabled() || start.plusMonths(1).compareTo(settings.starts())<=0) return null;
        return new Plan(settings.categoryId(),db.queryForObject("""
                SELECT coalesce(sum(amount),0) FROM loan_dues WHERE user_id=? AND kind='PLAN'
                AND NOT replaced AND due_date>=? AND due_date<?
                """,BigDecimal.class,user,start,start.plusMonths(1)));
    }

    static LocalDate boundary(LocalDate today) {
        return today.getDayOfMonth()<5 ? today.withDayOfMonth(5) : today.getDayOfMonth()<20 ?
                today.withDayOfMonth(20) : today.plusMonths(1).withDayOfMonth(5);
    }

    public record Forecast(LocalDate until, BigDecimal loans, BigDecimal cards, BigDecimal free,
                           BigDecimal atBoundary, boolean incomplete, LocalDate next, BigDecimal nextAmount) {}
    @GetMapping("/forecast")
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Forecast forecast(@RequestAttribute(USER_ID_ATTRIBUTE) long user,@RequestParam(required=false) LocalDate until,
                             @RequestParam(defaultValue="0") BigDecimal other) {
        var state=book.read(user);
        if (state.settings()==null) return null;
        var today=accounts.today();
        if (until==null) until=boundary(today);
        Accounts.money(other);
        Schedule.require(until.isAfter(today) && other.signum()>=0,"Проверьте дату и сумму расходов");
        var available=accounts.list(user,today).stream().filter(a -> a.available() && !a.archived())
                .map(a -> a.balance()).reduce(ZERO,BigDecimal::add);
        BigDecimal loans=ZERO,cards=ZERO,edge=ZERO,nextAmount=ZERO;
        LocalDate next=null;
        boolean incomplete=false;
        for (Loan l:state.loans()) {
            boolean open=false;
            incomplete|=l.review();
            for (Due d:l.rows()) {
                var amount=d.outstanding();
                if (amount.signum()==0) continue;
                open=true;
                if (l.cardId()!=null && amount.compareTo(l.debt())>0) incomplete=true;
                if (next==null || d.date().isBefore(next)) { next=d.date(); nextAmount=ZERO; }
                if (next.equals(d.date())) nextAmount=nextAmount.add(amount);
                if (d.date().equals(until)) edge=edge.add(amount);
                if (!d.date().isBefore(until)) continue;
                if (l.cardId()==null) loans=loans.add(amount);
                else cards=cards.add(amount);
            }
            incomplete|=!open && l.debt().signum()>0;
        }
        return new Forecast(until,loans,cards,available.subtract(loans).subtract(cards).subtract(other),
                edge,incomplete,next,nextAmount);
    }
}

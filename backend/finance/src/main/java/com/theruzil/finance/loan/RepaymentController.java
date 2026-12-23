package com.theruzil.finance.loan;

import com.theruzil.finance.account.Accounts;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static com.theruzil.finance.loan.Schedule.require;
import static com.theruzil.finance.web.UserIdFilter.USER_ID_ATTRIBUTE;

@RestController
@RequestMapping("/loans/repayment")
public class RepaymentController {
    public record Bonus(LocalDate date, BigDecimal amount) {}
    public record Plan(BigDecimal monthly, Long lastLoan, List<Bonus> bonuses) {}

    private final JdbcTemplate db;
    private final Accounts accounts;
    private final LoanBook book;

    public RepaymentController(JdbcTemplate db, Accounts accounts, LoanBook book) {
        this.db=db;
        this.accounts=accounts;
        this.book=book;
    }

    @GetMapping
    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Plan read(@RequestAttribute(USER_ID_ATTRIBUTE) long user) {
        var bonuses=db.query("SELECT payment_date,amount FROM repayment_bonuses WHERE user_id=? ORDER BY payment_date",
                (r,i)->new Bonus(r.getObject(1,LocalDate.class),r.getBigDecimal(2)),user);
        return db.query("SELECT monthly,last_loan FROM repayment_plans WHERE user_id=?",
                (r,i)->new Plan(r.getBigDecimal(1),r.getObject(2,Long.class),bonuses),user)
                .stream().findFirst().orElse(null);
    }

    private static void positive(BigDecimal amount) {
        Accounts.money(amount);
        require(amount.signum()>0 && amount.compareTo(BigDecimal.valueOf(1_000_000_000_000L))<0,
                "Проверьте сумму плана");
    }

    @PostMapping
    @Transactional
    public Plan save(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestBody Plan plan) {
        positive(plan.monthly());
        require(plan.bonuses()!=null && plan.bonuses().size()<=120,"Проверьте список премий");
        var months=new HashSet<YearMonth>();
        for (var b:plan.bonuses()) {
            require(b!=null && b.date()!=null && months.add(YearMonth.from(b.date())),
                    "Укажите одну премию на месяц");
            positive(b.amount());
        }
        accounts.lock(user);
        require(book.settings(user)!=null,"Настройте кредиты");
        if (plan.lastLoan()!=null) require(book.read(user).find(plan.lastLoan()).cardId()==null,
                "Выберите кредит без карты");
        if (db.update("UPDATE repayment_plans SET monthly=?,last_loan=? WHERE user_id=?",
                plan.monthly(),plan.lastLoan(),user)==0)
            db.update("INSERT INTO repayment_plans(user_id,monthly,last_loan) VALUES(?,?,?)",
                    user,plan.monthly(),plan.lastLoan());
        db.update("DELETE FROM repayment_bonuses WHERE user_id=?",user);
        for (var b:plan.bonuses())
            db.update("INSERT INTO repayment_bonuses(user_id,payment_date,amount) VALUES(?,?,?)",
                    user,b.date(),b.amount());
        return read(user);
    }
}

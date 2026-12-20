package com.theruzil.finance.loan;

import com.theruzil.finance.account.Accounts;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Component;

@Component
@EnableScheduling
@ConditionalOnProperty(name="finance.loans.scheduler",matchIfMissing=true)
public class LoanScheduler {
    private final org.springframework.jdbc.core.JdbcTemplate db;
    private final LoanService service;
    private final Accounts accounts;
    public LoanScheduler(org.springframework.jdbc.core.JdbcTemplate db, LoanService service, Accounts accounts) {
        this.db=db;
        this.service=service;
        this.accounts=accounts;
    }

    @Scheduled(fixedDelay=60000,initialDelay=10000)
    public void process() {
        var pending=db.query("""
                SELECT d.user_id,d.loan_id,d.id FROM loan_dues d JOIN loans l ON d.loan_id=l.id
                JOIN loan_settings s ON s.user_id=l.user_id
                WHERE s.enabled AND l.automatic AND NOT l.review AND NOT d.replaced AND NOT d.hold
                AND NOT d.historical AND d.kind IN ('PLAN','CARD') AND d.due_date<=?
                AND NOT EXISTS(SELECT 1 FROM finance_operations o WHERE o.due_id=d.id)
                AND d.amount>coalesce((SELECT sum(t.amount) FROM finance_transfers t WHERE t.due_id=d.id),0)
                ORDER BY d.due_date,d.id
                """,(r,i)->new long[]{r.getLong(1),r.getLong(2),r.getLong(3)},accounts.today());
        for (var row:pending) {
            try {
                service.automatic(row[0],row[1],row[2]);
            } catch (RuntimeException error) {
                org.slf4j.LoggerFactory.getLogger(getClass()).warn("Ошибка автозаписи платежа {} ({})",
                        row[2],error.getClass().getSimpleName());
            }
        }
    }
}

package com.theruzil.finance.account;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.theruzil.finance.balance.InvalidBalanceDataException;
import com.theruzil.finance.operation.OperationNotFoundException;

@Repository
public class Accounts {
    private final JdbcTemplate db;
    private final Clock clock;

    public Accounts(JdbcTemplate db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    public LocalDate today() {
        return LocalDate.now(clock);
    }

    public List<Account> list(long user, LocalDate date) {
        return db.query("""
                SELECT a.*, a.starting_balance + coalesce(t.total,0) AS balance
                FROM finance_accounts a LEFT JOIN (
                    SELECT account_id, sum(delta) AS total FROM finance_entries
                    WHERE user_id=? AND movement_date<=? GROUP BY account_id
                ) t ON t.account_id=a.id
                WHERE a.user_id=? ORDER BY a.archived,a.sort_order,a.id
                """, (rs, i) -> new Account(rs.getLong("id"), rs.getString("name"), rs.getString("icon"),
                rs.getString("color"), rs.getBoolean("is_main"), rs.getBoolean("available"),
                rs.getBoolean("archived"), rs.getBigDecimal("starting_balance"), rs.getBigDecimal("balance")),
                user, date, user);
    }

    public List<Account> initialize(long user, LocalDate date) {
        var existing = list(user, date);
        if (!existing.isEmpty()) return existing;
        try {
            db.update("INSERT INTO finance_accounts(user_id,name,is_main) VALUES(?,'Основной',true)", user);
        } catch (DuplicateKeyException concurrentFirstVisit) {
            // Another first visit committed the default account.
        }
        return list(user, date);
    }

    // Lock in one order before inspecting links, balances or archive flags.
    public void lock(long user) {
        db.queryForList("SELECT id FROM finance_accounts WHERE user_id=? ORDER BY id FOR UPDATE", Long.class, user);
    }

    public void active(long user, Long id) {
        if (id == null) throw new InvalidBalanceDataException("Выберите счёт");
        if (db.queryForList("SELECT id FROM finance_accounts WHERE user_id=? AND id=? AND NOT archived",
                Long.class, user, id).isEmpty()) throw new OperationNotFoundException("Активный счёт не найден");
    }

    public static void money(BigDecimal amount) {
        if (amount == null || amount.scale() > 2 || amount.precision() - amount.scale() > 17)
            throw new InvalidBalanceDataException("Укажите сумму с точностью до копеек");
    }

    public static class Conflict extends RuntimeException {
        public Conflict(String message) { super(message); }
    }
}

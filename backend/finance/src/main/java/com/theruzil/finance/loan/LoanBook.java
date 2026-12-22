package com.theruzil.finance.loan;

import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.operation.OperationNotFoundException;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import static java.math.BigDecimal.ZERO;

@Repository
public class LoanBook {
    public record Settings(long accountId, long categoryId, LocalDate starts, LocalTime runAt, boolean enabled,
                           boolean startLocked) {
        public Settings(long accountId,long categoryId,LocalDate starts,LocalTime runAt,boolean enabled) {
            this(accountId,categoryId,starts,runAt,enabled,false);
        }
    }
    public record Receipt(long id, BigDecimal amount, BigDecimal interest, LocalDate date, String source) {}
    public record Due(long id, LocalDate date, String kind, BigDecimal amount, BigDecimal principal,
                      BigDecimal remaining, boolean historical, boolean hold, List<Receipt> receipts) {
        public BigDecimal paid() {
            return historical ? amount : receipts.stream().map(Receipt::amount).reduce(ZERO,BigDecimal::add);
        }
        public BigDecimal outstanding() {
            if (historical || kind.equals("ADJUST")) return ZERO;
            if (kind.equals("CARD")) return amount.subtract(paid()).max(ZERO);
            return receipts.isEmpty() ? amount : ZERO;
        }
        BigDecimal reduction() {
            if (historical || kind.equals("ADJUST")) return principal;
            return receipts.stream().map(r -> r.amount.subtract(r.interest)).reduce(ZERO,BigDecimal::add);
        }
    }
    public record Loan(long id, String name, String kind, BigDecimal original, BigDecimal rate, Long cardId,
                       boolean automatic, long revision, boolean review, BigDecimal debt, List<Due> rows) {
        public Due due(long id) {
            return rows.stream().filter(d -> d.id == id).findFirst()
                    .orElseThrow(() -> new OperationNotFoundException("Платёж не найден"));
        }
    }
    public record Book(Settings settings, List<Loan> loans) {
        Loan find(long id) {
            return loans.stream().filter(l -> l.id == id).findFirst()
                    .orElseThrow(() -> new OperationNotFoundException("Кредит не найден"));
        }
    }

    private final Accounts accounts;
    private final JdbcTemplate db;

    public LoanBook(Accounts accounts, JdbcTemplate db) {
        this.accounts = accounts;
        this.db = db;
    }

    long insert(String sql, Object... args) {
        var keys = new GeneratedKeyHolder();
        db.update(c -> {
            var st = c.prepareStatement(sql,new String[]{"id"});
            for (int i=0;i<args.length;i++) st.setObject(i+1,args[i]);
            return st;
        },keys);
        return Objects.requireNonNull(keys.getKey()).longValue();
    }

    Settings settings(long user) {
        return db.query("SELECT * FROM loan_settings WHERE user_id=?", (r,i) ->
                new Settings(r.getLong("account_id"),r.getLong("category_id"),r.getObject("starts",LocalDate.class),
                        r.getObject("run_at",LocalTime.class),r.getBoolean("enabled"),r.getBoolean("start_locked")), user)
                .stream().findFirst().orElse(null);
    }

    public Book read(long user) {
        var settings = settings(user);
        if (settings == null) return new Book(null,List.of());
        var receipts = new HashMap<Long,List<Receipt>>();
        db.query("""
                SELECT due_id,id,amount,loan_interest,operation_date,loan_source FROM finance_operations
                WHERE user_id=? AND due_id IS NOT NULL
                UNION ALL SELECT due_id,id,amount,0,movement_date,loan_source FROM finance_transfers
                WHERE user_id=? AND due_id IS NOT NULL
                """, r -> {
            receipts.computeIfAbsent(r.getLong(1), k -> new ArrayList<>()).add(new Receipt(r.getLong(2),
                    r.getBigDecimal(3),r.getBigDecimal(4),r.getObject(5,LocalDate.class),r.getString(6)));
        },user,user);
        var rows = new HashMap<Long,List<Due>>();
        db.query("SELECT * FROM loan_dues WHERE user_id=? AND NOT replaced ORDER BY due_date,id", r -> {
            long id = r.getLong("id");
            rows.computeIfAbsent(r.getLong("loan_id"), k -> new ArrayList<>()).add(new Due(id,
                    r.getObject("due_date",LocalDate.class),r.getString("kind"),r.getBigDecimal("amount"),
                    r.getBigDecimal("principal"),r.getBigDecimal("remaining"),r.getBoolean("historical"),
                    r.getBoolean("hold"),receipts.getOrDefault(id,List.of())));
        },user);
        var balances = accounts.list(user,accounts.today());
        return new Book(settings,db.query("SELECT * FROM loans WHERE user_id=? ORDER BY id", (r,i) -> {
            long id = r.getLong("id");
            var list = rows.getOrDefault(id,List.of());
            var original = r.getBigDecimal("original");
            var card = r.getObject("card_id",Long.class);
            var debt = card == null ? original.subtract(list.stream().map(Due::reduction).reduce(ZERO,BigDecimal::add))
                    : balances.stream().filter(a -> a.id().equals(card)).findFirst().orElseThrow().balance().negate().max(ZERO);
            return new Loan(id,r.getString("name"),r.getString("kind"),original,r.getBigDecimal("rate"),card,
                    r.getBoolean("automatic"),r.getLong("revision"),r.getBoolean("review"),debt,list);
        },user));
    }

    Long match(long user, String key) {
        return db.queryForList("SELECT id FROM loans WHERE user_id=? AND bank_key=?",Long.class,user,key)
                .stream().findFirst().orElse(null);
    }

    long add(long user, long loan, long revision, LocalDate date, String kind, BigDecimal amount,
             BigDecimal principal, BigDecimal remaining, boolean historical) {
        return insert("""
                INSERT INTO loan_dues(user_id,loan_id,revision,due_date,kind,amount,principal,remaining,historical)
                VALUES(?,?,?,?,?,?,?,?,?)
                """,user,loan,revision,date,kind,amount,principal,remaining,historical);
    }
}

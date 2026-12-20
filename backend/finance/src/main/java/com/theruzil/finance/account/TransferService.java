package com.theruzil.finance.account;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.operation.InvalidOperationDataException;
import com.theruzil.finance.operation.OperationNotFoundException;

@Service
public class TransferService {
    public record Transfer(Long id, Long sourceAccountId, Long destinationAccountId,
                           LocalDate date, BigDecimal amount, String comment) {}

    private final Accounts accounts;
    private final JdbcTemplate db;

    public TransferService(Accounts accounts, JdbcTemplate db) {
        this.accounts = accounts;
        this.db = db;
    }

    public List<Transfer> list(long user) {
        return db.query("SELECT * FROM finance_transfers WHERE user_id=? ORDER BY movement_date DESC,id DESC",
                (r, i) -> new Transfer(r.getLong("id"), r.getLong("source_id"), r.getLong("destination_id"),
                        r.getObject("movement_date", LocalDate.class), r.getBigDecimal("amount"),
                        r.getString("comment_text")), user);
    }

    public void checkEditable(long user, long id) {
        var rows = db.query("""
                SELECT source_id,destination_id FROM finance_transfers WHERE user_id=? AND id=?
                """, (r, i) -> new long[]{r.getLong(1), r.getLong(2)}, user, id);
        if (rows.isEmpty()) throw new OperationNotFoundException("Перевод не найден");
        accounts.active(user, rows.get(0)[0]);
        accounts.active(user, rows.get(0)[1]);
    }

    @Transactional
    public Transfer save(long user, Long id, Transfer request) {
        accounts.lock(user);
        Long source = request.sourceAccountId();
        Long destination = request.destinationAccountId();
        Accounts.money(request.amount());
        if (source == null || destination == null || source.equals(destination)
                || request.date() == null || request.amount().signum() <= 0)
            throw new InvalidOperationDataException("Укажите разные счета, дату и положительную сумму");
        accounts.active(user, source);
        accounts.active(user, destination);
        if (id == null) {
            var keys = new GeneratedKeyHolder();
            db.update(connection -> {
                var statement = connection.prepareStatement("""
                        INSERT INTO finance_transfers(user_id,source_id,destination_id,movement_date,amount,comment_text)
                        VALUES (?,?,?,?,?,?)
                        """, new String[]{"id"});
                statement.setLong(1, user);
                statement.setLong(2, source);
                statement.setLong(3, destination);
                statement.setObject(4, request.date());
                statement.setBigDecimal(5, request.amount());
                statement.setString(6, request.comment());
                return statement;
            }, keys);
            id = keys.getKey().longValue();
        } else {
            checkEditable(user, id);
            var due = linkedDue(user,id);
            if (due!=null) {
                if (db.update("""
                        UPDATE finance_transfers SET loan_source='MANUAL'
                        WHERE user_id=? AND id=? AND source_id=? AND destination_id=? AND movement_date=?
                        AND ? <= (SELECT amount FROM loan_dues WHERE id=?) -
                        coalesce((SELECT sum(amount) FROM finance_transfers WHERE due_id=? AND id<>?),0)
                        """,user,id,source,destination,request.date(),request.amount(),due,due,id)==0)
                    throw new InvalidOperationDataException("Проверьте сумму, дату и счета платежа по выписке");
                accounts.correctPayment(user,due,BigDecimal.ZERO,false);
            }
            db.update("""
                    UPDATE finance_operations SET transfer_id=NULL WHERE user_id=? AND transfer_id=?
                    AND (operation_date<>? OR account_id<>?)
                    """, user, id, request.date(), destination);
            db.update("""
                    UPDATE finance_transfers SET source_id=?,destination_id=?,movement_date=?,amount=?,comment_text=?
                    WHERE user_id=? AND id=?
                    """, source, destination, request.date(), request.amount(), request.comment(), user, id);
        }
        return new Transfer(id, source, destination, request.date(), request.amount(), request.comment());
    }

    private Long linkedDue(long user,long id) {
        return db.queryForList("SELECT due_id FROM finance_transfers WHERE user_id=? AND id=? AND due_id IS NOT NULL",
                Long.class,user,id).stream().findFirst().orElse(null);
    }

    @Transactional
    public void delete(long user, long id) {
        accounts.lock(user);
        checkEditable(user, id);
        var due = linkedDue(user,id);
        if (due!=null) accounts.correctPayment(user,due,BigDecimal.ZERO,true);
        db.update("UPDATE finance_operations SET transfer_id=NULL WHERE user_id=? AND transfer_id=?", user, id);
        db.update("DELETE FROM finance_transfers WHERE user_id=? AND id=?", user, id);
    }
}

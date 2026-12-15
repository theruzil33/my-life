package com.theruzil.finance.account;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import com.theruzil.finance.operation.InvalidOperationDataException;

@Repository
public class MovementRepository {
    public record Movement(long id, String type, LocalDate date, Instant createdAt, BigDecimal amount,
            String comment, Long accountId, Long categoryId, Long sourceAccountId, Long destinationAccountId,
            Long transferId, Long operationId) {}

    private final JdbcTemplate db;

    public MovementRepository(JdbcTemplate db) {
        this.db = db;
    }

    public List<Movement> list(long user, LocalDate date, Long accountId) {
        if (date == null && accountId == null) throw new InvalidOperationDataException("Выберите дату или счёт");
        String filter = date == null ? "" : " AND movement_date=?";
        if (accountId != null) filter += " AND (account_id=? OR source_id=? OR destination_id=?)";
        var args = new java.util.ArrayList<Object>(List.of(user, user, user));
        if (date != null) args.add(date);
        if (accountId != null) args.addAll(List.of(accountId, accountId, accountId));
        return db.query("""
                SELECT * FROM (
                  SELECT o.id,c.type AS kind,o.operation_date AS movement_date,o.created_at,o.amount,o.comment_text,
                         o.account_id,o.category_id,CAST(NULL AS BIGINT) AS source_id,
                         CAST(NULL AS BIGINT) AS destination_id,o.transfer_id,CAST(NULL AS BIGINT) AS operation_id
                  FROM finance_operations o JOIN finance_categories c ON c.id=o.category_id WHERE o.user_id=?
                  UNION ALL
                  SELECT t.id,'TRANSFER',t.movement_date,t.created_at,t.amount,t.comment_text,
                         NULL,NULL,t.source_id,t.destination_id,NULL,o.id
                  FROM finance_transfers t LEFT JOIN finance_operations o ON o.transfer_id=t.id WHERE t.user_id=?
                  UNION ALL
                  SELECT id,'ADJUSTMENT',movement_date,created_at,amount,comment_text,account_id,NULL,NULL,NULL,NULL,NULL
                  FROM finance_adjustments WHERE user_id=?
                ) entries WHERE 1=1
                """ + filter + " ORDER BY movement_date DESC,created_at DESC,kind,id DESC",
                (r, i) -> new Movement(r.getLong(1), r.getString(2), r.getObject(3, LocalDate.class),
                        r.getTimestamp(4).toInstant(), r.getBigDecimal(5), r.getString(6),
                        r.getObject(7, Long.class), r.getObject(8, Long.class), r.getObject(9, Long.class),
                        r.getObject(10, Long.class), r.getObject(11, Long.class), r.getObject(12, Long.class)),
                args.toArray());
    }
}

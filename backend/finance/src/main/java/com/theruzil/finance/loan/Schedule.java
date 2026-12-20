package com.theruzil.finance.loan;

import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.balance.InvalidBalanceDataException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record Schedule(String key, BigDecimal original, List<Row> rows) {
    public record Row(LocalDate date, BigDecimal amount, BigDecimal remaining) {}

    static void require(boolean valid, String message) {
        if (!valid) throw new InvalidBalanceDataException(message);
    }

    static void positive(BigDecimal amount) {
        Accounts.money(amount);
        require(amount.signum() > 0, "Сумма должна быть положительной");
    }

    public BigDecimal validate() {
        positive(original);
        require(rows != null && !rows.isEmpty() && rows.size() <= 1200, "Укажите от 1 до 1200 платежей");
        var previous = original;
        var total = BigDecimal.ZERO;
        LocalDate last = null;
        for (Row row : rows) {
            require(row != null && row.date != null && (last == null || row.date.isAfter(last)),
                    "Проверьте даты и порядок платежей");
            positive(row.amount);
            Accounts.money(row.remaining);
            var paid = previous.subtract(row.remaining);
            require(row.remaining.signum() >= 0 && paid.signum() >= 0 && paid.compareTo(row.amount) <= 0,
                    "Проверьте остаток и проценты за " + row.date);
            previous = row.remaining;
            last = row.date;
            total = total.add(row.amount);
        }
        require(previous.signum() == 0, "Итоговый остаток должен быть нулевым");
        return total;
    }
}

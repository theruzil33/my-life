package com.theruzil.finance.loan;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

// An estimate for planning only. Never recalculate bank payments from it.
public record RateEstimate(BigDecimal rate, List<Period> periods) {
    public record Period(LocalDate firstPayment, BigDecimal rate) {}

    private static BigDecimal annualRate(Schedule.Row prior, Schedule.Row current) {
        var interest = current.amount().subtract(prior.remaining().subtract(current.remaining()));
        // Interest accrues from the day after the last payment through the payment date.
        var perPoint = prior.remaining().multiply(LoanPlanner.factor(
                prior.date().plusDays(1), current.date().plusDays(1), BigDecimal.ONE));
        // A 0.01 percentage point difference must be distinguishable to the kopeck.
        if (perPoint.compareTo(BigDecimal.ONE) < 0) return null;
        var rate = interest.divide(perPoint, 2, RoundingMode.HALF_UP);
        if (rate.compareTo(BigDecimal.valueOf(1000)) > 0 ||
                perPoint.multiply(rate).setScale(2, RoundingMode.HALF_UP).compareTo(interest) != 0) return null;
        return rate;
    }

    public static RateEstimate from(Schedule schedule, LocalDate starts) {
        var rows = schedule.rows();
        var periods = new ArrayList<Period>();
        BigDecimal previous = null;
        int run = 0;
        int target = 1; // No disbursement date for the first row.
        while (target < rows.size() && rows.get(target).date().isBefore(starts)) target++;
        BigDecimal selected = null;
        for (int i = 1; i < rows.size(); i++) {
            var rate = annualRate(rows.get(i-1), rows.get(i));
            run = rate == null ? 0 : rate.equals(previous) ? run+1 : 1;
            previous = rate;
            if (run < 3) continue;
            if (periods.isEmpty() || !periods.get(periods.size()-1).rate().equals(rate))
                periods.add(new Period(rows.get(i-run+1).date(), rate));
            if (i-run+1 <= target && target <= i) selected = rate;
        }
        return new RateEstimate(selected, List.copyOf(periods));
    }
}

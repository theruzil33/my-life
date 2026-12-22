package com.theruzil.finance.loan;

import java.time.LocalDate;
import java.util.ArrayList;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static java.math.BigDecimal.valueOf;

class RateEstimateTest {
    private final LocalDate first = LocalDate.of(2027, 1, 1);

    // Principal of 36 500 makes each day of interest equal to the annual percentage.
    private Schedule schedule(int... rates) {
        var rows = new ArrayList<Schedule.Row>();
        rows.add(new Schedule.Row(first, valueOf(123), valueOf(36500)));
        for (int i=0; i<rates.length; i++) {
            boolean last = i==rates.length-1;
            rows.add(new Schedule.Row(first.plusDays((i+1)*30L), valueOf(30L*rates[i]+(last?36500:0)),
                    last ? BigDecimal.ZERO : valueOf(36500)));
        }
        return new Schedule(null,valueOf(36500),rows);
    }

    @Test void selectsPeriodAndIgnoresUnknownFirstInterval() {
        var loan=schedule(22,22,22,17,17,17);
        var estimate=RateEstimate.from(loan,first.minusDays(1));
        assertThat(estimate.rate()).isEqualByComparingTo("22");
        assertThat(estimate.periods()).hasSize(2);
        assertThat(estimate.periods().get(1).firstPayment()).isEqualTo(first.plusDays(120));
        assertThat(RateEstimate.from(loan,first.plusDays(120)).rate()).isEqualByComparingTo("17");
    }

    @Test void leavesUncertainRateBlank() {
        assertThat(RateEstimate.from(schedule(10,10),first).rate()).isNull();
        assertThat(RateEstimate.from(schedule(20,19,18,17),first).rate()).isNull();
        assertThat(RateEstimate.from(schedule(11,11,11,15,12,12,12),first.plusDays(120)).rate()).isNull();
    }
}

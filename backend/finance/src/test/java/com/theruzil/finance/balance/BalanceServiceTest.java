package com.theruzil.finance.balance;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.time.*;
import java.util.List;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import com.theruzil.finance.account.*;

class BalanceServiceTest {
    @Test
    void separatesSavingsFromAvailableFundsAtLocalMidnight() {
        Clock clock = Clock.fixed(Instant.parse("2026-01-01T21:00:00Z"), ZoneId.of("Europe/Moscow"));
        var repo = mock(Accounts.class);
        var day = LocalDate.now(clock);
        when(repo.today()).thenReturn(day);
        when(repo.initialize(1L, day)).thenReturn(List.of(
                new Account(1L,"Карта","","",true,true,false,BigDecimal.ZERO,BigDecimal.valueOf(-2)),
                new Account(2L,"Цель","","",false,false,false,BigDecimal.ZERO,BigDecimal.TEN)));
        var result = new BalanceService(repo, clock).get(1L);
        assertThat(result.asOfDate()).isEqualTo("2026-01-02");
        assertThat(result.totalBalance()).isEqualByComparingTo("8");
        assertThat(result.availableBalance()).isEqualByComparingTo("-2");
    }
}

package com.theruzil.finance.balance;

import static org.assertj.core.api.Assertions.*;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.account.Accounts;

@SpringBootTest
@Transactional
class BalanceRepositoryTest {
    @Autowired Accounts accounts;
    @Autowired JdbcTemplate db;

    @Test
    void includesOnlyMovementsThroughCalculationDate() {
        var day = LocalDate.of(2026,1,1);
        var id = accounts.initialize(710L, day).get(0).id();
        for (int i=0; i<2; i++)
            db.update("INSERT INTO finance_adjustments(user_id,account_id,movement_date,amount) VALUES(710,?,?,10)",
                    id, day.plusDays(i));
        assertThat(accounts.list(710, day.minusDays(1)).get(0).balance()).isEqualByComparingTo("0");
        assertThat(accounts.list(710, day).get(0).balance()).isEqualByComparingTo("10");
        assertThat(accounts.list(710, day.plusDays(1)).get(0).balance()).isEqualByComparingTo("20");
    }
}

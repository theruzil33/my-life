package com.theruzil.finance.balance;

import java.math.BigDecimal;
import java.time.Clock;
import org.springframework.stereotype.Service;
import com.theruzil.finance.account.Account;
import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.balance.dto.BalanceResponse;

@Service
public class BalanceService {
    private final Accounts accounts;
    private final Clock clock;

    public BalanceService(Accounts accounts, Clock clock) {
        this.accounts = accounts;
        this.clock = clock;
    }

    public BalanceResponse get(Long userId) {
        var date = accounts.today();
        var active = accounts.initialize(userId, date).stream().filter(a -> !a.archived()).toList();
        var available = active.stream().filter(Account::available).map(Account::balance)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        var total = active.stream().map(Account::balance).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new BalanceResponse(date, available, total, active, clock.getZone().getId());
    }
}

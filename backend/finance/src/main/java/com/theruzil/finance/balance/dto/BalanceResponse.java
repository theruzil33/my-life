package com.theruzil.finance.balance.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import com.theruzil.finance.account.Account;

public record BalanceResponse(LocalDate asOfDate, BigDecimal availableBalance,
                              BigDecimal totalBalance, List<Account> accounts, String timeZone) {}

package com.theruzil.finance.account;

import java.math.BigDecimal;

public record Account(Long id, String name, String icon, String color, boolean main, boolean available,
                      boolean archived, BigDecimal startingBalance, BigDecimal balance) {}

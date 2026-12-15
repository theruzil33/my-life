package com.theruzil.finance.operation.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record OperationRequest(Long categoryId, LocalDate date, BigDecimal amount, Long accountId,
                               String comment, TopUp topUp) {
    public record TopUp(Long sourceAccountId, BigDecimal amount) {}
}

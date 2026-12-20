package com.theruzil.finance.operation.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record OperationRequest(Long categoryId, LocalDate date, BigDecimal amount, Long accountId,
                               String comment, TopUp topUp, BigDecimal loanInterest) {
    public OperationRequest(Long categoryId, LocalDate date, BigDecimal amount, Long accountId, String comment, TopUp topUp) {
        this(categoryId,date,amount,accountId,comment,topUp,null);
    }
    public record TopUp(Long sourceAccountId, BigDecimal amount) {}
}

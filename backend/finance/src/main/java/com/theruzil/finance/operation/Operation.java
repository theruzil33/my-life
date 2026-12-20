package com.theruzil.finance.operation;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.theruzil.finance.operation.dto.OperationRequest;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "finance_operations")
public class Operation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "category_id", nullable = false)
    private Long categoryId;

    @Column(name = "operation_date", nullable = false)
    private LocalDate operationDate;

    @Column(name = "amount", nullable = false, precision = 19, scale = 2)
    private BigDecimal amount;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "account_id", nullable = false)
    private Long accountId;
    private Long transferId;
    private Long dueId;
    private BigDecimal loanInterest;
    private String loanSource;

    public Long getDueId() { return dueId; }
    public String getLoanSource() { return loanSource; }
    public BigDecimal getLoanInterest() { return loanInterest; }
    public void correctInterest(BigDecimal value) {
        loanInterest = value;
        loanSource = "MANUAL";
    }
    private String commentText;
    private Boolean csvEntry;
    private boolean transferredFromV9;

    public Long getAccountId() { return accountId; }
    public Long getTransferId() { return transferId; }
    public String getCommentText() { return commentText; }
    public boolean isTransferredFromV9() { return transferredFromV9; }

    protected Operation() {
    }

    public Operation(Long userId, boolean imported) {
        this.userId = userId;
        this.csvEntry = imported ? Boolean.TRUE : null;
        this.createdAt = Instant.now();
    }

    public void change(OperationRequest data, Long transfer) {
        if (id != null && (!accountId.equals(data.accountId()) || !categoryId.equals(data.categoryId())
                || !operationDate.equals(data.date()))) {
            csvEntry = null;
        }
        accountId = data.accountId();
        categoryId = data.categoryId();
        operationDate = data.date();
        amount = data.amount();
        commentText = data.comment();
        transferId = transfer;
        updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public Long getCategoryId() {
        return categoryId;
    }

    public LocalDate getOperationDate() {
        return operationDate;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}

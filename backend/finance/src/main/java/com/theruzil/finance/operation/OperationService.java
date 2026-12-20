package com.theruzil.finance.operation;

import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.account.TransferService;
import com.theruzil.finance.account.TransferService.Transfer;
import com.theruzil.finance.category.CategoryNotFoundException;
import com.theruzil.finance.category.CategoryRepository;
import com.theruzil.finance.category.CategoryType;
import com.theruzil.finance.operation.dto.OperationRequest;
import com.theruzil.finance.operation.dto.OperationResponse;

@Service
@Transactional
public class OperationService {
    private final OperationRepository operations;
    private final CategoryRepository categories;
    private final Accounts accounts;
    private final TransferService transfers;

    public OperationService(OperationRepository operations, CategoryRepository categories,
                            Accounts accounts, TransferService transfers) {
        this.operations = operations;
        this.categories = categories;
        this.accounts = accounts;
        this.transfers = transfers;
    }

    private Operation editable(Long user, Long id) {
        var op = operations.findByIdAndUserId(id, user)
                .orElseThrow(() -> new OperationNotFoundException("Операция не найдена"));
        accounts.active(user, op.getAccountId());
        return op;
    }

    public void beginImport(Long user, Long accountId) {
        accounts.lock(user);
        accounts.active(user, accountId);
    }

    public void importEntry(Long user, OperationRequest data) {
        var operation = operations.findByUserIdAndAccountIdAndCategoryIdAndOperationDateAndCsvEntryTrue(
                user, data.accountId(), data.categoryId(), data.date()).orElseGet(() -> new Operation(user, true));
        validate(data);
        operation.change(data, null);
        operations.save(operation);
    }

    private void validate(OperationRequest data) {
        if (data.categoryId() == null || data.date() == null || data.amount() == null
                || data.amount().signum() <= 0 || data.amount().scale() > 2)
            throw new InvalidOperationDataException("Укажите категорию, дату и положительную сумму до копеек");
        Accounts.money(data.amount());
    }

    public OperationResponse save(Long user, Long id, OperationRequest data) {
        validate(data);
        accounts.lock(user);
        accounts.active(user, data.accountId());
        var category = categories.findByIdAndUserId(data.categoryId(), user)
                .orElseThrow(() -> new CategoryNotFoundException("Категория не найдена"));
        var op = id == null ? new Operation(user, false) : editable(user, id);
        if (op.getDueId() != null) {
            if (!op.getCategoryId().equals(data.categoryId()) || !op.getAccountId().equals(data.accountId())
                    || !op.getOperationDate().equals(data.date()))
                throw new InvalidOperationDataException("Для смены даты или счёта отмените платёж и внесите заново");
            var interest = data.loanInterest() == null ? op.getLoanInterest() : data.loanInterest();
            Accounts.money(interest);
            if (interest.signum()<0 || interest.compareTo(data.amount())>0)
                throw new InvalidOperationDataException("Проверьте сумму процентов");
            var delta = data.amount().subtract(interest).subtract(op.getAmount().subtract(op.getLoanInterest()));
            accounts.correctPayment(user,op.getDueId(),delta,false);
            op.correctInterest(interest);
        }
        Long linked = op.getTransferId();
        if (linked != null && (category.getType() != CategoryType.EXPENSE
                || !op.getOperationDate().equals(data.date()) || !op.getAccountId().equals(data.accountId()))) {
            linked = null;
        }
        if (data.topUp() != null) {
            if (id != null || category.getType() != CategoryType.EXPENSE)
                throw new InvalidOperationDataException("Пополнение доступно только для нового расхода");
            linked = transfers.save(user, null, new Transfer(null, data.topUp().sourceAccountId(),
                    data.accountId(), data.date(), data.topUp().amount(), data.comment())).id();
        }
        op.change(data, linked);
        return response(operations.save(op));
    }

    @Transactional(readOnly = true)
    public List<OperationResponse> list(Long user, LocalDate from, LocalDate to, Long accountId) {
        if (from == null || to == null || from.isAfter(to))
            throw new InvalidOperationDataException("Проверьте границы периода");
        var result = accountId == null
                ? operations.findByUserIdAndOperationDateBetweenOrderById(user, from, to)
                : operations.findByUserIdAndAccountIdAndOperationDateBetweenOrderById(user, accountId, from, to);
        return result.stream().map(this::response).toList();
    }

    public void delete(Long user, Long id, Long transferId) {
        accounts.lock(user);
        var operation = editable(user, id);
        if (transferId != null && !transferId.equals(operation.getTransferId()))
            throw new Accounts.Conflict("Связанный перевод изменился");
        if (operation.getDueId()!=null)
            accounts.correctPayment(user,operation.getDueId(),java.math.BigDecimal.ZERO,true);
        operations.delete(operation);
        if (transferId != null) {
            operations.flush();
            transfers.delete(user, transferId);
        }
    }

    private OperationResponse response(Operation op) {
        return new OperationResponse(op.getId(), op.getCategoryId(), op.getOperationDate(), op.getAmount(),
                op.getAccountId(), op.getCommentText(), op.getTransferId(), op.isTransferredFromV9(),
                op.getDueId(), op.getLoanSource(), op.getLoanInterest());
    }
}

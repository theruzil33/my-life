package com.theruzil.finance.web;

import java.time.LocalDate;
import java.util.List;
import org.springframework.web.bind.annotation.*;
import com.theruzil.finance.account.*;
import com.theruzil.finance.account.TransferService.Transfer;
import static com.theruzil.finance.web.UserIdFilter.USER_ID_ATTRIBUTE;

@RestController
public class AccountController {
    private final Accounts accounts;
    private final AccountService service;
    private final TransferService transfers;
    private final MovementRepository movements;

    public AccountController(Accounts accounts, AccountService service, TransferService transfers,
                             MovementRepository movements) {
        this.accounts = accounts;
        this.service = service;
        this.transfers = transfers;
        this.movements = movements;
    }

    @GetMapping("/accounts")
    public List<Account> list(@RequestAttribute(USER_ID_ATTRIBUTE) long user,
                              @RequestParam(required=false) LocalDate date) {
        return accounts.initialize(user, date == null ? accounts.today() : date);
    }

    @PostMapping("/accounts")
    public Account create(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestBody AccountService.Settings data) {
        accounts.initialize(user, accounts.today());
        return service.save(user, null, data);
    }

    @PutMapping("/accounts/{id}")
    public Account update(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id,
                          @RequestBody AccountService.Settings data) {
        return service.save(user, id, data);
    }

    @PutMapping("/accounts/order")
    public void order(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestBody List<Long> ids) {
        service.order(user, ids);
    }

    @DeleteMapping("/accounts/{id}")
    public void delete(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id) {
        service.delete(user, id);
    }

    @PostMapping("/accounts/{id}/archive")
    public void archive(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id,
                        @RequestBody AccountService.Archive data) {
        service.archive(user, id, data);
    }

    @PostMapping("/accounts/{id}/restore")
    public void restore(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id) {
        service.restore(user, id);
    }

    @PostMapping("/accounts/{id}/reconciliations")
    public void reconcile(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id,
                          @RequestBody AccountService.Reconciliation data) {
        service.reconcile(user, id, data);
    }

    @GetMapping("/transfers")
    public List<Transfer> transfers(@RequestAttribute(USER_ID_ATTRIBUTE) long user) {
        return transfers.list(user);
    }

    @PostMapping("/transfers")
    public Transfer createTransfer(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @RequestBody Transfer data) {
        return transfers.save(user, null, data);
    }

    @PutMapping("/transfers/{id}")
    public Transfer updateTransfer(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id,
                                   @RequestBody Transfer data) {
        return transfers.save(user, id, data);
    }

    @DeleteMapping("/transfers/{id}")
    public void deleteTransfer(@RequestAttribute(USER_ID_ATTRIBUTE) long user, @PathVariable long id) {
        transfers.delete(user, id);
    }

    @GetMapping("/movements")
    public List<MovementRepository.Movement> movements(@RequestAttribute(USER_ID_ATTRIBUTE) long user,
            @RequestParam(required=false) LocalDate date, @RequestParam(required=false) Long accountId) {
        return movements.list(user, date, accountId);
    }
}

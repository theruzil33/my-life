package com.theruzil.finance.account;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashSet;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.account.Accounts.Conflict;
import com.theruzil.finance.account.TransferService.Transfer;
import com.theruzil.finance.balance.InvalidBalanceDataException;
import com.theruzil.finance.operation.OperationNotFoundException;

@Service
public class AccountService {
    public record Settings(String name, String icon, String color, BigDecimal startingBalance,
                           Boolean main, Boolean available) {}
    public record Archive(BigDecimal expectedBalance, Long otherAccountId, Long newMainId) {}
    public record Reconciliation(BigDecimal expectedBalance, BigDecimal actualBalance, String comment) {}

    private final Accounts accounts;
    private final JdbcTemplate db;
    private final TransferService transfers;

    public AccountService(Accounts accounts, JdbcTemplate db, TransferService transfers) {
        this.accounts = accounts;
        this.db = db;
        this.transfers = transfers;
    }

    private Account find(List<Account> all, long id) {
        return all.stream().filter(a -> a.id() == id).findFirst()
                .orElseThrow(() -> new OperationNotFoundException("Счёт не найден"));
    }

    private void makeMain(long user, long id) {
        accounts.active(user, id);
        db.update("UPDATE finance_accounts SET is_main=NULL WHERE user_id=? AND is_main", user);
        db.update("UPDATE finance_accounts SET is_main=true WHERE user_id=? AND id=?", user, id);
    }

    @Transactional
    public Account save(long user, Long id, Settings data) {
        accounts.lock(user);
        var date = accounts.today();
        var all = accounts.list(user, date);
        if (data.name() == null || data.name().isBlank() || data.name().strip().length() > 200)
            throw new InvalidBalanceDataException("Укажите название до 200 символов");
        if (id != null) accounts.active(user, id);
        var old = id == null ? null : find(all, id);
        var start = data.startingBalance();
        if (start == null && old == null) start = BigDecimal.ZERO;
        Accounts.money(start);
        String color = data.color() != null ? data.color() : old == null ? "#4786e5" : old.color();
        String icon = data.icon() != null ? data.icon() : old == null ? "💳" : old.icon();
        if (!color.matches("#[a-fA-F0-9]{6}") || icon.isBlank() || icon.length() > 32)
            throw new InvalidBalanceDataException("Проверьте цвет и иконку");
        boolean available = data.available() != null ? data.available() : old == null || old.available();
        if (id!=null) guardLoanAccount(user,id,available,false);
        if (id == null) {
            var keys = new GeneratedKeyHolder();
            var initial = start;
            db.update(connection -> {
                var statement = connection.prepareStatement("""
                        INSERT INTO finance_accounts(user_id,name,icon,color,starting_balance,available,sort_order)
                        VALUES(?,?,?,?,?,?,?)
                        """, new String[]{"id"});
                statement.setLong(1, user);
                statement.setString(2, data.name().strip());
                statement.setString(3, icon);
                statement.setString(4, color);
                statement.setBigDecimal(5, initial);
                statement.setBoolean(6, available);
                statement.setInt(7, all.size());
                return statement;
            }, keys);
            id = keys.getKey().longValue();
        } else {
            db.update("""
                    UPDATE finance_accounts SET name=?,icon=?,color=?,starting_balance=?,available=?
                    WHERE user_id=? AND id=?
                    """, data.name().strip(), icon, color, start, available, user, id);
        }
        if (Boolean.TRUE.equals(data.main()) || all.isEmpty()) makeMain(user, id);
        return find(accounts.list(user, date), id);
    }

    @Transactional
    public void order(long user, List<Long> ids) {
        accounts.lock(user);
        var active = accounts.list(user, accounts.today()).stream().filter(a -> !a.archived()).map(Account::id).toList();
        if (ids.size() != active.size() || !new HashSet<>(ids).containsAll(active))
            throw new InvalidBalanceDataException("Передайте все активные счета без повторов");
        for (int i = 0; i < ids.size(); i++)
            db.update("UPDATE finance_accounts SET sort_order=? WHERE user_id=? AND id=?", i, user, ids.get(i));
    }

    private Account checked(long user, long id, BigDecimal expected, LocalDate date) {
        accounts.lock(user);
        accounts.active(user, id);
        var account = find(accounts.list(user, date), id);
        if (expected == null || expected.compareTo(account.balance()) != 0)
            throw new Conflict("Остаток изменился. Обновите данные и подтвердите ещё раз");
        return account;
    }

    @Transactional
    public void reconcile(long user, long id, Reconciliation request) {
        var today = accounts.today();
        var account = checked(user, id, request.expectedBalance(), today);
        Accounts.money(request.actualBalance());
        var delta = request.actualBalance().subtract(account.balance());
        if (delta.signum() != 0)
            db.update("""
                    INSERT INTO finance_adjustments(user_id,account_id,movement_date,amount,comment_text)
                    VALUES(?,?,?,?,?)
                    """, user, id, today, delta, request.comment());
    }

    private void guardLoanAccount(long user,long id,boolean available,boolean archive) {
        if ((!available || archive) && !db.queryForList(
                "SELECT account_id FROM loan_settings WHERE user_id=? AND account_id=?", Long.class,user,id).isEmpty())
            throw new Conflict("Сначала измените счёт списания кредитов");
        if ((available || archive) && !db.queryForList(
                "SELECT card_id FROM loans WHERE user_id=? AND card_id=?",Long.class,user,id).isEmpty())
            throw new Conflict("Счёт связан с кредитной картой");
    }

    @Transactional
    public void archive(long user, long id, Archive request) {
        var today = accounts.today();
        var account = checked(user, id, request.expectedBalance(), today);
        guardLoanAccount(user,id,false,true);
        if (db.queryForObject("SELECT count(*) FROM finance_entries WHERE user_id=? AND account_id=? AND movement_date>?",
                Long.class, user, id, today) > 0) throw new Conflict("Сначала перенесите будущие записи");
        if (account.main()) {
            if (request.newMainId() == null || request.newMainId() == id)
                throw new InvalidBalanceDataException("Выберите другой основной счёт");
            makeMain(user, request.newMainId());
        }
        var balance = account.balance();
        if (balance.signum() != 0) {
            Long other = request.otherAccountId();
            accounts.active(user, other);
            boolean debt = balance.signum() < 0;
            transfers.save(user, null, new Transfer(null, debt ? other : id, debt ? id : other,
                    today, balance.abs(), "Архивирование счёта"));
            if (find(accounts.list(user, today), id).balance().signum() != 0)
                throw new Conflict("Не удалось обнулить остаток");
        }
        db.update("UPDATE finance_accounts SET archived=true WHERE user_id=? AND id=?", user, id);
    }

    @Transactional
    public void restore(long user, long id) {
        accounts.lock(user);
        if (db.update("UPDATE finance_accounts SET archived=false WHERE user_id=? AND id=? AND archived", user, id) == 0)
            throw new OperationNotFoundException("Архивный счёт не найден");
    }

    @Transactional
    public void delete(long user, long id) {
        accounts.lock(user);
        var account = find(accounts.list(user, accounts.today()), id);
        if (account.main() || account.balance().signum() != 0 || db.queryForObject(
                "SELECT count(*) FROM finance_entries WHERE user_id=? AND account_id=?", Long.class,user,id) > 0)
            throw new Conflict("Удалить можно только пустой дополнительный счёт без истории");
        db.update("DELETE FROM finance_accounts WHERE user_id=? AND id=?", user, id);
    }
}

package com.theruzil.finance.loan;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.loan.LoanBook.*;
import static com.theruzil.finance.loan.Schedule.*;
import static java.math.BigDecimal.ZERO;

@Service
@Transactional
public class LoanService {
    public record Contract(Long id, long revision, String name, String kind, BigDecimal rate, boolean automatic,
                           Schedule schedule, Long cardId, BigDecimal limit) {}
    public record Payment(long revision, Long dueId, LocalDate date, BigDecimal amount, BigDecimal interest,
                          String kind, Long transferId) {}

    private final LoanBook book;
    private final Accounts accounts;
    private final Clock clock;
    private final JdbcTemplate db;
    public LoanService(LoanBook book, Accounts accounts, Clock clock, JdbcTemplate db) {
        this.db=db;
        this.book=book;
        this.accounts=accounts;
        this.clock=clock;
    }

    public void configure(long user, Settings settings) {
        configure(user,settings,false,null);
    }

    public void configure(long user, Settings settings, boolean confirmBackward, LocalDate previousStart) {
        accounts.lock(user);
        require(settings.starts()!=null && settings.runAt()!=null,"Укажите дату начала и время");
        require(accounts.list(user,accounts.today()).stream().anyMatch(a -> a.id()==settings.accountId()
                && a.available() && !a.archived()),"Выберите доступный счёт");
        require(!db.queryForList("SELECT id FROM finance_categories WHERE user_id=? AND id=? AND type='EXPENSE'",
                Long.class,user,settings.categoryId()).isEmpty(),"Выберите категорию расходов");
        var old = book.settings(user);
        if (old == null) {
            db.update("INSERT INTO loan_settings(user_id,account_id,category_id,starts,run_at,enabled) VALUES(?,?,?,?,?,?)",
                    user,settings.accountId(),settings.categoryId(),settings.starts(),settings.runAt(),settings.enabled());
        } else {
            if (previousStart!=null && !previousStart.equals(old.starts()))
                throw new Accounts.Conflict("Дата начала учёта изменилась. Обновите настройки");
            if (!old.starts().equals(settings.starts())) {
                require(!old.startLocked(),"После платежа или сверки изменить начало учёта нельзя");
                require(!settings.starts().isBefore(old.starts()) || confirmBackward,
                        "Подтвердите перенос начала учёта назад. Возможны повторные расходы");
                db.update("""
                        UPDATE loan_dues SET historical=(due_date < ?)
                        WHERE user_id=? AND NOT replaced AND kind IN ('PLAN','CARD')
                        """,settings.starts(),user);
                db.update("UPDATE loans SET revision=revision+1 WHERE user_id=?",user);
            }
            if (!old.enabled() && settings.enabled()) pausePast(user,null);
            db.update("UPDATE loan_settings SET account_id=?,category_id=?,starts=?,run_at=?,enabled=? WHERE user_id=?",
                    settings.accountId(),settings.categoryId(),settings.starts(),settings.runAt(),settings.enabled(),user);
        }
    }

    private void pausePast(long user, Long id) {
        db.update("UPDATE loan_dues SET hold=true WHERE user_id=? AND due_date<=? AND loan_id=coalesce(?,loan_id)",
                user,accounts.today(),id);
    }

    private Loan current(Book state, long id, long revision) {
        var loan = state.find(id);
        if (revision!=loan.revision()) throw new Accounts.Conflict("График изменился. Обновите данные");
        return loan;
    }

    public long save(long user, Contract c) {
        accounts.lock(user);
        var state = book.read(user);
        require(state.settings()!=null,"Сначала задайте настройки кредитов");
        require(c.kind()!=null && Set.of("CARD","LOAN","MORTGAGE").contains(c.kind()),"Выберите тип кредита");
        require(c.rate()==null || c.rate().signum()>=0 && c.rate().scale()<=5 && c.rate().compareTo(new BigDecimal("1000"))<=0,
                "Проверьте ставку");
        boolean card = c.kind().equals("CARD");
        Loan old = c.id()==null ? null : current(state,c.id(),c.revision());
        var schedule = c.schedule();
        require(old!=null || card || schedule!=null,"Укажите график");
        require(card == (c.cardId()!=null) && (!card || schedule==null),"Проверьте вид договора");
        if (old!=null) require(Objects.equals(old.cardId(),c.cardId()),"Нельзя заменить привязанный счёт карты");
        if (card) {
            positive(c.limit());
            require(accounts.list(user,accounts.today()).stream().anyMatch(a -> a.id().equals(c.cardId())
                    && !a.archived() && !a.available()),"Выберите счёт карты вне доступной суммы");
        }
        String key = null;
        require(c.revision()==0 || old!=null,"Проверьте версию договора");
        if (schedule!=null) {
            schedule.validate();
            key = schedule.key();
            if (key!=null) {
                require(key.matches("[a-f0-9-]{36}"),"Некорректный ключ");
                var matched = book.match(user,key);
                if (matched!=null && !matched.equals(c.id())) throw new Accounts.Conflict("Уже есть договор №"+matched);
                if (old!=null) require(db.queryForObject(
                        "SELECT count(*) FROM loans WHERE id=? AND user_id=? AND (bank_key IS NULL OR bank_key=?)",
                        Integer.class,old.id(),user,key)==1,"Файл другого договора");
            }
        }
        var original = card ? c.limit() : old==null ? schedule.original() : old.original();
        String name = c.name()==null ? "" : c.name().strip();
        if (name.isEmpty()) {
            if (old!=null) name=old.name();
            else if (card) name="Кредитная карта";
            else name=defaultName(schedule,state);
        }
        require(name.length()<=200,"Слишком длинное название");
        long id;
        if (old==null) {
            id=book.insert("""
                    INSERT INTO loans(user_id,name,kind,original,rate,automatic,bank_key,card_id)
                    VALUES(?,?,?,?,?,?,?,?)
                    """,user,name,c.kind(),original,c.rate(),c.automatic(),key,c.cardId());
        } else {
            id=old.id();
            if (!old.automatic() && c.automatic()) pausePast(user,id);
            db.update("""
                    UPDATE loans SET name=?,kind=?,rate=?,automatic=?,revision=revision+1,
                    original=?,bank_key=coalesce(bank_key,?) WHERE user_id=? AND id=?
                    """,name,c.kind(),c.rate(),c.automatic(),original,key,user,id);
        }
        if (schedule!=null) replace(user,id,old,schedule,state.settings().starts());
        return id;
    }

    private String defaultName(Schedule schedule,Book state) {
        var date=schedule.rows().get(0).date();
        var month=date.format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",Locale.forLanguageTag("ru")));
        var amount=java.text.NumberFormat.getNumberInstance(Locale.forLanguageTag("ru")).format(schedule.original());
        var base="Сбер "+amount+" ("+month+")";
        var used=new HashSet<String>();
        for (var loan:state.loans()) used.add(loan.name());
        var name=base;
        for (int i=2;used.contains(name);i++) name=base+" · "+i;
        return name;
    }

    private void replace(long user,long id,Loan old,Schedule schedule,LocalDate starts) {
        var previous=schedule.original();
        var cutoff=starts;
        if (old!=null) {
            for (Due d:old.rows()) {
                if (d.historical() || !d.receipts().isEmpty() || d.kind().equals("ADJUST")) {
                    if (!d.date().isBefore(cutoff)) cutoff=d.date().plusDays(1);
                }
            }
            // A reconciliation supersedes earlier open rows, but never silently discards later arrears.

            var boundary=cutoff;
            var expected=old.rows().stream().filter(d -> d.kind().equals("PLAN") && d.outstanding().signum()>0).toList();
            var incoming=schedule.rows().stream().filter(row -> !row.date().isBefore(boundary)).toList();
            if (!old.review() && expected.size()==incoming.size()) {
                boolean same=true;
                for (int i=0;i<incoming.size();i++) {
                    var before=expected.get(i);
                    var after=incoming.get(i);
                    same &= before.date().equals(after.date()) && before.amount().compareTo(after.amount())==0
                            && before.remaining().compareTo(after.remaining())==0;
                }
                if (same) return;
            }
            for (Due d:old.rows()) {
                if (d.kind().equals("PLAN") && d.outstanding().signum()>0) {
                    require(!d.date().isBefore(cutoff) || old.review(),"Сначала сверьте пропущенные платежи");
                    db.update("UPDATE loan_dues SET replaced=true WHERE user_id=? AND id=?",user,d.id());
                }
            }
        }
        var heldDates = new HashSet<LocalDate>();
        if (old!=null) for (var due:old.rows()) {
            if (due.hold() && due.outstanding().signum()>0) heldDates.add(due.date());
        }
        boolean first=true;
        for (Row row:schedule.rows()) {
            var principal=previous.subtract(row.remaining());
            if (old==null || !row.date().isBefore(cutoff)) {
                if (first && old!=null) require(previous.compareTo(old.debt())==0,
                        "Начальный остаток "+previous+" расходится с долгом "+old.debt()+". Проведите сверку");
                first=false;
                long due=book.add(user,id,old==null?1:old.revision()+1,row.date(),"PLAN",row.amount(),principal,row.remaining(),
                        row.date().isBefore(starts));
                if (heldDates.contains(row.date()))
                    db.update("UPDATE loan_dues SET hold=true WHERE user_id=? AND id=?",user,due);
            }
            previous=row.remaining();
        }
        require(!first || old==null || old.debt().signum()==0,"График не содержит будущих платежей");
        db.update("UPDATE loans SET review=false WHERE user_id=? AND id=?",user,id);
    }

    public void pay(long user,long id,Payment p) {
        accounts.lock(user);
        var state=book.read(user);
        var loan=current(state,id,p.revision());
        var settings=state.settings();
        require(p.date()!=null && p.kind()!=null,"Укажите дату и действие");
        if (p.kind().equals("STATEMENT")) {
            require(loan.cardId()!=null && p.date().compareTo(settings.starts())>=0,"Проверьте карту и дату");
            positive(p.amount());
            for (Due d:loan.rows()) {
                if (d.outstanding().signum()>0) {
                    require(Objects.equals(p.dueId(),d.id()) && p.amount().compareTo(d.paid())>=0,
                            "Подтвердите изменение открытой выписки и проверьте сумму");
                    db.update("UPDATE loan_dues SET amount=?,due_date=? WHERE user_id=? AND id=?",
                            p.amount(),p.date(),user,d.id());
                    touch(user,id,false);
                    return;
                }
            }
            book.add(user,id,loan.revision(),p.date(),"CARD",p.amount(),ZERO,null,false);
            touch(user,id,false);
            return;
        }
        require(!p.date().isAfter(accounts.today()) && !p.date().isBefore(settings.starts()),"Дата вне периода учёта");
        if (p.kind().equals("ADJUST")) {
            Accounts.money(p.amount());
            require(loan.cardId()==null && p.amount().signum()>=0,"Укажите остаток основного долга");
            if (loan.debt().compareTo(p.amount())==0 && !loan.review()) return;
            book.add(user,id,loan.revision(),p.date(),"ADJUST",ZERO,loan.debt().subtract(p.amount()),p.amount(),false);
            finishEarly(user,loan,p.amount());
            return;
        }
        if (p.kind().equals("PAY")) {
            require(p.dueId()!=null,"Выберите платёж");
            var d=loan.due(p.dueId());
            require(d.outstanding().signum()>0 && !loan.review(),"Платёж уже учтён или нужна сверка");
            execute(user,settings,loan,d,p,false);
            return;
        }
        require(loan.cardId()==null && Set.of("TERM","REDUCE").contains(p.kind()),"Выберите способ погашения");
        var principal=split(p.amount(),p.interest(),loan.debt());
        positive(principal);
        long due=book.add(user,id,loan.revision(),p.date(),p.kind(),p.amount(),principal,loan.debt().subtract(principal),false);
        expense(user,settings,loan,due,p,"MANUAL");
        finishEarly(user,loan,loan.debt().subtract(principal));
    }

    private void lockStart(long user) {
        db.update("UPDATE loan_settings SET start_locked=true WHERE user_id=? AND NOT start_locked",user);
    }

    private void finishEarly(long user,Loan loan,BigDecimal balance) {
        lockStart(user);
        if (balance.signum()==0) {
            for (var d:loan.rows()) if (d.outstanding().signum()>0)
                db.update("UPDATE loan_dues SET replaced=true WHERE user_id=? AND id=?",user,d.id());
        }
        touch(user,loan.id(),balance.signum()!=0);
    }

    private BigDecimal split(BigDecimal amount,BigDecimal interest,BigDecimal debt) {
        positive(amount);
        Accounts.money(interest);
        var principal=amount.subtract(interest);
        require(interest.signum()>=0 && principal.signum()>=0 && principal.compareTo(debt)<=0,"Проверьте долг и проценты");
        return principal;
    }

    private void touch(long user,long id,boolean review) {
        db.update("UPDATE loans SET revision=revision+1,review=? WHERE user_id=? AND id=?",review,user,id);
    }

    private void expense(long user,Settings s,Loan loan,long due,Payment p,String source) {
        db.update("""
                INSERT INTO finance_operations(user_id,account_id,category_id,operation_date,amount,comment_text,
                    due_id,loan_interest,loan_source,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
                """,user,s.accountId(),s.categoryId(),p.date(),p.amount(),loan.name(),due,p.interest(),source);
    }

    private void execute(long user,Settings s,Loan loan,Due d,Payment p,boolean auto) {
        String source=auto?"AUTO":"MANUAL";
        boolean review=false;
        if (loan.cardId()!=null) {
            positive(p.amount());
            require(p.amount().compareTo(d.outstanding())<=0,"Перевод превышает остаток выписки");
            if (p.transferId()!=null) {
                require(db.update("""
                        UPDATE finance_transfers SET due_id=?,loan_source=? WHERE user_id=? AND id=?
                        AND due_id IS NULL AND source_id=? AND destination_id=? AND amount=? AND movement_date=?
                        AND NOT EXISTS (SELECT 1 FROM finance_operations WHERE transfer_id=?)
                        """,d.id(),source,user,p.transferId(),s.accountId(),loan.cardId(),p.amount(),p.date(),p.transferId())==1,
                        "Перевод не найден или уже связан");
            } else {
                require(p.amount().compareTo(loan.debt())<=0,"Перевод превышает долг карты");
                db.update("""
                        INSERT INTO finance_transfers(user_id,source_id,destination_id,amount,movement_date,comment_text,due_id,loan_source)
                        VALUES(?,?,?,?,?,?,?,?)
                        """,user,s.accountId(),loan.cardId(),p.amount(),p.date(),loan.name(),d.id(),source);
            }
        } else {
            var principal=split(p.amount(),p.interest(),loan.debt());
            review=principal.compareTo(d.principal())!=0;
            expense(user,s,loan,d.id(),p,source);
        }
        lockStart(user);
        touch(user,loan.id(),review);
    }

    public void automatic(long user,long loanId,long dueId) {
        accounts.lock(user);
        var state=book.read(user);
        var s=state.settings();
        var loan=state.find(loanId);
        if (!s.enabled() || !loan.automatic() || loan.review()) return;
        var d=loan.rows().stream().filter(row -> row.id()==dueId).findFirst().orElse(null);
        var today=accounts.today();
        if (d==null || d.hold() || d.outstanding().signum()==0 || d.date().isAfter(today)
                || d.date().equals(today) && LocalTime.now(clock).isBefore(s.runAt())) return;
        var amount=d.outstanding();
        if (loan.cardId()!=null && amount.compareTo(loan.debt())>0) return;
        var paymentDate=firstFundedDate(user,s.accountId(),d.date(),today,amount);
        if (paymentDate==null) return;
        execute(user,s,loan,d,new Payment(loan.revision(),dueId,paymentDate,amount,
                d.amount().subtract(d.principal()),"PAY",null),true);
    }

    private LocalDate firstFundedDate(long user,long account,LocalDate due,LocalDate today,BigDecimal amount) {
        if (accounts.list(user,today).stream().noneMatch(a -> a.id()==account && a.balance().compareTo(amount)>=0))
            return null;
        if (due.equals(today)) return today;
        var balance=accounts.list(user,due).stream().filter(a -> a.id()==account).findFirst().orElseThrow().balance();
        if (balance.compareTo(amount)>=0) return due;

        // A restart can be days after the top-up. Only movement dates can change the balance.
        record Movement(LocalDate date, BigDecimal delta) {}
        var movements=db.query("""
                SELECT movement_date, sum(delta) FROM finance_entries
                WHERE user_id=? AND account_id=? AND movement_date>? AND movement_date<=?
                GROUP BY movement_date ORDER BY movement_date
                """,(rs,i)->new Movement(rs.getObject(1,LocalDate.class),rs.getBigDecimal(2)),
                user,account,due,today);
        for (var movement:movements) {
            balance=balance.add(movement.delta());
            if (balance.compareTo(amount)>=0) return movement.date();
        }
        return null;
    }
}

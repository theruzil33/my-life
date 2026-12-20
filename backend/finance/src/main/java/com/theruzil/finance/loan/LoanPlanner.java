package com.theruzil.finance.loan;

import java.math.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import com.theruzil.finance.account.Accounts;
import com.theruzil.finance.loan.LoanBook.*;
import static com.theruzil.finance.loan.Schedule.require;
import static java.math.BigDecimal.ZERO;
import static java.math.RoundingMode.HALF_UP;

public final class LoanPlanner {
    public record Options(BigDecimal extra, boolean rollover, boolean mortgage, List<Long> order, Long loanId) {}
    public record Result(String name, BigDecimal interest, BigDecimal saving, Map<Long,LocalDate> closed,
                         Map<YearMonth,BigDecimal> monthly) {}

    private static BigDecimal factor(LocalDate from,LocalDate to,BigDecimal rate) {
        BigDecimal sum=ZERO;
        while (from.isBefore(to)) {
            var end=from.plusYears(1).withDayOfYear(1);
            if (end.isAfter(to)) end=to;
            var days=BigDecimal.valueOf(ChronoUnit.DAYS.between(from,end));
            sum=sum.add(rate.multiply(days).divide(BigDecimal.valueOf(100L*from.lengthOfYear()),16,HALF_UP));
            from=end;
        }
        return sum;
    }

    private static final class Debt {
        final Loan loan;
        final List<Due> dues;
        BigDecimal balance, payment;
        LocalDate previous;
        int index;
        boolean changed;

        Debt(Loan loan,LocalDate today) {
            this.loan=loan;
            balance=loan.debt();
            dues=loan.rows().stream().filter(d -> d.outstanding().signum()>0).toList();
            require(!loan.review() && !dues.isEmpty() && !dues.get(0).date().isBefore(today),
                    "Сначала сверьте график и просроченные платежи");
            if (loan.rate()==null) throw new com.theruzil.finance.balance.InvalidBalanceDataException("Для расчёта укажите ставку по договору "+loan.name());
            previous=today;
        }

        BigDecimal regular() {
            return dues.get(Math.min(index,dues.size()-1)).amount();
        }

        BigDecimal reducePayment() {
            BigDecimal discount=BigDecimal.ONE, sum=ZERO;
            var date=previous;
            for (var due:dues) {
                discount=discount.divide(BigDecimal.ONE.add(factor(date,due.date(),loan.rate())),16,HALF_UP);
                sum=sum.add(discount);
                date=due.date();
            }
            return balance.divide(sum,2,HALF_UP);
        }
    }

    public static List<Result> simulate(Book state,LocalDate today,Options options) {
        Accounts.money(options.extra());
        require(options.extra().signum()>=0,"Укажите неотрицательную сумму");
        var loans=state.loans().stream().filter(l -> l.cardId()==null && l.debt().signum()>0)
                .filter(l -> options.loanId()!=null ? options.loanId()==l.id() : options.mortgage() || !l.kind().equals("MORTGAGE")).toList();
        require(!loans.isEmpty(),"Нет подходящих кредитов");
        var base=new TreeMap<YearMonth,BigDecimal>();
        var dates=new HashMap<Long,LocalDate>();
        BigDecimal total=ZERO;
        for (Loan l:loans) for (Due d:l.rows()) if (d.outstanding().signum()>0) {
            base.merge(YearMonth.from(d.date()),d.amount(),BigDecimal::add);
            dates.put(l.id(),d.date());
            total=total.add(d.amount().subtract(d.principal()));
        }
        var results=new ArrayList<Result>();
        results.add(new Result("По графику",total,ZERO,dates,base));
        var order=options.order()==null?List.<Long>of():options.order();
        var modes=options.loanId()==null ? List.of("Лавина","Снежный ком","Освобождение бюджета","Свой порядок")
                : List.of("Сократить срок","Уменьшить платёж");
        for (String mode:modes) {
            var debts=loans.stream().map(l -> new Debt(l,today)).collect(java.util.stream.Collectors.toCollection(ArrayList::new));
            var monthly=new TreeMap<YearMonth,BigDecimal>();
            var closed=new HashMap<Long,LocalDate>();
            BigDecimal interest=ZERO, freed=ZERO;
            if (options.loanId()!=null && options.extra().signum()>0) {
                var debt=debts.get(0);
                require(options.extra().compareTo(debt.balance)<=0,"Сумма превышает долг");
                debt.balance=debt.balance.subtract(options.extra());
                debt.changed=true;
                monthly.put(YearMonth.from(today),options.extra());
                if (debt.balance.signum()==0) {
                    closed.put(debt.loan.id(),today);
                    debts.clear();
                } else if (mode.equals("Уменьшить платёж")) debt.payment=debt.reducePayment();
            }
            var month=YearMonth.from(today);
            while (!debts.isEmpty()) {
                require(ChronoUnit.MONTHS.between(YearMonth.from(today),month)<1200,"Слишком большой срок");
                BigDecimal budget=options.loanId()==null ? options.extra().add(freed) : ZERO;
                for (var debt:debts) {
                    while (debt.balance.signum()>0 && debt.index<debt.dues.size()) {
                        var due=debt.dues.get(debt.index);
                        if (!YearMonth.from(due.date()).equals(month)) break;
                        debt.index++;
                        var fee=debt.changed ? debt.balance.multiply(factor(debt.previous,due.date(),debt.loan.rate())).setScale(2,HALF_UP)
                                : due.amount().subtract(due.principal());
                        var amount=debt.payment==null?due.amount():debt.payment;
                        var payoff=debt.balance.add(fee);
                        amount=debt.index==debt.dues.size()?payoff:amount.min(payoff);
                        require(amount.compareTo(fee)>=0,"Ставка не соответствует графику");
                        debt.balance=payoff.subtract(amount);
                        monthly.merge(month,amount,BigDecimal::add);
                        interest=interest.add(fee);
                        debt.previous=due.date();
                        if (debt.balance.signum()==0) closed.put(debt.loan.id(),due.date());
                    }
                }
                Comparator<Debt> priority=switch(mode) {
                    case "Лавина" -> Comparator.comparing((Debt d)->d.loan.rate()).reversed();
                    case "Снежный ком" -> Comparator.comparing(d->d.balance);
                    case "Освобождение бюджета" -> (a,b)->b.regular().multiply(a.balance).compareTo(a.regular().multiply(b.balance));
                    default -> Comparator.comparingInt(d -> order.contains(d.loan.id()) ? order.indexOf(d.loan.id()) : Integer.MAX_VALUE);
                };
                debts.sort(priority.thenComparingLong(d -> d.loan.id()));
                for (var debt:debts) {
                    if (budget.signum()>0 && debt.balance.signum()>0 && YearMonth.from(debt.previous).equals(month)) {
                        var extra=budget.min(debt.balance);
                        debt.balance=debt.balance.subtract(extra);
                        debt.changed=true;
                        budget=budget.subtract(extra);
                        monthly.merge(month,extra,BigDecimal::add);
                        if (debt.balance.signum()==0) closed.put(debt.loan.id(),debt.previous);
                    }
                    if (options.rollover() && debt.balance.signum()==0) freed=freed.add(debt.regular());
                }
                debts.removeIf(d->d.balance.signum()==0);
                month=month.plusMonths(1);
            }
            results.add(new Result(mode,interest,total.subtract(interest),closed,monthly));
        }
        return results;
    }
}

import { outstanding } from './loanData'

const cents = v => Math.round(v * 100)
const monthOf = date => date.slice(0, 7)
const days = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000

// All ledger amounts are integer kopecks. Keep each imported period's effective
// interest ratio, scaling it down only after an extra payment.
export function repayment(loans, today, plan) {
  const current = monthOf(today)
  const contracts = loans.filter(l => !l.cardId)
  const paid = contracts.flatMap(l => l.rows.flatMap(d => d.receipts))
    .filter(r => monthOf(r.date) === current).reduce((sum, r) => sum + cents(r.amount), 0)
  const schedule = new Map()
  const debts = []
  for (const loan of contracts.filter(l => l.debt > 0)) {
    if (loan.rate == null) return { error: 'Укажите ставку по договору ' + loan.name }
    const dues = loan.rows.filter(outstanding)
    if (loan.review || !dues.length || dues[0].date < today || dues.some(d => d.remaining == null))
      return { error: 'Сверьте график и просроченные платежи по договору ' + loan.name }
    const debt = { loan, balance: cents(loan.debt), accrued: 0,
      last: loan.id === plan.lastLoan || loan.kind === 'MORTGAGE',
      previous: loan.rows.filter(d => d.kind === 'PLAN' && d.date < dues[0].date).at(-1)?.date }
    debts.push(debt)
    for (const due of dues) {
      const key = monthOf(due.date)
      if (!schedule.has(key)) schedule.set(key, [])
      schedule.get(key).push({ debt, due })
    }
  }
  debts.sort((a,b) => a.last - b.last || (b.loan.rate ?? 0) - (a.loan.rate ?? 0)
    || a.balance - b.balance || a.loan.id - b.loan.id)
  const months = []
  const bonuses = new Map(plan.bonuses.map(b => [monthOf(b.date), b]))
  const keys = new Set(schedule.keys())
  if (paid || bonuses.has(current)) keys.add(current)
  for (const month of [...keys].sort()) {
    if (!debts.some(d => d.balance)) break
    const bonus = bonuses.get(month)
    const row = { month, paid: month === current ? paid : 0, regular: 0, extra: 0,
      bonus: bonus ? cents(bonus.amount) : 0, date: bonus?.date, payments: [] }
    for (const { debt, due } of schedule.get(month) ?? []) {
      if (!debt.balance) continue
      const amount = cents(due.amount)
      const principal = cents(due.principal)
      const opening = cents(due.remaining) + principal
      if (opening <= 0) return { error: 'Проверьте остаток по договору ' + debt.loan.name }
      const interest = Math.round((amount - principal) * debt.balance / opening) + debt.accrued
      const payment = Math.min(amount, debt.balance + interest)
      debt.balance += interest - payment
      debt.previous = due.date
      debt.lastExtra = null
      debt.accrued = 0
      row.regular += payment
    }
    const available = cents(plan.monthly) - row.paid - row.regular
    row.shortfall = Math.max(0, -available - row.bonus)
    function allocate(budget, date) {
      for (const debt of debts) {
        if (budget <= 0) break
        if (!debt.balance || !debt.previous || monthOf(debt.previous) !== month) continue
        const { loan, previous } = debt
        const when = [today, previous, date ?? previous].sort().at(-1)
        const year = Number(month.slice(0,4))
        const elapsed = days(debt.lastExtra ?? previous, when)
        const fee = Math.round(debt.balance * loan.rate / 100 * elapsed / days(year+'-01-01', (year+1)+'-01-01'))
        if (budget <= fee) break
        const amount = Math.min(budget, debt.balance + fee)
        const reduction = amount - fee
        // Remaining principal will accrue a full period next month. Only
        // account for the elapsed interest on it once.
        debt.balance -= reduction
        debt.accrued = debt.balance ? Math.round((debt.accrued - fee) * debt.balance / (debt.balance + reduction)) : 0
        debt.lastExtra = when
        row.payments.push({ loan, amount, date: when, bonus: !!date, closed: !debt.balance })
        budget -= amount
        row.extra += amount
      }
      return budget
    }
    allocate(Math.max(0, available))
    if (bonus) row.unused = allocate(Math.max(0, row.bonus + Math.min(0, available)), bonus.date)
    row.balance = debts.reduce((sum,d) => sum + d.balance, 0)
    months.push(row)
  }
  return { months }
}

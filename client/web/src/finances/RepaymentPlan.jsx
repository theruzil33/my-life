import { useEffect, useState } from 'react'
import { financeApi } from '../api/financeApi'
import { repayment } from './repayment'
import { money } from './money'

const rub = cents => money(cents / 100)
const label = month => new Date(month + '-01T12:00:00').toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })

function Month({ row, first }) {
  return <details className="repay-month" open={first}>
    <summary><strong>{label(row.month)}</strong>
      {row.bonus > 0 && <span>Премия {rub(row.bonus)}</span>}
      <b>Досрочно {rub(row.extra)}</b>
    </summary>
    <div className="repay-info">
      {row.paid > 0 && <span>Уже внесено {rub(row.paid)}</span>}
      <span>По графику осталось {rub(row.regular)}</span>
      <span>Всего за месяц {rub(row.paid + row.regular + row.extra)}</span>
    </div>
    {row.shortfall > 0 && <p role="alert">Сверх бюджета потребуется {rub(row.shortfall)}</p>}
    {row.payments.map(({ loan, date, bonus, amount, closed }) =>
      <div className="repay-line" key={loan.id + ':' + bonus}>
        <div><strong>{loan.name} №{loan.id}</strong>
          <small>{date.slice(8)}.{date.slice(5,7)} · {loan.rate}% · {bonus ? 'Из премии' : 'Из бюджета'}
            {closed && ' · Закрытие'}</small></div>
        <b>{rub(amount)}</b>
      </div>)}
    {!row.payments.length && <p>Досрочных взносов нет.</p>}
    <div className="repay-info"><span>Долг после выплат {rub(row.balance)}</span>
      {row.unused > 0 && <span>Остаток премии {rub(row.unused)}</span>}</div>
  </details>
}

export default function RepaymentPlan({ token, loans, today }) {
  const [plan, setPlan] = useState()
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let ignore = false
    financeApi.loans(token, '/repayment').then(data => {
      if (!ignore) { setPlan(data || null); setError('') }
    }).catch(err => { if (!ignore) setError(err.message) })
    return () => { ignore = true }
  }, [token])
  async function save(e) {
    e.preventDefault()
    setSaving(true)
    try {
      const result = await financeApi.loans(token, '/repayment', {
        monthly: Number(draft.monthly), lastLoan: Number(draft.lastLoan) || null,
        bonuses: draft.bonuses.map(b => ({ date: b.date, amount: Number(b.amount) })),
      })
      setPlan(result)
      setDraft(null)
      setError('')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  function changeBonus(i, patch) {
    setDraft({ ...draft, bonuses: draft.bonuses.map((b,j) => i === j ? { ...b, ...patch } : b) })
  }
  const result = plan && repayment(loans, today, plan)
  const end = result?.months?.at(-1)
  return <div className="wallet-block">
    <div className="wallet-bar"><strong>Досрочные взносы по месяцам</strong>
      {plan !== undefined && !draft && <button onClick={() => setDraft(plan ?? { monthly: '', bonuses: [] })}>
        {plan ? 'Настроить план' : 'Создать план'}</button>}</div>
    {error && <p role="alert">{error}</p>}
    {draft && <form onSubmit={save}><fieldset disabled={saving}>
      <div className="loan-fields">
        <label>Всего на кредиты в месяц, ₽
          <input required type="number" step=".01" min=".01" value={draft.monthly}
            onChange={e => setDraft({ ...draft, monthly: e.target.value })} /></label>
        <label>Погасить последним вместе с ипотекой
          <select value={draft.lastLoan ?? ''} onChange={e => setDraft({ ...draft, lastLoan: e.target.value })}>
            <option value="">Только ипотека</option>
            {loans.filter(l => !l.cardId).map(l => <option key={l.id} value={l.id}>{l.name} №{l.id}</option>)}
          </select></label>
      </div>
      <small>Укажите дату, с которой доступна премия, и сумму за вычетом резерва. Одна премия в месяц.</small>
      {draft.bonuses.map((b,i) => <div key={i} className="loan-fields">
        <label>Дата взноса<input type="date" required value={b.date} onChange={e => changeBonus(i,{ date:e.target.value })} /></label>
        <label>Из премии, ₽<input type="number" required min=".01" step=".01" value={b.amount}
          onChange={e => changeBonus(i,{ amount:e.target.value })} /></label>
        <button type="button" onClick={() => setDraft({ ...draft, bonuses: draft.bonuses.filter((_,j) => j !== i) })}>Убрать</button>
      </div>)}
      <div className="wallet-tools">
        <button type="button" onClick={() => setDraft({ ...draft, bonuses: [...draft.bonuses, { date:'', amount:'' }] })}>＋ Премия</button>
        <button className="primary">Сохранить план</button>
        <button type="button" onClick={() => { setDraft(null); setError('') }}>Отмена</button>
      </div>
    </fieldset></form>}
    {plan && <>
      <div className="wallet-bar loan-totals">
        <div>Бюджет в месяц<strong>{money(plan.monthly)}</strong></div>
        {end && <div>До закрытия<strong>{end.balance ? 'Проверьте график' : label(end.month)}</strong></div>}
        {plan.lastLoan && <div>Последним<strong>{loans.find(l => l.id === plan.lastLoan)?.name} №{plan.lastLoan}</strong></div>}
      </div>
      <small>Сначала обязательные платежи, затем досрочные по убыванию ставки. Ипотека в конце. Без карт.
        Даты и суммы ориентировочные. План не списывает деньги. После взноса обновите график.</small>
      {result.error && <p role="alert">{result.error}</p>}
      {result.months?.map((row,i) => <Month key={row.month} row={row} first={!i} />)}
    </>}
  </div>
}

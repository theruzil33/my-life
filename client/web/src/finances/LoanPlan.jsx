import { useState } from 'react'
import { financeApi } from '../api/financeApi'
import { outstanding } from './loanData'
import { money } from './money'

export default function LoanPlan({ loans, token, single = false }) {
  const active = loans.filter(l => !l.cardId && l.debt > 0)
  const [results, setResults] = useState([])
  const [error, setError] = useState('')
  const [order, setOrder] = useState(active.map(l => l.id))
  const [mortgage, setMortgage] = useState(true)
  const monthly = {}
  for (const loan of active) {
    if (!mortgage && loan.kind === 'MORTGAGE') continue
    for (const due of loan.rows.filter(outstanding)) {
      const month = due.date.slice(0, 7)
      monthly[month] = (monthly[month] || 0) + outstanding(due)
    }
  }
  const max = Math.max(1, ...Object.values(monthly))
  async function simulate(e) {
    e.preventDefault()
    const form = new FormData(e.target)
    setError('')
    try {
      setResults(await financeApi.loans(token, '/simulate', { extra: Number(form.get('extra')),
        rollover: form.has('rollover'), mortgage, order, loanId: single ? loans[0].id : null }))
    } catch (err) { setResults([]); setError(err.message) }
  }
  if (!active.length) return <p>Нет активных кредитов для расчёта.</p>
  return <div className="wallet-block">
    <strong>{single ? 'Предварительный расчёт взноса сегодня' : 'Сравнить стратегии погашения'}</strong>
    <form onSubmit={simulate} onChange={() => setResults([])}>
      <div className="loan-fields">
        <label>{single ? 'В основной долг' : 'Дополнительно в месяц'}
          <input required name="extra" type="number" step=".01" min="0" defaultValue="0" /></label>
        {!single && <>
          <label><input type="checkbox" name="rollover" defaultChecked /> Переносить освободившиеся платежи</label>
          <label><input type="checkbox" checked={mortgage} onChange={e => setMortgage(e.target.checked)} /> Включить ипотеку</label>
        </>}
        <button className="primary">Рассчитать</button>
      </div>
      {!single && <details><summary>Свой порядок</summary>
        {order.map((id, i) => <div key={id}>{i+1}. {active.find(l => l.id === id)?.name}
          {i > 0 && <button type="button" onClick={() => {
            const next = [...order]
            next.splice(i, 1)
            next.splice(i-1, 0, id)
            setOrder(next)
            setResults([])
          }}>↑ Выше</button>}</div>)}
      </details>}
    </form>
    <small>Оценка по введённым ставкам и дням в году. Без кредитных карт. Расчёт не создаёт платежей.</small>
    {error && <p role="alert">{error}</p>}
    {results.map(r => <details key={r.name}>
      <summary>{r.name} · до {Object.values(r.closed).sort().at(-1)} · экономия {money(r.saving)}</summary>
      <p>Проценты {money(r.interest)}</p>
      {active.filter(l => r.closed[l.id]).map(l => <div key={l.id}>{l.name} №{l.id} · {r.closed[l.id]}</div>)}
      <div className="loan-scroll">{Object.entries(r.monthly).map(([m, v]) => <div key={m}>{m} · {money(v)}</div>)}</div>
    </details>)}
    {!single && <><strong>Нагрузка по графику</strong>
      <div className="loan-scroll">{Object.keys(monthly).sort().map(m => <div key={m} className="loan-bar">
        {m} <meter value={monthly[m]} max={max} /> {money(monthly[m])}
      </div>)}</div></>}
  </div>
}

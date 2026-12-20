import { useState, useEffect } from 'react'
import { useAuth } from '../auth/AuthContext'
import { financeApi } from '../api/financeApi'
import { addDays, monthRange } from './dates'
import { money } from './money'

export default function LoanForecast({ today, version, onLoans }) {
  const { accessToken } = useAuth()
  const [period, setPeriod] = useState('pay')
  const [date, setDate] = useState(addDays(today, 1))
  const [other, setOther] = useState('')
  const [result, setResult] = useState(null)
  const until = { pay: '', month: addDays(monthRange(today.slice(0, 7)).to, 1),
    days: addDays(today, 30), custom: date }[period]
  const query = '?other=' + (other || 0) + (until ? '&until=' + until : '')
  useEffect(() => {
    let ignore = false
    financeApi.loans(accessToken, '/forecast' + query).then(data => {
      if (!ignore) setResult({ data, query, version })
    }).catch(e => { if (!ignore) setResult({ error: e.message, query, version }) })
    return () => { ignore = true }
  }, [accessToken, query, version])
  if (!result || (!result.data && !result.error)) return null
  const current = result.version === version && result.query === query
  const data = current ? result.data : null
  return <section className="wallet-section loans forecast" aria-label="Прогноз свободных денег">
    <div className="wallet-bar">
      <strong>Свободно {data ? money(data.free) : '—'}</strong>
      <select aria-label="Горизонт прогноза" value={period} onChange={e => setPeriod(e.target.value)}>
        <option value="pay">До зарплаты или аванса</option><option value="month">До конца месяца</option>
        <option value="days">На 30 дней</option><option value="custom">Перенести поступление</option>
      </select>
      {period === 'custom' && <input type="date" aria-label="Дата поступления" min={addDays(today, 1)}
        value={date} onChange={e => setDate(e.target.value)} />}
      <label>Прочие расходы <input type="number" step=".01" min="0" placeholder="0" value={other}
        onChange={e => setOther(e.target.value)} /></label>
    </div>
    {current && result.error && <span role="alert">{result.error}</span>}
    {data && <small>По {addDays(data.until, -1)} включительно · кредиты {money(data.loans)} · карты {money(data.cards)}
      {data.atBoundary > 0 && <> · на {data.until} отдельно {money(data.atBoundary)}</>}
      {data.next && <> · ближайший платёж {data.next} на {money(data.nextAmount)}</>}</small>}
    {data?.incomplete && <button onClick={onLoans}>Прогноз неполный · проверить график или выписку</button>}
  </section>
}

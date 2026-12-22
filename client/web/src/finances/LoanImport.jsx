import { useState } from 'react'
import { financeApi } from '../api/financeApi'
import { money } from './money'
import { parseRows, number, title, outstanding } from './loanData'

function draft(schedule, loan, used, estimate) {
  return { schedule, name: title(schedule, loan, used), kind: loan?.kind ?? 'LOAN',
    target: loan?.id ?? (schedule.key ? 'new' : ''), revision: loan?.revision ?? 0,
    automatic: loan?.automatic ?? true, estimate, rate: loan?.rate ?? estimate?.rate ?? '', selected: true }
}

const percent = rate => rate.toLocaleString('ru-RU', { maximumFractionDigits: 5 }) + '%'

function RateHint({ estimate, saved }) {
  if (!estimate) return null
  if (estimate.rate == null) return <p className="warning">
    Не удалось надёжно определить ставку. Сверьте её с договором. Для импорта ставка необязательна.
  </p>
  return <small>
    Оценка по графику на начало учёта — {percent(estimate.rate)} годовых.
    {estimate.periods.length > 1 && <> Изменения по датам платежей — {estimate.periods.map(p =>
      p.firstPayment.split('-').reverse().join('.') + ' — ' + percent(p.rate)).join(', ')}.</>}
    {saved != null && saved !== estimate.rate && <> В договоре сохранено {percent(saved)}. Проверьте ставку перед подтверждением.</>}
  </small>
}

function Review({ item, loans, starts, update }) {
  const { schedule, target } = item
  const old = loans.find(l => l.id === Number(target))
  const future = schedule.rows.filter(r => r.date >= starts)
  const debt = schedule.rows.filter(r => r.date < starts).at(-1)?.remaining ?? schedule.original
  return <div className="wallet-block">
    <label><input type="checkbox" checked={item.selected} onChange={e => update({ selected: e.target.checked })} />
      {item.file} · {schedule.rows.length} платежей · на начало учёта {money(debt)}</label>
    <div className="loan-fields">
      <label>Договор<select required={item.selected} value={target} disabled={!!item.matchId}
        onChange={e => {
          const chosen = loans.find(l => l.id === Number(e.target.value))
          update({ ...draft(schedule, chosen, new Set(loans.map(l => l.name)), item.estimate), target: e.target.value })
        }}>
        <option value="">Выберите договор</option><option value="new">Новый</option>
        {loans.filter(l => !l.cardId).map(l => <option key={l.id} value={l.id}>{l.name} №{l.id}</option>)}
      </select></label>
      <label>Название<input value={item.name} onChange={e => update({ name: e.target.value })} /></label>
      <label>Тип<select value={item.kind} onChange={e => update({ kind: e.target.value })}>
        <option value="LOAN">Потребительский</option><option value="MORTGAGE">Ипотека</option>
      </select></label>
      <label>Ставка, %<input type="number" min="0" step="any" value={item.rate} onChange={e => update({ rate: e.target.value })} /></label>
      <label><input type="checkbox" checked={item.automatic} onChange={e => update({ automatic: e.target.checked })} /> Автозапись</label>
    </div>
    <RateHint estimate={item.estimate} saved={old?.rate} />
    <details><summary>{old ? 'Сравнить графики' : 'Проверить график'} · с даты начала {future.length} строк</summary>
      {old && <p>Учётный долг {money(old.debt)}. Исполненные строки сохранятся.</p>}
      <div className="loan-scroll"><table><thead><tr><th>Дата</th>{old && <th>Было</th>}<th>Платёж</th><th>Остаток</th></tr></thead>
        <tbody>{[...new Set([...schedule.rows.map(r => r.date), ...(old?.rows.filter(outstanding).map(r => r.date) ?? [])])].sort()
          .map(date => {
            const row = schedule.rows.find(r => r.date === date)
            const before = old?.rows.find(r => r.date === date && r.kind === 'PLAN')
            return <tr key={date}><td>{date}</td>{old && <td>{before ? money(before.amount) : '—'}</td>}
              <td>{row ? money(row.amount) : '—'}</td><td>{row ? money(row.remaining) : '—'}</td></tr>
          })}</tbody></table></div>
    </details>
  </div>
}

export default function LoanImport({ token, loans, settings, onDone }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function read(files) {
    setBusy(true)
    const batch = []
    const used = new Set(loans.map(l => l.name))
    for (const file of files) {
      try {
        if (file.size > 5 * 1024 * 1024) throw new Error('Файл больше 5 МБ')
        const form = new FormData()
        form.append('file', file)
        const { schedule, matchId, revision, estimate } = await financeApi.loans(token, '/preview', form)
        const loan = loans.find(l => l.id === matchId)
        batch.push({ ...draft(schedule, loan, used, estimate), matchId, revision, file: file.name })
        used.add(batch.at(-1).name)
      } catch (e) { batch.push({ file: file.name, error: e.message }) }
    }
    setItems(batch)
    setBusy(false)
  }
  async function confirm(e) {
    e.preventDefault()
    setBusy(true)
    const rest = []
    for (const item of items) {
      if (!item.selected) { rest.push(item); continue }
      const { name, kind, rate, automatic, schedule, target, revision } = item
      try {
        await financeApi.loans(token, '', { name, kind, rate: number(rate), automatic, schedule, revision,
          id: target === 'new' ? null : Number(target) })
      } catch (err) { rest.push({ ...item, failure: err.message }) }
    }
    setItems(rest)
    setMessage('Сохранено договоров — ' + (items.length - rest.length))
    setBusy(false)
    onDone()
  }
  function manual(e) {
    e.preventDefault()
    const data = new FormData(e.target)
    try {
      setItems([draft({ original: Number(data.get('original')), rows: parseRows(data.get('rows')) }, null, new Set(loans.map(l => l.name)))])
      setMessage('')
    } catch (err) { setMessage(err.message) }
  }
  return <div className="wallet-block">
    <label>Графики Сбера · PDF до 5 МБ каждый <input type="file" accept=".pdf" multiple disabled={busy}
      onChange={e => { read([...e.target.files]); e.target.value = '' }} /></label>
    <details><summary>Ввести или вставить график вручную</summary>
      <form className="loan-fields" onSubmit={manual}>
        <label>Начальный долг<input name="original" required type="number" min=".01" step=".01" /></label>
        <label>Дата, платёж и остаток через «;» или табуляцию<textarea name="rows" required rows="4"
          placeholder={'06.01.2027; 550; 500\n06.02.2027; 510; 0'} /></label>
        <button disabled={busy}>Проверить</button>
      </form>
    </details>
    <small>До {settings.starts} строки попадут только в историю. Проверьте уже внесённые расходы.</small>
    {message && <p role="status">{message}</p>}
    {busy && <p>Обработка…</p>}
    <form onSubmit={confirm}><fieldset disabled={busy}>
      {items.map((item, i) => <div key={i}>
        {item.error ? <p role="alert">{item.file} · {item.error}</p> :
          <Review item={item} loans={loans} starts={settings.starts}
            update={patch => setItems(items.map((v, j) => i === j ? { ...v, ...patch } : v))} />}
        {item.failure && <p role="alert">{item.failure}</p>}
      </div>)}
      {items.some(i => i.selected) && <button className="primary">Подтвердить выбранные</button>}
    </fieldset></form>
  </div>
}

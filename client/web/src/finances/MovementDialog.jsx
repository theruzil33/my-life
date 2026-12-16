import { useEffect, useState } from 'react'
import { financeApi } from '../api/financeApi'
import { useAuth } from '../auth/AuthContext'
import FinanceDialog, { AccountSelect } from './FinanceDialog'
import { money, parseAmount } from './money'

export default function MovementDialog({ entry, accounts, categories, today, ...props }) {
  const { accessToken } = useAuth()
  const transfer = entry.type === 'TRANSFER'
  const main = accounts.find(a => a.main)
  const [amount, setAmount] = useState(String(entry.amount ?? ''))
  const [date, setDate] = useState(entry.date)
  const [comment, setComment] = useState(entry.comment ?? '')
  const [categoryId, setCategoryId] = useState(entry.categoryId ?? '')
  const [accountId, setAccountId] = useState(entry.accountId ?? entry.destinationAccountId ??
    (transfer ? accounts.find(a => !a.main)?.id : main.id))
  const [source, setSource] = useState(entry.sourceAccountId ?? (transfer ? main.id : null))
  const [topUp, setTopUp] = useState(false)
  const [custom, setCustom] = useState(null)
  const [removePair, setRemovePair] = useState(false)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const future = date > today
  useEffect(() => {
    if (!future) return
    let cancelled = false
    financeApi.accounts(accessToken, date).then(rows => {
      if (!cancelled) setPreview({ date, rows })
    }).catch(e => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [accessToken, future, date])

  const balances = future ? preview?.date === date ? preview.rows : [] : accounts
  const find = id => accounts.find(a => a.id === id)
  const others = accounts.filter(a => a.id !== accountId)
  const from = others.find(a => a.id === source)?.id ?? others.find(a => a.main)?.id ?? others[0]?.id
  const price = parseAmount(amount)
  const deficit = Math.max(0, Math.round(((price ?? 0) - (find(accountId)?.balance ?? 0)) * 100) / 100)
  const refill = custom ?? String(deficit || price || '')
  const extra = parseAmount(refill)
  const expense = entry.type === 'EXPENSE'
  const linked = entry.linked
  const label = transfer ? 'Перевод' : expense ? 'Расход' : 'Доход'
  const unlink = (entry.transferId || entry.operationId) &&
    (date !== entry.date || accountId !== (entry.accountId ?? entry.destinationAccountId))

  function save() {
    if (entry.remove) {
      if (transfer) return financeApi.removeTransfer(accessToken, entry.id)
      return financeApi.removeOperation(accessToken, entry.id, removePair ? entry.transferId : undefined)
    }
    if (!find(accountId) || ((transfer || topUp) && !find(from))) throw new Error('Проверьте выбранные счета')
    if (!price || (topUp && !extra)) throw new Error('Введите положительную сумму с точностью до копеек')
    const data = { amount: price, date, comment }
    if (transfer) return financeApi.saveTransfer(accessToken, {
      ...data, sourceAccountId: from, destinationAccountId: accountId,
    }, entry.id)
    if (topUp) data.topUp = { sourceAccountId: from, amount: extra }
    return financeApi.saveOperation(accessToken, { ...data, categoryId, accountId }, entry.id)
  }

  function after(id) {
    let value = balances.find(a => a.id === id)?.balance
    if (value == null) return '…'
    if (entry.id && entry.date <= (future ? date : today)) {
      if (id === entry.sourceAccountId) value += entry.amount
      if (id === entry.destinationAccountId) value -= entry.amount
    }
    if (id === from) value -= transfer ? price : extra
    if (id === accountId) value += transfer ? price : extra - price
    return money(value)
  }

  if (entry.remove) return <FinanceDialog {...props} title="Удалить запись?" submit="Удалить" onSave={save}>
    <strong>{label} · {money(entry.amount)}</strong>
    {linked && <>
      <span>{linked.sourceName ?? find(linked.sourceAccountId)?.name} → {find(linked.destinationAccountId)?.name} · {money(linked.amount)}</span>
      <label><input type="checkbox" disabled={!find(linked.sourceAccountId)} checked={removePair}
        onChange={e => setRemovePair(e.target.checked)} /> Также удалить связанный перевод</label>
    </>}
    {entry.operationId && <small>Связанная покупка останется в истории.</small>}
  </FinanceDialog>

  return <FinanceDialog {...props} title={label} submit="Сохранить" onSave={save}>
    <label className="auth-field">Сумма<input inputMode="decimal" value={amount}
      onChange={e => setAmount(e.target.value)} placeholder="0,00" /></label>
    {!transfer && <label className="auth-field">Категория
      <select required value={categoryId} onChange={e => setCategoryId(Number(e.target.value))}>
        <option value="">Выберите категорию</option>
        {categories.filter(c => c.type === entry.type).map(c =>
          <option value={c.id} key={c.id}>{c.group ? c.group + ' · ' : ''}{c.name}</option>)}
      </select>
    </label>}
    {transfer && <>
      <AccountSelect label="Откуда" accounts={others} value={from} onChange={setSource} />
      <button type="button" className="balance-edit" onClick={() => { setAccountId(from); setSource(accountId) }}>⇅ Поменять местами</button>
    </>}
    <AccountSelect label={transfer ? 'Куда' : 'Счёт'} accounts={transfer ? accounts.filter(a => a.id !== from) : accounts}
      value={accountId} onChange={id => { setAccountId(id); setTopUp(false); setCustom(null) }} />
    {expense && !entry.id && <>
      {price && deficit > 0 && <small>Не хватает {money(deficit)}. Без пополнения остаток станет отрицательным.</small>}
      {others.length > 0 && <label><input type="checkbox" checked={topUp} onChange={e => setTopUp(e.target.checked)} /> Пополнить перед покупкой</label>}
      {topUp && <>
        <AccountSelect label="Откуда" accounts={others} value={from} onChange={setSource} />
        <label className="auth-field">Сумма перевода<input inputMode="decimal" value={refill} onChange={e => setCustom(e.target.value)} /></label>
      </>}
    </>}
    <label className="auth-field">Дата<input type="date" required value={date} onChange={e => { setDate(e.target.value); setError('') }} /></label>
    <label className="auth-field">Комментарий<input value={comment} onChange={e => setComment(e.target.value)} /></label>
    {unlink && <small>Связь между покупкой и переводом будет снята. Обе записи сохранятся.</small>}
    {(transfer || topUp) && price && (transfer || extra) && <div className="wallet-preview">
      <small>{future ? 'Остатки на выбранную дату' : 'После сохранения'}</small>
      <div>{find(from)?.name} · {after(from)}</div>
      <div>{find(accountId)?.name} · {after(accountId)}</div>
      {error && <span role="alert">{error}</span>}
    </div>}
  </FinanceDialog>
}

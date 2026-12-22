import { useState } from 'react'
import { financeApi } from '../api/financeApi'
import { money } from './money'
import { number, outstanding } from './loanData'

export function LoanForm({ children, submit, save, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function send(e) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    setBusy(true)
    setError('')
    try {
      await save(Object.fromEntries(new FormData(form)))
      onDone()
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return <form onSubmit={send}>
    <fieldset disabled={busy} className="loan-fields">{children}<button className="primary">{submit}</button></fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function LoanSettings({ token, accounts, categories, today, settings, loans = [], onDone }) {
  const [starts, setStarts] = useState(settings?.starts ?? today)
  const locked = !!settings?.startLocked
  const backward = settings && starts && starts < settings.starts && !locked
  const affected = backward ? loans.reduce((count, loan) =>
    count + loan.rows.filter(row => row.date >= starts && row.date < settings.starts).length, 0) : 0
  const expenses = categories.filter(c => c.type === 'EXPENSE')
  const sources = accounts.filter(a => a.available && !a.archived)
  return <details className="wallet-block" open={!settings}>
    <summary>Настройки кредитов · общий счёт и категория</summary>
    <small>Автозапись создаёт операции только в приложении. Выберите первый день, за который ещё не внесены расходы вручную.</small>
    <LoanForm onDone={onDone} submit="Сохранить настройки" save={v => {
      const query = new URLSearchParams()
      if (settings) query.set('previousStart', settings.starts)
      if (backward && v.confirmBackward) query.set('confirmBackward', 'true')
      return financeApi.loans(token, '/settings' + (query.size ? '?' + query : ''), {
        starts: locked ? settings.starts : v.starts, enabled: !!v.enabled, runAt: v.runAt,
        categoryId: Number(v.categoryId), accountId: Number(v.accountId),
      })
    }}>
      <label>Счёт списания<select required name="accountId" defaultValue={settings?.accountId ?? sources.find(a => a.main)?.id}>
        {sources.map(a => <option key={a.id} value={a.id}>{a.name} · {money(a.balance)}</option>)}
      </select></label>
      <label>Категория расходов<select name="categoryId" required defaultValue={settings?.categoryId ?? expenses.find(c => c.name === 'Кредиты')?.id ?? ''}>
        <option value="">Выберите категорию</option>
        {expenses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Начало учёта<input type="date" name="starts" disabled={locked} value={starts}
        onChange={e => setStarts(e.target.value)} required /></label>
      {locked && <small>После платежа или сверки по кредиту изменить начало учёта нельзя.</small>}
      {backward && <div className="warning" key={starts}>
        <p>За добавленный период в графиках платежей — {affected}. Автозапись может повторно учесть расходы,
          которые вы уже внесли вручную. Проверьте операции за этот период.</p>
        <label><input type="checkbox" name="confirmBackward" required /> Подтверждаю перенос начала учёта назад</label>
      </div>}
      <label>Время списания<input required type="time" name="runAt" defaultValue={settings?.runAt?.slice(0,5) ?? '09:00'} /></label>
      <label><input type="checkbox" name="enabled" defaultChecked={settings?.enabled ?? true} /> Автозаписи и план категории</label>
    </LoanForm>
    {!expenses.length && <small>Добавьте категорию «Кредиты» на вкладке «Категории».</small>}
  </details>
}

export function ContractForm({ loan, accounts, loans, token, onDone }) {
  const card = !loan || loan.cardId
  return <LoanForm submit={loan ? 'Сохранить договор' : 'Подключить карту'} onDone={onDone}
    save={v => financeApi.loans(token, '', { id: loan?.id, revision: loan?.revision ?? 0,
      name: v.name, rate: number(v.rate), automatic: !!v.automatic, kind: card ? 'CARD' : v.kind,
      cardId: loan?.cardId ?? number(v.cardId), limit: number(v.limit) })}>
    {!loan && <label>Счёт вне доступной суммы<select name="cardId" required>
      <option value="">Выберите счёт карты</option>
      {accounts.filter(a => !a.archived && !a.available && !loans.some(l => l.cardId === a.id))
        .map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select></label>}
    <label>Название<input name="name" required maxLength={200} defaultValue={loan?.name ?? 'Альфа-Банк'} /></label>
    {card ? <label>Лимит<input required type="number" name="limit" min=".01" step=".01" defaultValue={loan?.original} /></label>
      : <><label>Тип<select name="kind" defaultValue={loan.kind}><option value="LOAN">Потребительский</option>
        <option value="MORTGAGE">Ипотека</option></select></label>
        <label>Ставка, %<input name="rate" type="number" min="0" step="any" defaultValue={loan.rate ?? ''} /></label></>}
    <label><input type="checkbox" name="automatic" defaultChecked={loan?.automatic ?? true} /> Автозапись</label>
  </LoanForm>
}

export function PaymentForm({ loan, due, kind, token, today, transfers, settings, onDone }) {
  const statement = kind === 'STATEMENT'
  const edit = kind === 'EDIT'
  const receipt = edit ? due.receipt : null
  const bill = statement && loan.rows.find(outstanding)
  const [transfer, setTransfer] = useState(null)
  const [amount, setAmount] = useState(receipt?.amount ?? bill?.amount ?? (due ? outstanding(due) : kind === 'ADJUST' ? loan.debt : ''))
  const from = settings.accountId
  const choices = transfers.filter(t => t.sourceAccountId === from && t.destinationAccountId === loan.cardId
    && !loan.rows.some(d => d.receipts.some(r => r.id === t.id)) && t.date <= today)
  const actions = { PAY: 'Внести платёж', STATEMENT: 'Сохранить выписку', ADJUST: 'Подтвердить остаток',
    TERM: 'Записать досрочный взнос', EDIT: 'Исправить запись' }
  return <LoanForm submit={actions[kind]} onDone={onDone} save={v => {
    const data = { amount: transfer?.amount ?? Number(amount), interest: number(v.interest) ?? 0,
      date: transfer?.date ?? receipt?.date ?? v.date, dueId: due?.id ?? bill?.id,
      transferId: transfer?.id, revision: loan.revision, kind: v.mode ?? kind }
    if (edit) return financeApi.loans(token, '/' + loan.id + '/receipts/' + receipt.id, data)
    return financeApi.loans(token, '/' + loan.id + '/payments', data)
  }}>
    {kind === 'PAY' && loan.cardId && <label>Перевод<select onChange={e => setTransfer(choices.find(t => t.id === Number(e.target.value)))}>
      <option value="">Создать новый</option>
      {choices.map(t => <option key={t.id} value={t.id}>{t.date} · {money(t.amount)} №{t.id}</option>)}
    </select></label>}
    {!transfer && <>
      {!edit && <label>{statement ? 'Срок льготного платежа' : 'Дата'}<input type="date" name="date" required
        min={settings.starts} max={statement ? undefined : today} defaultValue={bill?.date ?? today} /></label>}
      <label>{statement ? 'Сумма по выписке' : kind === 'ADJUST' ? 'Основной долг по банку' : 'Всего'}
        <input required type="number" min={kind === 'ADJUST' ? 0 : .01} step=".01" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      {!loan.cardId && kind !== 'ADJUST' && <label>Из них проценты<input type="number" step=".01" min="0" required name="interest"
        defaultValue={receipt?.interest ?? (due ? (due.amount - due.principal).toFixed(2) : 0)} /></label>}
      {kind === 'TERM' && <select name="mode" aria-label="Способ погашения"><option value="TERM">Сократить срок</option>
        <option value="REDUCE">Уменьшить платёж</option></select>}
    </>}
  </LoanForm>
}

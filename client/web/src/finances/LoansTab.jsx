import { useState, useEffect, Fragment } from 'react'
import { financeApi } from '../api/financeApi'
import { useAuth } from '../auth/AuthContext'
import { money } from './money'
import { types, paid, outstanding } from './loanData'
import { LoanSettings, ContractForm, PaymentForm, LoanForm } from './LoanForms'
import LoanPlan from './LoanPlan'
import LoanImport from './LoanImport'

const tabs = ['Мои кредиты', 'Календарь платежей', 'План погашения']
const nextDue = l => l.rows.find(outstanding)
const archived = l => !l.cardId && !l.debt && !nextDue(l)
const sum = (items, value) => items.reduce((s, item) => s + Math.round(value(item) * 100), 0) / 100

function ManualPayment({ loan, due, ...props }) {
  const [open, setOpen] = useState(false)
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Внести вручную</summary>
    {open && <PaymentForm {...props} loan={loan} due={due} kind="PAY" />}
  </details>
}

function Schedule({ rows, ...props }) {
  const { today, settings, accounts, token, onDone } = props
  const available = accounts.find(a => a.id === settings.accountId)?.balance ?? 0
  return <div className="loan-scroll"><table>
    <thead><tr><th>Дата и договор</th><th>Платёж</th><th>Основной долг</th><th>Проценты</th><th>Остаток</th><th>Учёт</th></tr></thead>
    <tbody>{rows.map(({ loan, due }) => {
      const open = outstanding(due)
      const principal = due.receipts.length ? sum(due.receipts, r => r.amount - r.interest) : due.principal
      const adjustment = due.kind === 'ADJUST'
      const status = adjustment ? (due.remaining === 0 ? 'Закрытие без списания' : 'Сверка') : due.historical ? 'История' : !open ? 'Внесено' :
        loan.review ? 'Проверить график' : loan.cardId && open > loan.debt ? 'Проверить выписку' :
        due.hold || !loan.automatic || !settings.enabled ? 'Вручную' :
        due.date <= today && available < open ? 'Не хватает средств' :
        due.date < today ? 'Просрочено' : 'Ожидается'
      return <Fragment key={due.id}>
        <tr><td>{due.date}<small>{loan.name} №{loan.id}</small></td>
          <td>{adjustment ? '—' : money(due.receipts.length && !loan.cardId ? paid(due) : due.amount)}
            {!loan.cardId && due.receipts.length > 0 && paid(due) !== due.amount && <small>План {money(due.amount)}</small>}{open > 0 && open !== due.amount && <small>Осталось {money(open)}</small>}</td>
          <td>{loan.cardId ? '—' : money(principal)}</td>
          <td>{loan.cardId || adjustment ? '—' : money((due.receipts.length ? paid(due) : due.amount) - principal)}</td>
          <td>{due.remaining == null ? '—' : money(due.remaining)}</td>
          <td className={open && due.date <= today ? 'warning' : ''}>{status}
            {['TERM','REDUCE'].includes(due.kind) && <small>{due.kind === 'TERM' ? 'Сокращение срока' : 'Снижение платежа'}</small>}
          </td></tr>
        {!due.historical && !adjustment && <tr><td colSpan="6">
          {due.receipts.map(receipt => <details key={receipt.id}><summary>
            {receipt.source === 'AUTO' ? 'Автозапись' : 'Ручная запись'} · {receipt.date} · {money(receipt.amount)} · исправить
          </summary>
            <PaymentForm {...props} loan={loan} due={{ ...due, receipt }} kind="EDIT" />
            <details><summary>Отменить запись</summary>
              <LoanForm onDone={onDone} submit="Удалить и остановить повтор" save={() => loan.cardId ?
                financeApi.removeTransfer(token, receipt.id) : financeApi.removeOperation(token, receipt.id)} />
            </details>
          </details>)}
          {!!open && !loan.review && <ManualPayment {...props} loan={loan} due={due} />}
        </td></tr>}
      </Fragment>
    })}</tbody>
  </table>{!rows.length && <p>Платежей за этот период нет.</p>}</div>
}

function Contracts({ loans, ...props }) {
  const [sort, setSort] = useState('date')
  const [selected, setSelected] = useState(null)
  const [archive, setArchive] = useState(false)
  const values = l => ({ date: nextDue(l)?.date ?? '9999', debt: -l.debt, rate: -(l.rate ?? -1),
    amount: -(nextDue(l)?.amount ?? 0) })[sort]
  const list = loans.filter(l => archived(l) === archive).sort((a,b) => values(a) < values(b) ? -1 : values(a) > values(b) ? 1 : 0)
  const loan = list.find(l => l.id === selected)
  return <>
    <div className="wallet-bar"><label>Сортировка <select value={sort} onChange={e => setSort(e.target.value)}>
      <option value="date">Ближайшая дата</option><option value="debt">Сначала крупные долги</option>
      <option value="rate">Высокая ставка</option><option value="amount">Размер платежа</option>
    </select></label>
      <button aria-pressed={archive} onClick={() => setArchive(!archive)}>Архив · {loans.filter(archived).length}</button></div>
    {list.length > 0 && <div className="loan-scroll"><table>
      <thead><tr><th>Договор</th><th>Остаток</th><th>Ставка</th><th>Платёж</th><th>Дата</th></tr></thead>
      <tbody>{list.map(l => {
        const d = nextDue(l)
        return <tr key={l.id}><td><button aria-pressed={selected === l.id} onClick={() => setSelected(selected === l.id ? null : l.id)}>
          {l.name} №{l.id}</button><small>{types[l.kind]}{!l.automatic && ' · вручную'}</small></td>
          <td>{money(l.debt)}{!l.cardId && <progress max={l.original} value={Math.max(0, l.original-l.debt)} />}</td>
          <td>{l.rate == null ? '—' : l.rate + '%'}</td><td>{d ? money(outstanding(d)) : '—'}</td>
          <td>{l.review ? 'Нужна сверка' : d?.date ?? (l.cardId && l.debt ? 'Внести выписку' : '—')}</td></tr>
      })}</tbody></table></div>}
    {!list.length && <p>{archive ? 'Архив пуст.' : 'Добавьте график или подключите кредитную карту.'}</p>}
    {loan && <div className="wallet-block" key={loan.id + '-' + loan.revision}>
      <strong>{loan.name} №{loan.id} · {money(loan.debt)}</strong>
      {loan.review && <p role="alert">Автозапись приостановлена. Проверьте долг и загрузите обновлённый график.</p>}
      <details><summary>Изменить договор и автозапись</summary><ContractForm {...props} loan={loan} loans={loans} /></details>
      {loan.cardId ? <>
        <span>Лимит {money(loan.original)} · доступно {money(Math.max(0, loan.original-loan.debt))}</span>
        <PaymentForm {...props} loan={loan} kind="STATEMENT" />
      </> : !archive && <>
        <details><summary>Досрочное погашение</summary>
          <LoanPlan loans={[loan]} token={props.token} single />
          <small>После взноса загрузите новый график для возобновления автозаписей.</small>
          <PaymentForm {...props} loan={loan} kind="TERM" />
        </details>
        <details><summary>Сверить основной долг с банком</summary>
          <small>Корректировка сохранится в истории без расхода. Затем обновите график.</small>
          <PaymentForm {...props} loan={loan} kind="ADJUST" />
        </details>
        <details><summary>Закрыть кредит без списания</summary>
          <p>Если вы уже учли все платежи вручную, закройте кредит здесь. Долг обнулится, договор перейдёт
            в архив, а оставшиеся платежи исчезнут из плана. Операции и баланс счёта не изменятся.</p>
          {!props.settings.startLocked && <small>После закрытия изменить дату начала учёта кредитов нельзя.</small>}
          {props.settings.starts > props.today ? <p>Закрытие доступно с начала учёта ({props.settings.starts}).</p> :
          <LoanForm onDone={props.onDone} submit="Подтвердить закрытие"
            save={v => financeApi.loans(props.token, '/' + loan.id + '/payments', {
              kind: 'ADJUST', amount: 0, interest: 0, revision: loan.revision, date: v.date,
            })}>
            <label>Дата закрытия<input type="date" name="date" required min={props.settings.starts}
              max={props.today} defaultValue={props.today} /></label>
          </LoanForm>}
        </details>
      </>}
      <Schedule {...props} rows={loan.rows.map(due => ({ loan, due }))} />
    </div>}
  </>
}

export default function LoansTab({ today, accounts, onDone, refreshToken }) {
  const { accessToken: token } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [tab, setTab] = useState(0)
  useEffect(() => {
    let ignore = false
    Promise.all([financeApi.loans(token), financeApi.listCategories(token), financeApi.transfers(token)])
      .then(([book, categories, transfers]) => {
        if (!ignore) { setData({ ...book, categories, transfers }); setError('') }
      }).catch(e => { if (!ignore) setError(e.message) })
    return () => { ignore = true }
  }, [token, refreshToken])
  if (error) return <p role="alert">{error} <button onClick={onDone}>Повторить</button></p>
  if (!data) return <p>Загрузка…</p>
  const { settings, loans } = data
  const props = { ...data, token, accounts, today, onDone }
  const rows = loans.flatMap(loan => loan.rows.filter(d => d.date.startsWith(month)).map(due => ({ due, loan })))
    .sort((a,b) => a.due.date.localeCompare(b.due.date))
  const paidInMonth = sum(loans, loan => sum(loan.rows, due => due.historical
    ? (due.date.startsWith(month) ? due.amount : 0)
    : sum(due.receipts.filter(r => r.date.startsWith(month)), r => r.amount)))
  return <div className="wallet-section loans">
    <LoanSettings {...props} key={JSON.stringify(settings)} />
    {settings && <>
      <div className="wallet-bar loan-totals">
        <div>Общий долг<strong>{money(sum(loans, l => l.debt))}</strong></div>
        <div>По графику<strong>{money(sum(rows.filter(r => ['PLAN', 'CARD'].includes(r.due.kind)), r => r.due.amount))}</strong></div>
        <div>Внесено за месяц<strong>{money(paidInMonth)}</strong></div>
        <div>Осталось за месяц<strong>{money(sum(rows, r => outstanding(r.due)))}</strong></div>
        <input aria-label="Месяц платежей" type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
      </div>
      {loans.some(l => l.review) && <small role="alert">Прогноз и план предварительные. Обновите графики после сверки.</small>}
      <div className="wallet-tools">{tabs.map((name,i) => <button key={name} aria-pressed={i===tab}
        onClick={() => setTab(i)}>{name}</button>)}</div>
      {tab === 0 && <>
        <details><summary>＋ Добавить или обновить графики</summary><LoanImport key={settings.starts} {...props} /></details>
        <details><summary>＋ Подключить кредитную карту</summary>
          <p>Создайте счёт во вкладке «Счета», исключите его из доступной суммы и задайте текущий долг со знаком минус.</p>
          <ContractForm {...props} />
        </details>
        <Contracts {...props} />
      </>}
      {tab === 1 && <Schedule {...props} rows={rows} key={refreshToken} />}
      {tab === 2 && <LoanPlan token={token} loans={loans} key={refreshToken} />}
    </>}
  </div>
}

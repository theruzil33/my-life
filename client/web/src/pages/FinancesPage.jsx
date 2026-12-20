import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import LoansTab from '../finances/LoansTab'
import LoanForecast from '../finances/LoanForecast'
import '../finances/loans.css'
import CategoriesTab from '../finances/CategoriesTab'
import OperationsTab from '../finances/OperationsTab'
import StatisticsTab from '../finances/StatisticsTab'
import AccountsTab from '../finances/AccountsTab'
import BalanceHeader from '../finances/BalanceHeader'
import AccountDialog from '../finances/AccountDialog'
import MovementDialog from '../finances/MovementDialog'
import ImportFormModal from '../finances/ImportFormModal'
import { financeApi } from '../api/financeApi'
import { useAuth } from '../auth/AuthContext'
import '../finances/accounts.css'

const tabs = ['Операции', 'Статистика', 'Счета', 'Кредиты', 'Категории']

export default function FinancesPage() {
  const { accessToken } = useAuth()
  const [tab, setTab] = useState(tabs[0])
  const [selected, setSelected] = useState(null)
  const [date, setDate] = useState('')
  const [entry, open] = useState(null)
  const [snapshot, setSnapshot] = useState(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const close = useCallback(() => open(null), [])
  const refresh = useCallback(() => setVersion(v => v + 1), [])
  const balance = snapshot?.balance
  const today = balance?.asOfDate
  const accounts = snapshot?.accounts ?? []

  useEffect(() => {
    let cancelled = false
    Promise.all([financeApi.getBalance(accessToken), financeApi.accounts(accessToken)])
      .then(([balance, list]) => {
        if (cancelled) return
        setSnapshot({ balance, accounts: [...balance.accounts, ...list.filter(a => a.archived)] })
        setError('')
      }).catch(e => {
        if (!cancelled) setError(e.message)
      })
    return () => { cancelled = true }
  }, [accessToken, version])

  useEffect(() => {
    if (!today) return
    const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: balance.timeZone })
    const timer = setInterval(() => {
      if (formatter.format(new Date()) !== today) refresh()
    }, 10000)
    function visible() {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [balance, today, refresh])

  function showAccount(id) {
    setSelected(id)
    setTab('Счета')
  }
  function done() {
    close()
    refresh()
  }
  const dialog = { entry, onDone: done, onClose: close, onConflict: refresh }
  const common = { accounts, refreshToken: version, onOpen: open }
  return <section className="tracker-page finance-page">
    <div className="tracker-header">
      <Link className="tracker-back" to="/">← На главную</Link>
      <h1 className="tracker-title">Финансы</h1>
      {error ? <div role="alert">{error} <button onClick={refresh}>Повторить</button></div>
        : balance ? <BalanceHeader balance={balance} onOpen={open} onSelect={showAccount} />
          : <p className="tracker-status">Загрузка…</p>}
    </div>
    {balance && !error && <LoanForecast key={today} today={today} version={version}
      onLoans={() => setTab('Кредиты')} />}
    <div role="tablist" aria-label="Разделы финансов" className="tracker-tabs">
      {tabs.map(name => <button key={name} role="tab" aria-selected={tab === name}
        className={'tracker-tab' + (tab === name ? ' tracker-tab-active' : '')}
        onClick={() => setTab(name)}>{name}</button>)}
    </div>
    <div role="tabpanel" aria-label={tab}>
      {tab === 'Категории' && <CategoriesTab key={version} />}
      {balance && !error && <>
        {tab === 'Операции' && <OperationsTab {...common} today={today} selected={date} onDate={setDate} />}
        {tab === 'Кредиты' && <LoansTab {...common} today={today} onDone={refresh} />}
        {tab === 'Статистика' && <StatisticsTab accounts={accounts} refreshToken={version} today={today} />}
        {tab === 'Счета' && <AccountsTab {...common} selected={selected} onSelect={showAccount} onDone={done} />}
      </>}
    </div>
    {entry && balance && (entry.type === 'import'
      ? <ImportFormModal onClose={close} onImported={refresh} accounts={balance.accounts} today={today} />
      : ['INCOME', 'EXPENSE', 'TRANSFER'].includes(entry.type)
        ? <MovementDialog {...dialog} accounts={balance.accounts} today={today} categories={entry.categories ?? []} />
        : <AccountDialog {...dialog} accounts={accounts} />)}
  </section>
}

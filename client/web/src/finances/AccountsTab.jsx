import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { financeApi } from '../api/financeApi'
import { useMovements } from './useMovements'
import MovementList from './MovementList'
import { money } from './money'

export default function AccountsTab({ accounts, selected, onSelect, onOpen, onDone, refreshToken }) {
  const { accessToken } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = accounts.filter(a => !a.archived)
  const current = accounts.find(a => a.id === selected) ?? active.find(a => a.main)
  const data = useMovements(null, current?.id, refreshToken)

  async function move(index, step) {
    const ids = active.map(a => a.id)
    ids.splice(index + step, 0, ids.splice(index, 1)[0])
    setBusy(true)
    setError('')
    try {
      await financeApi.orderAccounts(accessToken, ids)
      onDone()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="wallet-section">
    {error && <span role="alert">{error}</span>}
    {accounts.map((a, i) => <div className="wallet-block" key={a.id}>
      <div className="wallet-bar">
        <button aria-pressed={current?.id === a.id} onClick={() => onSelect(a.id)}>
          {a.icon} {a.name}{a.archived ? ' · Архив' : a.main ? ' ★' : ''} · {money(a.balance)}
        </button>
        <div className="wallet-tools">
          {a.archived ? <button onClick={() => onOpen({ type: 'restore', id: a.id })}>Восстановить</button> : <>
            <button disabled={busy || !i} aria-label={'Выше ' + a.name} onClick={() => move(i,-1)}>↑</button>
            <button disabled={busy || i === active.length - 1} aria-label={'Ниже ' + a.name} onClick={() => move(i,1)}>↓</button>
            <button onClick={() => onOpen({ type: 'settings', id: a.id })}>Настройки</button>
            <button onClick={() => onOpen({ type: 'reconciliations', id: a.id })}>Сверить</button>
            <button disabled={active.length === 1} onClick={() => onOpen({ type: 'archive', id: a.id })}>В архив</button>
          </>}
          {!a.main && a.balance === 0 && current?.id === a.id && data?.entries?.length === 0 &&
            <button onClick={() => onOpen({ type: 'remove', id: a.id })}>Удалить</button>}
        </div>
      </div>
    </div>)}
    <h3>История · {current?.name}</h3>
    {!data ? <p>Загрузка истории…</p> : data.error ? <p role="alert">{data.error}</p> :
      data.entries.length ? <MovementList {...data} accounts={accounts} historyId={current.id} onOpen={onOpen} />
        : <p>Движений пока нет.</p>}
  </section>
}

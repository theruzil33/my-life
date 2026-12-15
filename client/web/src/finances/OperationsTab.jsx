import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { addDays } from './dates'
import { buildBlocks } from './blocks'
import { money, sum } from './money'
import MovementList from './MovementList'
import { useMovements } from './useMovements'

export default function OperationsTab({ accounts, today, onOpen, refreshToken, selected, onDate }) {
  const { email } = useAuth()
  const key = 'finance.view.' + email
  const [feed, setFeed] = useState(() => {
    try { return localStorage.getItem(key) === 'feed' } catch { return false }
  })
  const date = selected || today
  const data = useMovements(date, null, refreshToken)
  const { categories = [], entries = [] } = data ?? {}
  function choose(value) {
    setFeed(value)
    try {
      localStorage.setItem(key, value ? 'feed' : 'categories')
    } catch {
      // Можно продолжить работу, если браузер отключил хранилище.
    }
  }
  function add(type, categoryId) {
    onOpen({ type, categoryId, categories, date })
  }
  function rows(list) {
    return <MovementList entries={list} allEntries={entries} accounts={accounts} categories={categories} onOpen={onOpen} />
  }
  const separate = entries.filter(row => !row.categoryId)

  return <section className="wallet-section">
    <div className="wallet-bar">
      <div className="wallet-tools">
        <button aria-label="Предыдущий день" onClick={() => onDate(addDays(date, -1))}>‹</button>
        <input aria-label="Дата" type="date" value={date} onChange={e => onDate(e.target.value)} />
        <button aria-label="Следующий день" onClick={() => onDate(addDays(date, 1))}>›</button>
        <button onClick={() => onDate('')}>Сегодня</button>
      </div>
      <div className="wallet-tools">
        <button aria-pressed={!feed} onClick={() => choose(false)}>По категориям</button>
        <button aria-pressed={feed} onClick={() => choose(true)}>По операциям</button>
      </div>
    </div>
    {!data ? <p>Загрузка операций…</p> : data.error ? <p role="alert">{data.error}</p> : <>
      <div className="wallet-tools">
        <span className="wallet-out">Расходы {money(sum(entries.filter(e => e.type === 'EXPENSE')))}</span>
        <span className="wallet-in">Доходы {money(sum(entries.filter(e => e.type === 'INCOME')))}</span>
      </div>
      {!categories.length && <p>Добавьте категории для записи доходов и расходов.</p>}
      {feed ? <>
        <div className="wallet-tools">
          <button disabled={!categories.some(c => c.type === 'EXPENSE')} onClick={() => add('EXPENSE')}>− Расход</button>
          <button disabled={!categories.some(c => c.type === 'INCOME')} onClick={() => add('INCOME')}>＋ Доход</button>
          <button disabled={accounts.filter(a => !a.archived).length < 2} onClick={() => add('TRANSFER')}>⇄ Перевод за день</button>
        </div>
        {entries.length ? rows(entries) : <p>За этот день записей нет.</p>}
      </> : <>
        {buildBlocks(categories).map(block => <div key={block.key} className="wallet-block">
          {block.group && <h3>{block.group}</h3>}
          {block.categories.map(c => {
            const purchases = entries.filter(e => e.categoryId === c.id)
            return <div key={c.id}>
              <div className="movement">
                <strong className={'movement-name ' + (c.type === 'EXPENSE' ? 'wallet-out' : 'wallet-in')}>{c.name}</strong>
                <span>{purchases.length ? money(sum(purchases)) : '—'}</span>
                <button aria-label={'Добавить ' + c.name} onClick={() => add(c.type, c.id)}>＋</button>
              </div>
              {rows(purchases)}
            </div>
          })}
        </div>)}
        {separate.length > 0 && <div className="wallet-block"><h3>Переводы и сверки</h3>{rows(separate)}</div>}
      </>}
    </>}
  </section>
}

import { money } from './money'

export default function MovementList({ entries, allEntries = entries, accounts, categories, onOpen, historyId }) {
  const account = id => accounts.find(a => a.id === id)
  return entries.map(item => {
    const transfer = item.type === 'TRANSFER'
    const source = account(item.sourceAccountId)
    const destination = account(item.destinationAccountId)
    const current = account(item.accountId)
    const adjustment = item.type === 'ADJUSTMENT'
    const title = transfer ? source?.name + ' → ' + destination?.name
      : adjustment ? 'Корректировка' : categories.find(c => c.id === item.categoryId)?.name
    const editable = !adjustment && (transfer ? source && destination && !source.archived && !destination.archived
      : current && !current.archived)
    const negative = item.type === 'EXPENSE' || (transfer && item.sourceAccountId === historyId)
    const neutral = transfer && !historyId
    const linked = allEntries.find(e => e.type === 'TRANSFER' && e.id === item.transferId)
    const open = remove => onOpen({
      ...item, linked: linked && { ...linked, sourceName: account(linked.sourceAccountId)?.name }, categories, remove,
    })
    return <div key={item.type + item.id} className="movement">
      <div className="movement-name">
        <strong>{transfer ? '⇄ ' : ''}{title}</strong>
        <small>{[historyId && item.date.split('-').reverse().join('.'),
          current && current.icon + ' ' + current.name, item.comment, item.transferId && 'С пополнением']
          .filter(Boolean).join(' · ')}</small>
      </div>
      <span className={neutral || adjustment ? '' : negative ? 'wallet-out' : 'wallet-in'}>
        {neutral || adjustment ? '' : negative ? '−' : '+'}{money(item.amount)}
      </span>
      {editable && <div className="wallet-tools">
        <button aria-label={'Изменить ' + title} onClick={() => open(false)}>✎</button>
        <button aria-label={'Удалить ' + title} onClick={() => open(true)}>×</button>
      </div>}
    </div>
  })
}

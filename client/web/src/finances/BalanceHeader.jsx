import { money } from './money'

export default function BalanceHeader({ balance, onOpen, onSelect }) {
  return <div className="wallet">
    <div className="wallet-bar">
      <div>Доступно для расходов<strong>{money(balance.availableBalance)}</strong></div>
      <div>Всего средств<strong>{money(balance.totalBalance)}</strong></div>
      <div className="wallet-tools">
        <button className="auth-submit" disabled={balance.accounts.length < 2}
          onClick={() => onOpen({ type: 'TRANSFER', date: balance.asOfDate })}>⇄ Перевод</button>
        <button className="balance-edit" onClick={() => onOpen({ type: 'import' })}>Импорт</button>
      </div>
    </div>
    <div className="wallet-cards">
      {balance.accounts.map(a => <button key={a.id} style={{ '--card': a.color }} onClick={() => onSelect(a.id)}>
        <span>{a.icon} {a.name} {a.main && <span title="Основной">★</span>}</span>
        <strong>{money(a.balance)}</strong>
        {!a.available && <small>Вне доступной суммы</small>}
      </button>)}
      <button onClick={() => onOpen({ type: 'settings' })}>＋ Добавить счёт</button>
    </div>
  </div>
}

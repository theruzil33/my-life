import { useState } from 'react'
import { financeApi } from '../api/financeApi'
import { useAuth } from '../auth/AuthContext'
import FinanceDialog, { AccountSelect } from './FinanceDialog'
import { money, parseAmount } from './money'

const actions = {
  settings: ['Настройки счёта', 'Сохранить'],
  archive: ['Архивирование', 'Архивировать'],
  restore: ['Восстановление', 'Восстановить'],
  remove: ['Удаление счёта', 'Удалить'],
  reconciliations: ['Сверка баланса', 'Подтвердить'],
}

export default function AccountDialog({ entry, accounts, ...props }) {
  const { accessToken } = useAuth()
  const { type, id } = entry
  const account = accounts.find(a => a.id === id)
  const others = accounts.filter(a => a.id !== id && !a.archived)
  const [name, setName] = useState(account?.name ?? '')
  const [color, setColor] = useState(account?.color ?? '#4786e5')
  const [icon, setIcon] = useState(account?.icon ?? '💳')
  const [main, setMain] = useState(account?.main ?? false)
  const [available, setAvailable] = useState(account?.available ?? true)
  const [amount, setAmount] = useState(type === 'settings' ? String(account?.startingBalance ?? 0) : '')
  const [comment, setComment] = useState('')
  const [other, setOther] = useState(others.find(a => a.main)?.id ?? others[0]?.id)
  const [replacement, setReplacement] = useState(others[0]?.id)
  const balance = account?.balance
  const parsed = parseAmount(amount, true)
  const [title, submit] = id ? actions[type] : ['Новый счёт', 'Создать']

  function save() {
    if (id && !account) throw new Error('Счёт больше недоступен')
    if (type === 'settings' || type === 'reconciliations') {
      if (parsed === null) throw new Error('Укажите сумму с точностью до копеек')
      if (type === 'settings') {
        if (!name.trim()) throw new Error('Укажите название')
        return financeApi.saveAccount(accessToken, {
          name, icon, color, main, available, startingBalance: parsed,
        }, id)
      }
      return financeApi.accountAction(accessToken, id, type, {
        expectedBalance: balance, actualBalance: parsed, comment,
      })
    }
    if (type === 'remove') return financeApi.removeAccount(accessToken, id)
    return financeApi.accountAction(accessToken, id, type, type === 'archive'
      ? { expectedBalance: balance, otherAccountId: other, newMainId: replacement } : {})
  }

  return <FinanceDialog {...props} title={title} submit={submit} onSave={save}>
    {type === 'settings' ? <>
      <label className="auth-field">Название<input value={name} maxLength={200} required onChange={e => setName(e.target.value)} /></label>
      <label className="auth-field">Начальный баланс<input value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></label>
      <div className="wallet-tools">
        <label className="auth-field">Иконка<select value={icon} onChange={e => setIcon(e.target.value)}>
          {['💳','💵','🏦','🐷','📈','👛','🪙'].map(i => <option key={i}>{i}</option>)}
        </select></label>
        <label className="auth-field">Цвет<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
      </div>
      <label><input type="checkbox" checked={main} disabled={account?.main} onChange={e => setMain(e.target.checked)} /> Основной счёт</label>
      <label><input type="checkbox" checked={available} onChange={e => setAvailable(e.target.checked)} /> Учитывать в доступном балансе</label>
    </> : <strong>{account?.name} · {money(balance)}</strong>}
    {type === 'reconciliations' && <>
      <label className="auth-field">Фактический баланс<input value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></label>
      {parsed !== null && <div>Корректировка {money(parsed - balance)}</div>}
      <label className="auth-field">Комментарий<input value={comment} onChange={e => setComment(e.target.value)} /></label>
    </>}
    {type === 'archive' && <>
      {balance !== 0 && <AccountSelect accounts={others} value={other} onChange={setOther}
        label={balance > 0 ? 'Перевести ' + money(balance) + ' на' : 'Погасить ' + money(-balance) + ' со счёта'} />}
      {account?.main && <AccountSelect label="Новый основной счёт" accounts={others} value={replacement} onChange={setReplacement} />}
      <small>История сохранится. Для изменения записей потребуется восстановить счёт.</small>
    </>}
    {type === 'remove' && <span>Удаление нельзя отменить. Счёт с историей можно отправить в архив.</span>}
  </FinanceDialog>
}

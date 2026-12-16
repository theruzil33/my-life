import { useEffect, useRef, useState } from 'react'
import { money } from './money'

export function AccountSelect({ label, accounts, value, onChange }) {
  return <label className="auth-field">{label}
    <select required value={value ?? ''} onChange={event => onChange(Number(event.target.value))}>
      <option disabled value="">Выберите счёт</option>
      {accounts.map(a => <option value={a.id} key={a.id}>{a.icon} {a.name} · {money(a.balance)}</option>)}
    </select>
  </label>
}

export default function FinanceDialog({ title, children, submit, onClose, onSave, onDone, onConflict }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const form = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    const node = form.current
    node.querySelector('input:not([type=hidden]),select,button')?.focus()
    function key(event) {
      if (event.key === 'Escape' && !busy) onClose()
      if (event.key === 'Tab') {
        const elements = node.querySelectorAll('input:enabled,select:enabled,button:enabled')
        const first = elements[0]
        const last = elements[elements.length - 1]
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first)?.focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      previous?.focus()
    }
  }, [busy, onClose])
  async function save(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onSave()
      onDone()
    } catch (e) {
      setError(e.message)
      if (e.status === 409) onConflict?.()
    } finally {
      setBusy(false)
    }
  }
  return <div className="modal-overlay" onMouseDown={e => { if (!busy && e.target === e.currentTarget) onClose() }}>
    <div role="dialog" aria-modal="true" aria-label={title} className="modal">
      <h2 className="modal-title">{title}</h2>
      <form ref={form} onSubmit={save} className="auth-form">
        <fieldset className="wallet-form" disabled={busy}>{children}</fieldset>
        {error && <p role="alert" className="auth-form-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="modal-cancel" onClick={onClose} disabled={busy}>Отмена</button>
          <button className="auth-submit" disabled={busy}>{busy ? 'Сохранение…' : submit}</button>
        </div>
      </form>
    </div>
  </div>
}

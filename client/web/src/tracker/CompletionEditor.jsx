import { useState } from 'react'
import { trackerApi } from '../api/trackerApi'
import { useAuth } from '../auth/AuthContext'
import { TIME_OF_DAY_LABELS } from './habitOptions'

export default function CompletionEditor({ activity, date, onSaved, disabled, slot }) {
  const { accessToken } = useAuth()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [selected, setSelected] = useState(null)
  const slots = activity.timeOfDay ?? []
  const current = slot ?? selected ?? slots[0] ?? null
  const fact = activity.details?.find((item) => (item.timeOfDay ?? null) === current)
  const title = slot ? activity.name + ' · ' + TIME_OF_DAY_LABELS[slot] : activity.name

  async function save(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSaving(true)
    try {
      const updated = await trackerApi.describe(accessToken, activity.id, date, current, {
        quantity: Number(form.get('quantity')),
        note: form.get('note').trim(),
      })
      onSaved(updated)
      setOpen(false)
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        className="habit-action"
        disabled={disabled}
        aria-label={'Подробности ' + title}
        onClick={() => {
          setOpen(true)
          setError('')
        }}
      >
        {fact?.quantity > 1 ? '×' + fact.quantity : fact?.note ? 'Заметка' : 'Детали'}
      </button>
      {open && (
        <div className="modal-overlay">
          <div role="dialog" aria-modal="true" aria-label={title} className="modal">
            <h2 className="modal-title">{title}</h2>
            <form className="auth-form" onSubmit={save}>
              <small>{date} · Сохранение отметит выполнение</small>
              {!slot && slots.length > 0 && (
                <label className="auth-field">
                  Часть дня
                  <select value={current} onChange={(e) => setSelected(e.target.value)}>
                    {slots.map((part) => (
                      <option key={part} value={part}>
                        {TIME_OF_DAY_LABELS[part]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="auth-form" key={current}>
                <label className="auth-field">
                  Количество
                  <input
                    name="quantity"
                    type="number"
                    min="1"
                    max="9999"
                    required
                    defaultValue={fact?.quantity ?? 1}
                  />
                </label>
                <label className="auth-field">
                  Комментарий
                  <textarea name="note" rows="3" maxLength="500" defaultValue={fact?.note ?? ''} />
                </label>
              </div>
              {error && (
                <p role="alert" className="tracker-error">
                  {error}
                </p>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="modal-cancel"
                  disabled={saving}
                  onClick={() => setOpen(false)}
                >
                  Отмена
                </button>
                <button className="auth-submit" disabled={saving}>
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

import { useState } from 'react'
import { mediaApi } from '../api/mediaApi'
import { MEDIA_TABS, mediaTabFor, statusLabel } from './mediaOptions'

export default function CollectionPicker({ token, collection, collections, items, onClose, onAdded }) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const [selected, setSelected] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const names = new Map(collections.map((entry) => [entry.id, entry.name]))
  const candidates = items.filter((item) => item.collectionId !== collection.id)
  const search = query.trim().toLowerCase()
  const visible = candidates.filter((item) =>
    (!type || item.type === type) && item.title.toLowerCase().includes(search),
  )
  const chosen = candidates.filter((item) => selected.has(item.id))
  const transfers = chosen.filter((item) => item.collectionId != null)
  const allVisible = visible.length > 0 && visible.every((item) => selected.has(item.id))

  function toggle(entries, checked) {
    const next = new Set(selected)
    for (const item of entries) {
      if (checked) next.add(item.id)
      else next.delete(item.id)
    }
    setSelected(next)
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || !chosen.length) return
    setBusy(true)
    setError('')
    try {
      await mediaApi.addCollectionItems(token, collection.id, chosen.map((item) => ({
        id: item.id, sourceCollectionId: item.collectionId ?? null,
      })))
      onAdded(chosen)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay" onKeyDown={(event) => {
      if (!busy && event.key === 'Escape') onClose()
    }}>
      <form className="modal collection-picker" role="dialog" aria-modal="true"
        aria-labelledby="picker-title" onSubmit={submit}>
        <h2 className="modal-title" id="picker-title">Добавить в «{collection.name}»</h2>
        <div className="picker-filters">
          <input autoFocus type="search" aria-label="Поиск записей" placeholder="Поиск по названию"
            value={query} onChange={(event) => setQuery(event.target.value)} />
          <select aria-label="Вид записи" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">Все виды</option>
            {MEDIA_TABS.map((tab) => <option key={tab.type} value={tab.type}>{tab.label}</option>)}
          </select>
        </div>
        <div className="collection-tools">
          <label>
            <input type="checkbox" checked={allVisible} disabled={busy || !visible.length}
              onChange={() => toggle(visible, !allVisible)} />
            Выбрать все найденные ({visible.length})
          </label>
          <button type="button" className="habit-action" disabled={busy || !selected.size}
            onClick={() => toggle(chosen, false)}>Сбросить выбор</button>
        </div>
        <div className="picker-results">
          {!visible.length && <p>{candidates.length ? 'Ничего не найдено' : 'Нет записей для добавления.'}</p>}
          {visible.map((item) => (
            <label key={item.id}>
              <input type="checkbox" checked={selected.has(item.id)} disabled={busy}
                onChange={(event) => toggle([item], event.target.checked)} />
              {item.cover && <img alt="" loading="lazy" src={item.cover} />}
              <span>
                <strong>{item.title}</strong>
                <small>{mediaTabFor(item.type).label} · {statusLabel(item.status)}</small>
                {item.collectionId != null && <small>Перенос из «{names.get(item.collectionId)}»</small>}
              </span>
            </label>
          ))}
        </div>
        {transfers.length > 0 && (
          <small role="status">
            Из других коллекций будет перенесено записей — {transfers.length}. Их прежние номера сбросятся.
          </small>
        )}
        {error && <p role="alert" className="auth-form-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="modal-cancel" disabled={busy} onClick={onClose}>Отмена</button>
          <button type="submit" className="auth-submit" disabled={busy || !selected.size}>
            {busy ? 'Сохранение…' : `Добавить (${selected.size})`}
          </button>
        </div>
      </form>
    </div>
  )
}

import { useState } from 'react'
import { statusLabel } from './mediaOptions'

export default function CollectionEntries({ entries, onReorder, onDetach }) {
  const [dragged, setDragged] = useState(null)
  const [target, setTarget] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const movable = entries.length > 1 && !saving

  function endDrag() {
    setDragged(null)
    setTarget(null)
  }

  async function move(from, to) {
    endDrag()
    if (!movable || from == null || from === to) return
    const ordered = [...entries]
    const [item] = ordered.splice(from, 1)
    ordered.splice(to, 0, item)
    setSaving(true)
    setError('')
    try {
      await onReorder(ordered)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {entries.length > 1 && (
        <p className="order-hint" role="status">
          {saving ? 'Сохраняем порядок…' : 'Перетащите карточку на нужное место или используйте стрелки.'}
        </p>
      )}
      {error && <p className="tracker-error" role="alert">{error}</p>}
      <ul className="collection-entries" aria-busy={saving}>
        {entries.map((item, index) => (
          <li
            key={item.id}
            draggable={movable}
            className={dragged === index ? 'is-dragging' : target === index ? 'drop-target' : ''}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', String(item.id))
              setDragged(index)
            }}
            onDragEnd={endDrag}
            onDragOver={(event) => {
              if (dragged == null) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              setTarget(index)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setTarget(null)
            }}
            onDrop={(event) => {
              if (dragged == null) return
              event.preventDefault()
              move(dragged, index)
            }}
          >
            {item.cover && <img alt="" draggable={false} loading="lazy" src={item.cover} />}
            <div className="entry-info">
              <strong>{item.collectionPosition && `№ ${item.collectionPosition} · `}{item.title}</strong>
              <div>{statusLabel(item.status)}{item.rating != null && ` · ★ ${item.rating}`}</div>
              <button type="button" className="collection-detach" disabled={saving}
                aria-label={`Убрать из коллекции «${item.title}»`} onClick={() => onDetach(item)}>
                Убрать из коллекции
              </button>
            </div>
            {entries.length > 1 && (
              <div className="order-actions">
                <button type="button" disabled={!movable || index === 0}
                  aria-label={`Переместить раньше: ${item.title}`}
                  onClick={() => move(index, index - 1)}>↑</button>
                <button type="button" disabled={!movable || index === entries.length - 1}
                  aria-label={`Переместить позже: ${item.title}`}
                  onClick={() => move(index, index + 1)}>↓</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

import { useEffect, useState } from 'react'
import CollectionPicker from './CollectionPicker'
import { mediaApi } from '../api/mediaApi'
import { MEDIA_TABS, statusLabel } from './mediaOptions'
import { byPosition, collectionStats } from './collections'

function CollectionDetails({ collection, items, onAdd, onEdit, onDelete }) {
  const { completed, percent, average, status } = collectionStats(items)
  return (
    <details className="collection-panel">
      <summary>
        <strong>{collection.name}</strong>
        <span>{status} · {completed} из {items.length} · {percent}%</span>
        {average != null && <span>★ {average} / 10</span>}
        <progress value={completed} max={items.length || 1} aria-label="Прогресс коллекции" />
      </summary>
      <div className="collection-tools">
        <button className="auth-submit" onClick={onAdd}>Добавить записи</button>
        <button className="habit-action" onClick={onEdit}>Переименовать</button>
        <button className="habit-action" onClick={onDelete}>Удалить коллекцию</button>
      </div>
      {!items.length && <p>Добавьте записи из медиатеки или выберите коллекцию при создании записи.</p>}
      {MEDIA_TABS.map(({ type, label }) => {
        const entries = items.filter((item) => item.type === type).sort(byPosition)
        if (!entries.length) return null
        return (
          <section key={type}>
            <h3>{label} · {collectionStats(entries).completed} из {entries.length}</h3>
            <ul className="collection-entries">
              {entries.map((item) => (
                <li key={item.id}>
                  {item.cover && <img alt="" loading="lazy" src={item.cover} />}
                  <div>
                    <strong>{item.collectionPosition && `№ ${item.collectionPosition} · `}{item.title}</strong>
                    <div>{statusLabel(item.status)}{item.rating != null && ` · ★ ${item.rating}`}</div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </details>
  )
}

export default function CollectionsTab({ token, collections, onSave, onRemove, onMembershipChange }) {
  const [items, setItems] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [picker, setPicker] = useState(null)
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    mediaApi.list(token).then((data) => {
      if (!cancelled) setItems(data)
    }).catch((err) => {
      if (!cancelled) setLoadError(err.message)
    })
    return () => { cancelled = true }
  }, [token])

  function open(collection, deleting = false) {
    setError('')
    setDraft({ ...collection, deleting })
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      if (draft.deleting) {
        await mediaApi.deleteCollection(token, draft.id)
        setItems((current) => current.map((item) => item.collectionId === draft.id
          ? { ...item, collectionId: null, collectionPosition: null } : item))
        onRemove(draft.id)
      } else {
        const name = draft.name.trim()
        const saved = draft.id
          ? await mediaApi.renameCollection(token, draft.id, name)
          : await mediaApi.createCollection(token, name)
        onSave(saved)
      }
      setDraft(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="media-tab">
      <button className="auth-submit" onClick={() => open({ name: '' })}>Создать коллекцию</button>
      {loadError ? <p role="alert">{loadError}</p> : !items ? <p>Загрузка…</p> : (
        <>
          {!collections.length && <p>Создайте коллекцию, чтобы объединить фильмы, сериалы, книги и игры.</p>}
          {collections.map((collection) => (
            <CollectionDetails
              key={collection.id}
              collection={collection}
              items={items.filter((item) => item.collectionId === collection.id)}
              onAdd={() => setPicker(collection)}
              onEdit={() => open(collection)}
              onDelete={() => open(collection, true)}
            />
          ))}
        </>
      )}
      {picker && (
        <CollectionPicker token={token} collection={picker} collections={collections} items={items}
          onClose={() => setPicker(null)}
          onAdded={(chosen) => {
            const ids = new Set(chosen.map((item) => item.id))
            setItems((current) => current.map((item) => ids.has(item.id)
              ? { ...item, collectionId: picker.id, collectionPosition: null } : item))
            onMembershipChange(chosen)
            setPicker(null)
          }}
        />
      )}
      {draft && (
        <div className="modal-overlay" onKeyDown={(event) => {
          if (!busy && event.key === 'Escape') setDraft(null)
        }}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="collection-title">
            <h2 className="modal-title" id="collection-title">
              {draft.deleting ? `Удалить «${draft.name}»?` : draft.id ? 'Переименовать коллекцию' : 'Новая коллекция'}
            </h2>
            <form className="auth-form" onSubmit={submit}>
              {draft.deleting ? <p>Все записи, оценки и прогресс останутся в медиатеке.</p> : (
                <div className="auth-field">
                  <label htmlFor="collection-name">Название коллекции</label>
                  <input autoFocus id="collection-name" required maxLength={120} value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                </div>
              )}
              {error && <p role="alert" className="auth-form-error">{error}</p>}
              <div className="modal-actions">
                <button type="button" className="modal-cancel" autoFocus={draft.deleting}
                  disabled={busy} onClick={() => setDraft(null)}>Отмена</button>
                <button type="submit" className="auth-submit" disabled={busy || !draft.name.trim()}>
                  {draft.deleting ? 'Удалить' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

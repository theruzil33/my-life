import { useEffect, useState } from 'react'
import CollectionPicker from './CollectionPicker'
import { mediaApi } from '../api/mediaApi'
import CollectionEntries from './CollectionEntries'
import { MEDIA_TABS } from './mediaOptions'
import { byPosition, collectionStats } from './collections'

function CollectionDetails({ collection, items, onAdd, onEdit, onDelete, onDetach, onReorder }) {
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
            <CollectionEntries entries={entries} onDetach={onDetach} onReorder={(ordered) => onReorder(type, ordered)} />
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

  async function reorder(id, type, ordered) {
    await mediaApi.reorderCollection(token, id, type, ordered.map((item) => item.id))
    const positions = new Map(ordered.map((item, index) => [item.id, index + 1]))
    setItems((current) => current.map((item) => item.collectionId === id && positions.has(item.id)
      ? { ...item, collectionPosition: positions.get(item.id) } : item))
    onMembershipChange(ordered)
  }

  function open(collection, action = 'edit', item = null) {
    setError('')
    setDraft({ ...collection, action, item })
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      if (draft.action === 'detach') {
        await mediaApi.removeCollectionItem(token, draft.id, draft.item.id)
        setItems((current) => current.map((item) => item.id === draft.item.id
          ? { ...item, collectionId: null, collectionPosition: null } : item))
        onMembershipChange([draft.item])
      } else if (draft.action === 'delete') {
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
              onReorder={(type, ordered) => reorder(collection.id, type, ordered)}
              onAdd={() => setPicker(collection)}
              onEdit={() => open(collection)}
              onDelete={() => open(collection, 'delete')}
              onDetach={(item) => open(collection, 'detach', item)}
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
              {draft.action === 'detach' ? `Убрать «${draft.item.title}» из коллекции «${draft.name}»?`
                : draft.action === 'delete' ? `Удалить «${draft.name}»?` : draft.id ? 'Переименовать коллекцию' : 'Новая коллекция'}
            </h2>
            <form className="auth-form" onSubmit={submit}>
              {draft.action === 'detach' ? (
                <p>Запись останется в медиатеке с прежней оценкой, статусом и прогрессом.</p>
              ) : draft.action === 'delete' ? <p>Все записи, оценки и прогресс останутся в медиатеке.</p> : (
                <div className="auth-field">
                  <label htmlFor="collection-name">Название коллекции</label>
                  <input autoFocus id="collection-name" required maxLength={120} value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                </div>
              )}
              {error && <p role="alert" className="auth-form-error">{error}</p>}
              <div className="modal-actions">
                <button type="button" className="modal-cancel" autoFocus={draft.action !== 'edit'}
                  disabled={busy} onClick={() => setDraft(null)}>Отмена</button>
                <button type="submit" className="auth-submit" disabled={busy || !draft.name.trim()}>
                  {draft.action === 'detach' ? 'Убрать' : draft.action === 'delete' ? 'Удалить' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

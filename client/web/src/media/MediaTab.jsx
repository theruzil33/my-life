import { useEffect, useState, useSyncExternalStore } from 'react'
import { byPosition, collectionStats } from './collections'
import SeriesProgress from './SeriesProgress'
import RatingSelect from './RatingSelect'
import { mediaApi } from '../api/mediaApi'
import { useAuth } from '../auth/AuthContext'
import MediaFormModal from './MediaFormModal'
import { MEDIA_STATUS_OPTIONS } from './mediaOptions'

const compactQuery = '(max-width: 760px)'

function subscribeToWidth(notify) {
  const media = window.matchMedia?.(compactQuery)
  media?.addEventListener('change', notify)
  return () => media?.removeEventListener('change', notify)
}

function isCompact() {
  return window.matchMedia?.(compactQuery).matches ?? false
}

const placeholderIcons = {
  FILM: 'M3 4h18v16H3z M7 4v16 M17 4v16 M3 9h4 M3 15h4 M17 9h4 M17 15h4',
  SERIES: 'M3 6h18v13H3z M8 2l4 4 4-4 M9 22h6 M10 10l4 2.5-4 2.5z',
  BOOK: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  GAME: 'M8 6h8q4 0 5 6l1 5q0 5-6-1H8q-6 6-6 1l1-5q1-6 5-6z M6 11h4 M8 9v4 M15 12h.2 M18 10h.2',
}

function CollectionGroup({ name, items, children }) {
  const [open, setOpen] = useState(true)
  const { completed, percent } = collectionStats(items)
  return (
    <section className="collection-panel">
      <button className="collection-heading" aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong>{open ? '▾' : '▸'} {name}</strong>
        <span>Завершено {completed} из {items.length} · {percent}%</span>
      </button>
      {open && children}
    </section>
  )
}

export default function MediaTab({
  type, onMove, addLabel, emptyMessage, modalTitle, editTitle, collections = [], onCollectionCreated, membershipVersion,
}) {
  const { accessToken } = useAuth()
  const compact = useSyncExternalStore(subscribeToWidth, isCompact)
  const [items, setItems] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [pendingIds, setPendingIds] = useState([])
  const [reloadCounter, setReloadCounter] = useState(0)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [ratingOrder, setRatingOrder] = useState('')

  const [grouped, setGrouped] = useState(false)
  const [filter, setFilter] = useState('')
  const names = new Map(collections.map((c) => [String(c.id), c.name]))
  const selected = filter === 'none' || names.has(filter) ? filter : ''
  function groupOf(item) {
    const id = String(item.collectionId)
    return names.has(id) ? id : 'none'
  }

  const search = query.trim().toLowerCase()
  const visibleItems = (items ?? []).filter((item) =>
    (!selected || groupOf(item) === selected) &&
    (!statusFilter || item.status === statusFilter) && item.title.toLowerCase().includes(search),
  )
  if (ratingOrder) {
    visibleItems.sort((a, b) => {
      if (a.rating == null || b.rating == null) {
        return Number(a.rating == null) - Number(b.rating == null)
      }
      return ratingOrder === 'desc' ? b.rating - a.rating : a.rating - b.rating
    })
  }

  function resetFilters() {
    setFilter('')
    setQuery('')
    setStatusFilter('')
  }

  const groups = []
  if (grouped) {
    for (const [id, name] of [...names, ['none', 'Без коллекции']]) {
      const entries = visibleItems.filter((item) => groupOf(item) === id)
      if (!entries.length) continue
      if (!ratingOrder && id !== 'none') entries.sort(byPosition)
      groups.push({ id, name, entries, all: items.filter((item) => groupOf(item) === id) })
    }
  } else {
    if (!ratingOrder && names.has(selected)) visibleItems.sort(byPosition)
    groups.push({ id: 'all', entries: visibleItems })
  }

  function registerCollection(values, saved) {
    if (values.collection?.name) {
      onCollectionCreated({ id: saved.collectionId, name: values.collection.name })
    }
  }

  const idPrefix = `media-${type.toLowerCase()}`

  useEffect(() => {
    let cancelled = false
    mediaApi
      .list(accessToken, type)
      .then((data) => {
        if (!cancelled) {
          setLoadError(null)
          setItems(data)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error.message)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, type, reloadCounter, membershipVersion])

  function reload() {
    setActionError(null)
    setLoadError(null)
    setIsLoading(true)
    setReloadCounter((counter) => counter + 1)
  }

  async function handleCreate(values) {
    const created = await mediaApi.create(accessToken, { ...values, type })
    registerCollection(values, created)
    setItems((list) => [...(list ?? []), created])
    setIsCreateOpen(false)
  }

  async function handleEdit(values) {
    const target = editTarget
    const updated = await mediaApi.update(accessToken, target.id, values)
    registerCollection(values, updated)
    if (updated.type !== type) {
      setItems((list) => list.filter((item) => item.id !== target.id))
      onMove(updated.type)
    } else {
      setItems((list) => list.map((item) => (item.id === target.id ? updated : item)))
    }
    setEditTarget(null)
  }

  async function updateCard(item, changes) {
    setActionError(null)
    setPendingIds((ids) => [...ids, item.id])
    function replaceItem(next) {
      setItems((list) => list.map((entry) => (entry.id === item.id ? next : entry)))
    }
    replaceItem({ ...item, ...changes })
    try {
      const updated = await mediaApi.update(accessToken, item.id, {
        title: item.title,
        description: item.description ?? '',
        status: item.status,
        ...changes,
      })
      replaceItem(updated)
    } catch (error) {
      setActionError(error.message)
      replaceItem(item)
    } finally {
      setPendingIds((ids) => ids.filter((id) => id !== item.id))
    }
  }

  async function handleDeleteConfirm() {
    const target = deleteTarget
    setActionError(null)
    setIsDeleting(true)
    try {
      await mediaApi.remove(accessToken, target.id)
      setItems((list) => (list ?? []).filter((item) => item.id !== target.id))
      setDeleteTarget(null)
    } catch (error) {
      setActionError(error.message)
      setDeleteTarget(null)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="media-tab">
      <div className="media-toolbar">
        <input
          type="search"
          aria-label="Поиск по названию"
          placeholder="Поиск по названию"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Фильтр по статусу"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">Все статусы</option>
          {MEDIA_STATUS_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select
          aria-label="Сортировка по оценке"
          value={ratingOrder}
          onChange={(event) => setRatingOrder(event.target.value)}
        >
          <option value="">{grouped || names.has(selected) ? 'По номеру в коллекции' : 'По порядку добавления'}</option>
          <option value="desc">Сначала высокие оценки</option>
          <option value="asc">Сначала низкие оценки</option>
        </select>
        <button type="button" className="auth-submit" onClick={() => setIsCreateOpen(true)}>
          {addLabel}
        </button>
      </div>

      <div className="collection-tools">
        <select aria-label="Фильтр по коллекции" value={selected} onChange={(event) => setFilter(event.target.value)}>
          <option value="">Все коллекции</option>
          {collections.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          <option value="none">Без коллекции</option>
        </select>
        <div className="collection-switch">
          <button className="habit-action" aria-pressed={!grouped} onClick={() => setGrouped(false)}>Все записи</button>
          <button className="habit-action" aria-pressed={grouped} onClick={() => setGrouped(true)}>По коллекциям</button>
        </div>
      </div>

      {actionError && (
        <p className="tracker-error" role="alert">
          {actionError}
        </p>
      )}

      {isLoading && <p className="tracker-status">Загрузка…</p>}

      {!isLoading && loadError && (
        <div className="media-load-error">
          <p className="tracker-error" role="alert">
            {loadError}
          </p>
          <button type="button" className="habit-action" onClick={reload}>
            Повторить
          </button>
        </div>
      )}

      {!isLoading && !loadError && items && items.length === 0 && (
        <p className="tracker-empty">{emptyMessage}</p>
      )}

      {!isLoading && !loadError && items?.length > 0 && visibleItems.length === 0 && (
        <div className="media-load-error">
          <p className="tracker-empty" role="status">Ничего не найдено</p>
          <button type="button" className="habit-action" onClick={resetFilters}>
            Сбросить поиск и фильтр
          </button>
        </div>
      )}

      {!isLoading && !loadError && visibleItems.length > 0 && (
        groups.map(({ id, name, entries, all }) => {
          const cards = (
            <ul key={id} className={type === 'SERIES' ? 'media-list series-list' : 'media-list'}>
              {entries.map((item) => (
                <li key={item.id} className="media-item">
                  <div className="media-poster">
                    <div className="media-art">
                      {item.cover ? (
                        <img src={item.cover} alt={`Обложка «${item.title}»`} loading="lazy" />
                      ) : (
                        <svg className="media-placeholder" viewBox="0 0 24 24" aria-hidden="true">
                          <path d={placeholderIcons[type]} />
                        </svg>
                      )}
                    </div>
                    <div className="media-rating">
                      <span aria-hidden="true">★</span>
                      <RatingSelect
                        aria-label={`Оценка ${item.title}`}
                        value={item.rating}
                        disabled={pendingIds.includes(item.id)}
                        onChange={(rating) => updateCard(item, { rating })}
                      />
                    </div>
                    <div className="media-actions">
                      <button
                        type="button"
                        title="Редактировать"
                        aria-label={`Редактировать ${item.title}`}
                        disabled={pendingIds.includes(item.id) || (isDeleting && deleteTarget?.id === item.id)}
                        onClick={() => {
                          setActionError(null)
                          setEditTarget(item)
                        }}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M4 16 16 4l4 4L8 20l-5 1z M13 7l4 4" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        title="Удалить"
                        aria-label={`Удалить ${item.title}`}
                        disabled={pendingIds.includes(item.id) || (isDeleting && deleteTarget?.id === item.id)}
                        onClick={() => {
                          setActionError(null)
                          setDeleteTarget(item)
                        }}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <span className="media-title">
                    {names.has(groupOf(item)) && (
                      <small className="collection-caption">
                        {names.get(groupOf(item))}{item.collectionPosition && ` · № ${item.collectionPosition}`}
                      </small>
                    )}
                    {item.title}
                  </span>
                  {item.description && (
                    <p className="media-description" title={item.description}>{item.description}</p>
                  )}

                  {type === 'SERIES' && item.seasons?.length > 0 && (
                    <SeriesProgress
                      key={compact ? 'compact' : 'wide'}
                      compact={compact}
                      seasons={item.seasons}
                      disabled={pendingIds.includes(item.id)}
                      onChange={(seasons) => updateCard(item, { seasons })}
                    />
                  )}

                  <div className="media-status" data-status={item.status}>
                    <select
                      className="media-status-select"
                      aria-label={`Статус ${item.title}`}
                      value={item.status}
                      disabled={pendingIds.includes(item.id)}
                      onChange={(event) => updateCard(item, { status: event.target.value })}
                    >
                      {MEDIA_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          )
          return grouped ? (
            <CollectionGroup key={id} name={name} items={all}>{cards}</CollectionGroup>
          ) : cards
        })
      )}

      {isCreateOpen && (
        <MediaFormModal
          title={modalTitle}
          createType={type}
          collections={collections}
          defaultCollection={names.has(selected) ? selected : ''}
          submitLabel="Добавить"
          onClose={() => setIsCreateOpen(false)}
          onSubmit={handleCreate}
        />
      )}

      {editTarget && (
        <MediaFormModal
          title={editTitle}
          submitLabel="Сохранить"
          initialValues={editTarget}
          collections={collections}
          onClose={() => setEditTarget(null)}
          onSubmit={handleEdit}
        />
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={() => !isDeleting && setDeleteTarget(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${idPrefix}-delete-modal-title`}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id={`${idPrefix}-delete-modal-title`} className="modal-title">
              Удалить «{deleteTarget.title}»?
            </h2>
            <p>Запись будет удалена безвозвратно.</p>
            <div className="modal-actions">
              <button
                type="button"
                className="modal-cancel"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
              >
                Отмена
              </button>
              <button type="button" className="auth-submit" onClick={handleDeleteConfirm} disabled={isDeleting}>
                {isDeleting ? 'Удаление…' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

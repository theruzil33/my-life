import { useEffect, useState } from 'react'
import RatingSelect from './RatingSelect'
import {
  MEDIA_TYPE,
  DEFAULT_MEDIA_STATUS,
  MEDIA_STATUS_OPTIONS,
} from './mediaOptions'
import { prepareCover } from './prepareCover'

export default function MediaFormModal({
  title,
  submitLabel = 'Сохранить',
  initialValues,
  createType,
  collections = [],
  defaultCollection = '',
  onSubmit,
  onClose,
}) {
  const previous = collections.find((entry) => entry.id === initialValues?.collectionId)
  const [collection, setCollection] = useState(String(previous?.id ?? defaultCollection))
  const [name, setName] = useState('')
  const [position, setPosition] = useState(previous ? String(initialValues.collectionPosition ?? '') : '')
  const [type, setType] = useState(initialValues?.type)
  const isSeries = (initialValues?.type ?? createType) === MEDIA_TYPE.SERIES && type !== MEDIA_TYPE.FILM
  const original = initialValues?.seasons ?? []
  const [seasonCount, setSeasonCount] = useState(original.length || '')
  const [counts, setCounts] = useState(() => original.map((season) => season.length))
  const [confirmed, setConfirmed] = useState(false)
  const total = Number(seasonCount)
  const validCount = Number.isInteger(total) && total >= 0 && total <= 100
  const sizes = Array.from({ length: validCount ? total : 0 }, (_, i) => Number(counts[i] || 0))
  const losesProgress = isSeries && original.some((season, i) => season.slice(sizes[i] ?? 0).includes('1'))
  const [rating, setRating] = useState(initialValues?.rating ?? null)
  const [cover, setCover] = useState(initialValues?.cover ?? '')
  const [processing, setProcessing] = useState(false)
  const [itemTitle, setItemTitle] = useState(initialValues?.title ?? '')
  const [description, setDescription] = useState(initialValues?.description ?? '')
  const [status, setStatus] = useState(initialValues?.status ?? DEFAULT_MEDIA_STATUS)
  const [titleError, setTitleError] = useState(null)
  const [formError, setFormError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function handleCover(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    setFormError(null)
    setProcessing(true)
    try {
      setCover(await prepareCover(file))
    } catch (error) {
      setFormError(error instanceof DOMException ? 'Не удалось прочитать изображение.' : error.message)
    } finally {
      setProcessing(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (isSubmitting || processing) {
      return
    }

    if (itemTitle.trim() === '') {
      setTitleError('Укажите название.')
      setFormError(null)
      return
    }

    setTitleError(null)
    let assignment
    if (collection === 'new' && !name.trim()) {
      setFormError('Укажите название коллекции.')
      return
    }
    if (collection && position && (!Number.isInteger(Number(position)) || Number(position) < 1 || Number(position) > 2147483647)) {
      setFormError('Номер в коллекции должен быть целым положительным числом.')
      return
    }
    if (collection) {
      assignment = collection === 'new' ? { name: name.trim() } : { id: Number(collection) }
      assignment.position = position ? Number(position) : null
    } else if (previous) {
      assignment = {}
    }
    let seasons
    if (isSeries) {
      if (!validCount || sizes.some((n) => !Number.isInteger(n) || n < 1 || n > 1000)) {
        setFormError('Укажите до 100 сезонов и от 1 до 1000 серий в каждом.')
        return
      }
      if (losesProgress && !confirmed) {
        setFormError('Подтвердите удаление отметок о просмотре.')
        return
      }
      if (total !== original.length || sizes.some((n, i) => n !== original[i]?.length)) {
        seasons = sizes.map((n, i) => (original[i] ?? '').slice(0, n).padEnd(n, '0'))
      }
    }
    setFormError(null)
    setIsSubmitting(true)
    try {
      await onSubmit({
        title: itemTitle.trim(),
        description: description.trim(),
        status,
        ...(seasons && { seasons }),
        ...(assignment && { collection: assignment }),
        ...(rating !== (initialValues?.rating ?? null) && { rating }),
        ...(type !== initialValues?.type && { type }),
        ...(cover !== (initialValues?.cover ?? '') && { cover }),
      })
    } catch (error) {
      setFormError(error.message)
      setIsSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="media-form-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="media-form-modal-title" className="modal-title">
          {title}
        </h2>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="media-form-title">Название</label>
            <input
              id="media-form-title"
              name="title"
              type="text"
              maxLength={200}
              value={itemTitle}
              disabled={isSubmitting}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? 'media-form-title-error' : undefined}
              onChange={(event) => setItemTitle(event.target.value)}
            />
            {titleError && (
              <p id="media-form-title-error" className="auth-field-error">
                {titleError}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="media-form-description">Описание</label>
            <textarea
              id="media-form-description"
              name="description"
              rows={3}
              maxLength={2000}
              value={description}
              disabled={isSubmitting}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="auth-field">
            <label htmlFor="media-form-status">Статус</label>
            <select
              id="media-form-status"
              name="status"
              value={status}
              disabled={isSubmitting}
              onChange={(event) => setStatus(event.target.value)}
            >
              {MEDIA_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="auth-field">
            <label htmlFor="media-form-rating">Оценка</label>
            <RatingSelect id="media-form-rating" value={rating} onChange={setRating} disabled={isSubmitting} />
          </div>

          {[MEDIA_TYPE.FILM, MEDIA_TYPE.SERIES].includes(type) && (
            <div className="auth-field">
              <label htmlFor="media-form-type">Раздел</label>
              <select id="media-form-type" disabled={isSubmitting} value={type}
                onChange={(event) => setType(event.target.value)}>
                <option value={MEDIA_TYPE.FILM}>Фильмы</option>
                <option value={MEDIA_TYPE.SERIES}>Сериалы</option>
              </select>
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="media-collection">Коллекция</label>
            <select id="media-collection" disabled={isSubmitting} value={collection}
              onChange={(event) => {
                setCollection(event.target.value)
                setPosition('')
              }}>
              <option value="">Без коллекции</option>
              {collections.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              <option value="new">+ Новая коллекция</option>
            </select>
          </div>
          {collection === 'new' && (
            <div className="auth-field">
              <label htmlFor="media-collection-name">Название коллекции</label>
              <input id="media-collection-name" maxLength={120} value={name} disabled={isSubmitting}
                onChange={(event) => setName(event.target.value)} />
            </div>
          )}
          {collection && (
            <div className="auth-field">
              <label htmlFor="media-position">Номер в коллекции</label>
              <input id="media-position" type="number" min="1" step="1" placeholder="Необязательно"
                value={position} disabled={isSubmitting} onChange={(event) => setPosition(event.target.value)} />
              <small>Порядок задаётся отдельно для каждого раздела.</small>
            </div>
          )}

          {isSeries && (
            <fieldset className="season-fields" disabled={isSubmitting}>
              <legend>Сезоны и серии</legend>
              <label>
                Количество сезонов
                <input type="number" min="0" max="100" placeholder="0" value={seasonCount}
                  onChange={(event) => {
                    setSeasonCount(event.target.value)
                    setConfirmed(false)
                  }} />
              </label>
              {sizes.map((_, i) => (
                <label key={i}>
                  Сезон {i + 1} · серий
                  <input type="number" min="1" max="1000" value={counts[i] ?? ''}
                    onChange={(event) => {
                      const next = [...counts]
                      next[i] = event.target.value
                      setCounts(next)
                      setConfirmed(false)
                    }} />
                </label>
              ))}
              {losesProgress && (
                <label>
                  <input type="checkbox" checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)} />
                  Удалить отметки о просмотре исключённых серий
                </label>
              )}
            </fieldset>
          )}

          <div className="auth-field">
            <label htmlFor="media-cover">Обложка</label>
            <input id="media-cover" type="file" accept="image/jpeg,image/png,image/webp"
              disabled={isSubmitting || processing} onChange={handleCover} />
            <small>JPG, PNG или WebP до 10 МБ</small>
            {cover && (
              <div className="media-item-main">
                <img className="media-cover" src={cover} alt="Предпросмотр обложки" />
                <button type="button" className="habit-action" disabled={isSubmitting || processing}
                  onClick={() => setCover('')}>
                  Удалить обложку
                </button>
              </div>
            )}
          </div>

          {formError && (
            <p className="auth-form-error" role="alert">
              {formError}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="modal-cancel" onClick={onClose} disabled={isSubmitting}>
              Отмена
            </button>
            <button type="submit" className="auth-submit" disabled={isSubmitting || processing}>
              {isSubmitting ? 'Сохранение…' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

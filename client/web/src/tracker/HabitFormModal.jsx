import { useEffect, useState } from 'react'
import { todayIso } from './dates'
import { FREQUENCY, FREQUENCY_OPTIONS, TIME_OF_DAY_OPTIONS, WEEKDAY_OPTIONS } from './habitOptions'
import { hasValidationErrors, validateHabitForm } from './validation'

export default function HabitFormModal({
  onClose,
  onSubmit,
  type,
  initial,
  title = 'Новая привычка',
  entityLabel = 'привычки',
}) {
  const free = type === 'TASK'
  const [name, setName] = useState(initial?.name ?? '')
  const [startDate, setStartDate] = useState(initial?.startDate ?? todayIso())
  const [frequency, setFrequency] = useState(
    free ? FREQUENCY.FREE : (initial?.frequency ?? FREQUENCY.DAILY),
  )
  const [goal, setGoal] = useState(initial?.weeklyGoal ?? 3)
  const weekly = frequency === FREQUENCY.WEEKLY
  const [weekdays, setWeekdays] = useState(initial?.weekdays ?? [])
  const [timeOfDay, setTimeOfDay] = useState(initial?.timeOfDay ?? [])
  const [markPastCompleted, setMarkPastCompleted] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const today = todayIso()

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function toggleWeekday(value) {
    setWeekdays((current) =>
      current.includes(value) ? current.filter((day) => day !== value) : [...current, value],
    )
  }

  function toggleTimeOfDay(value) {
    setTimeOfDay((current) =>
      current.includes(value) ? current.filter((slot) => slot !== value) : [...current, value],
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const errors = validateHabitForm({ name, startDate, frequency, weekdays, entityLabel })
    setFieldErrors(errors)
    setFormError(null)
    if (hasValidationErrors(errors)) {
      return
    }

    setIsSubmitting(true)
    try {
      const values = {
        name: name.trim(),
        startDate,
        frequency,
        weekdays: frequency === FREQUENCY.SPECIFIC_WEEKDAYS ? weekdays : [],
        timeOfDay,
        type,
      }
      if (weekly) values.weeklyGoal = Number(goal)
      if (!initial && !free && !weekly && markPastCompleted) {
        values.markPastCompleted = true
      }
      await onSubmit(values)
    } catch (error) {
      setFormError(error.message)
      setIsSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal habit-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="habit-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="habit-modal-title" className="modal-title">
          {title}
        </h2>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="habit-name">Название</label>
            <input
              id="habit-name"
              autoFocus
              name="name"
              type="text"
              value={name}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'habit-name-error' : undefined}
              onChange={(event) => setName(event.target.value)}
            />
            {fieldErrors.name && (
              <p id="habit-name-error" className="auth-field-error">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="habit-start-date">Дата начала</label>
            <input
              id="habit-start-date"
              name="startDate"
              type="date"
              value={startDate}
              max={today}
              disabled={isSubmitting || Boolean(initial)}
              aria-invalid={Boolean(fieldErrors.startDate)}
              aria-describedby={fieldErrors.startDate ? 'habit-start-date-error' : undefined}
              onChange={(event) => setStartDate(event.target.value)}
            />
            {fieldErrors.startDate && (
              <p id="habit-start-date-error" className="auth-field-error">
                {fieldErrors.startDate}
              </p>
            )}
          </div>

          {free ? (
            <small>Без расписания. Отмечайте только дни, когда вы это делали.</small>
          ) : (
            <fieldset className="auth-field tracker-fieldset">
              <legend>Периодичность</legend>
              {FREQUENCY_OPTIONS.map((option) => (
                <label key={option.value} className="radio-option">
                  <input
                    type="radio"
                    name="frequency"
                    value={option.value}
                    checked={frequency === option.value}
                    disabled={isSubmitting}
                    onChange={() => setFrequency(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
              {fieldErrors.frequency && <p className="auth-field-error">{fieldErrors.frequency}</p>}
            </fieldset>
          )}

          {weekly && (
            <label className="auth-field">
              Дней в неделю
              <select value={goal} onChange={(event) => setGoal(event.target.value)}>
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              <small>
                С понедельника по воскресенье. Несколько повторов за день считаются одним днём.
              </small>
            </label>
          )}
          {initial && <small>Изменения действуют с сегодняшнего дня.</small>}

          {frequency === FREQUENCY.SPECIFIC_WEEKDAYS && (
            <fieldset className="auth-field tracker-fieldset">
              <legend>Дни недели</legend>
              <div className="weekday-options">
                {WEEKDAY_OPTIONS.map((option) => (
                  <label key={option.value} className="weekday-option">
                    <input
                      type="checkbox"
                      name="weekdays"
                      value={option.value}
                      checked={weekdays.includes(option.value)}
                      disabled={isSubmitting}
                      onChange={() => toggleWeekday(option.value)}
                    />
                    <span>{option.fullLabel}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="auth-field tracker-fieldset">
            <legend>Время суток</legend>
            <small>
              {free
                ? 'Можно разделять отметки по частям дня.'
                : 'Чтобы закрыть день, нужно отметить все выбранные части.'}
            </small>
            <div className="weekday-options">
              {TIME_OF_DAY_OPTIONS.map((option) => (
                <label key={option.value} className="weekday-option">
                  <input
                    type="checkbox"
                    name="timeOfDay"
                    value={option.value}
                    checked={timeOfDay.includes(option.value)}
                    disabled={isSubmitting}
                    onChange={() => toggleTimeOfDay(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {!free && !weekly && !initial && (
            <div className="auth-field tracker-fieldset">
              <label className="checkbox-option" htmlFor="habit-mark-past">
                <input
                  id="habit-mark-past"
                  name="markPastCompleted"
                  type="checkbox"
                  checked={markPastCompleted}
                  disabled={isSubmitting}
                  onChange={(event) => setMarkPastCompleted(event.target.checked)}
                />
                <span>Отметить прошлое выполненным</span>
              </label>
            </div>
          )}

          {formError && (
            <p className="auth-form-error" role="alert">
              {formError}
            </p>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="modal-cancel"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Отмена
            </button>
            <button type="submit" className="auth-submit" disabled={isSubmitting}>
              {isSubmitting ? 'Сохранение…' : initial ? 'Сохранить' : 'Создать'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

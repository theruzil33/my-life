import Catalog from './Catalog'
import CompletionEditor from './CompletionEditor'
import { useEffect, useState } from 'react'
import { trackerApi } from '../api/trackerApi'
import { useAuth } from '../auth/AuthContext'
import { isFuture, todayIso } from './dates'
import HabitFormModal from './HabitFormModal'
import RenameActivityModal from './RenameActivityModal'
import TimeOfDayModal from './TimeOfDayModal'
import { TIME_OF_DAY_LABELS } from './habitOptions'
import { useCompletionToggle } from './useCompletionToggle'

export default function ActivityListTab({
  type,
  idPrefix,
  addLabel,
  emptyMessage,
  modalTitle,
  entityLabel,
  renameTitle,
  refreshToken = 0,
  onChange,
}) {
  const { accessToken } = useAuth()
  const [manage, setManage] = useState(false)
  const [date, setDate] = useState(todayIso())
  const [activities, setActivities] = useState(null)
  const [loadedVersion, setLoadedVersion] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const { actionError, setActionError, completionFor, isPending, toggleCompleted, applyUpdate } =
    useCompletionToggle({ accessToken, date, setActivities, onChange })
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState(null)
  const [timeOfDayTarget, setTimeOfDayTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [reloadCounter, setReloadCounter] = useState(0)

  const today = todayIso()
  const version = [date, refreshToken, reloadCounter].join(':')
  const isLoading = loadedVersion !== version

  useEffect(() => {
    let cancelled = false
    trackerApi
      .listOnDate(accessToken, date, type)
      .then((data) => {
        if (!cancelled) {
          setLoadError(null)
          setActivities(data)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error.message)
          if (error.status !== 400) {
            setActivities(null)
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedVersion(version)
        }
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, date, type, version])

  function handleDateChange(event) {
    const nextDate = event.target.value
    if (nextDate === '' || isFuture(nextDate)) {
      return
    }
    setActionError(null)
    setLoadError(null)
    setDate(nextDate)
  }

  async function handleCreate(values) {
    await trackerApi.create(accessToken, { ...values, type })
    setIsModalOpen(false)
    setLoadError(null)
    reload()
  }

  function reload() {
    setReloadCounter((counter) => counter + 1)
    onChange?.()
  }

  async function handleRename(newName) {
    const target = renameTarget
    await trackerApi.update(accessToken, target.id, {
      name: newName,
      startDate: target.startDate,
      frequency: target.frequency,
      weeklyGoal: target.weeklyGoal ?? undefined,
      weekdays: target.weekdays ?? [],
      timeOfDay: target.timeOfDay ?? [],
      type: target.type ?? type,
    })
    setActivities((list) =>
      list.map((item) => (item.id === target.id ? { ...item, name: newName } : item)),
    )
    onChange?.()
    setRenameTarget(null)
  }

  async function handleTimeOfDayChange(slots) {
    const target = timeOfDayTarget
    await trackerApi.update(accessToken, target.id, {
      name: target.name,
      startDate: target.startDate,
      frequency: target.frequency,
      weeklyGoal: target.weeklyGoal ?? undefined,
      weekdays: target.weekdays ?? [],
      timeOfDay: slots,
      type: target.type ?? type,
    })
    setActivities((list) =>
      list.map((item) => {
        if (item.id !== target.id) {
          return item
        }
        const previous = new Map(
          (item.completions ?? []).map((entry) => [entry.timeOfDay, entry.completed]),
        )
        for (const fact of item.details ?? []) previous.set(fact.timeOfDay ?? null, true)
        const completions = slots.map((slot) => ({
          timeOfDay: slot,
          completed: previous.get(slot) ?? false,
        }))
        return {
          ...item,
          timeOfDay: slots,
          completions,
          completed: slots.length
            ? completions.every((entry) => entry.completed)
            : previous.has(null),
        }
      }),
    )
    onChange?.()
    setTimeOfDayTarget(null)
  }

  async function handleDeleteConfirm() {
    const target = deleteTarget
    setActionError(null)
    setIsDeleting(true)
    try {
      await trackerApi.remove(accessToken, target.id)
      onChange?.()
      setActivities((list) => list.filter((item) => item.id !== target.id))
      setDeleteTarget(null)
    } catch (error) {
      setActionError(error.message)
      setDeleteTarget(null)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="habits-tab">
      <div className="habits-toolbar">
        {!manage && (
          <div className="auth-field">
            <label htmlFor={`${idPrefix}-date`}>Дата</label>
            <input
              id={`${idPrefix}-date`}
              name="date"
              type="date"
              value={date}
              max={today}
              onChange={handleDateChange}
            />
          </div>
        )}
        <button type="button" className="habit-action" onClick={() => setManage(!manage)}>
          {manage ? 'К отметкам' : 'Управление и архив'}
        </button>
        <button type="button" className="auth-submit" onClick={() => setIsModalOpen(true)}>
          {addLabel}
        </button>
      </div>

      {manage ? (
        <Catalog type={type} refreshToken={refreshToken + reloadCounter} onChange={reload} />
      ) : (
        <>
          {actionError && (
            <p className="tracker-error" role="alert">
              {actionError}
            </p>
          )}

          {isLoading && <p className="tracker-status">Загрузка…</p>}

          {!isLoading && loadError && (
            <p className="tracker-error" role="alert">
              {loadError}
            </p>
          )}

          {!isLoading && activities && activities.length === 0 && (
            <p className="tracker-empty">{emptyMessage}</p>
          )}

          {!isLoading && activities && activities.length > 0 && (
            <ul className="habits-list">
              {activities.map((activity) => {
                const slots = activity.timeOfDay ?? []
                return (
                  <li key={activity.id} className="habit-item">
                    {slots.length > 0 ? (
                      <div className="habit-time-of-day">
                        <span className="habit-name">{activity.name}</span>
                        <div className="weekday-options">
                          {slots.map((slot) => {
                            const label = TIME_OF_DAY_LABELS[slot] ?? slot
                            return (
                              <label key={slot} className="weekday-option">
                                <input
                                  type="checkbox"
                                  className="habit-checkbox"
                                  aria-label={`${activity.name} — ${label}`}
                                  checked={completionFor(activity, slot)}
                                  disabled={isPending(activity, slot)}
                                  onChange={() => toggleCompleted(activity, slot)}
                                />
                                <span>{label}</span>
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <>
                        <input
                          id={`${idPrefix}-completed-${activity.id}`}
                          type="checkbox"
                          className="habit-checkbox"
                          checked={activity.completed}
                          disabled={isPending(activity, null)}
                          onChange={() => toggleCompleted(activity, null)}
                        />
                        <label
                          htmlFor={`${idPrefix}-completed-${activity.id}`}
                          className="habit-name"
                        >
                          {activity.name}
                        </label>
                      </>
                    )}
                    <CompletionEditor
                      disabled={isPending(activity)}
                      activity={activity}
                      date={date}
                      onSaved={applyUpdate}
                    />
                    {date === today && (
                      <div className="habit-actions">
                        <button
                          type="button"
                          className="habit-action"
                          aria-label={`Время суток ${activity.name}`}
                          onClick={() => {
                            setActionError(null)
                            setTimeOfDayTarget(activity)
                          }}
                        >
                          Время суток
                        </button>
                        <button
                          type="button"
                          className="habit-action"
                          aria-label={`Переименовать ${activity.name}`}
                          disabled={isDeleting && deleteTarget?.id === activity.id}
                          onClick={() => {
                            setActionError(null)
                            setRenameTarget(activity)
                          }}
                        >
                          Переименовать
                        </button>
                        <button
                          type="button"
                          className="habit-action"
                          aria-label={`Удалить ${activity.name}`}
                          disabled={isDeleting && deleteTarget?.id === activity.id}
                          onClick={() => {
                            setActionError(null)
                            setDeleteTarget(activity)
                          }}
                        >
                          Удалить
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
      {isModalOpen && (
        <HabitFormModal
          type={type}
          title={modalTitle}
          entityLabel={entityLabel}
          onClose={() => setIsModalOpen(false)}
          onSubmit={handleCreate}
        />
      )}

      {renameTarget && (
        <RenameActivityModal
          initialName={renameTarget.name}
          entityLabel={entityLabel}
          title={renameTitle}
          onClose={() => setRenameTarget(null)}
          onSubmit={handleRename}
        />
      )}

      {timeOfDayTarget && (
        <TimeOfDayModal
          initialTimeOfDay={timeOfDayTarget.timeOfDay ?? []}
          onClose={() => setTimeOfDayTarget(null)}
          onSubmit={handleTimeOfDayChange}
        />
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={() => !isDeleting && setDeleteTarget(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="delete-modal-title" className="modal-title">
              Удалить «{deleteTarget.name}»?
            </h2>
            <p>Активность и вся история её отметок будут удалены безвозвратно.</p>
            <div className="modal-actions">
              <button
                type="button"
                className="modal-cancel"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
              >
                Отмена
              </button>
              <button
                type="button"
                className="auth-submit"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
              >
                {isDeleting ? 'Удаление…' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

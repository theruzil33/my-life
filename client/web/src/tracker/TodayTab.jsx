import { useEffect, useMemo, useState } from 'react'
import { trackerApi } from '../api/trackerApi'
import { useAuth } from '../auth/AuthContext'
import { toIsoDate } from './dates'
import { TIME_OF_DAY_LABELS } from './habitOptions'
import { ALL_DAY_GROUP, currentTimeOfDay, groupActivities } from './todayGroups'
import { useCompletionToggle, completionFor } from './useCompletionToggle'
import { activityMetrics, elapsed, habitMetrics } from './metrics'
import { dueReminders } from './reminders'
import CompletionEditor from './CompletionEditor'

const GROUP_LABELS = { ...TIME_OF_DAY_LABELS, [ALL_DAY_GROUP]: 'Весь день' }

function withProgress(item, previous, date) {
  const days = previous?.days.filter((entry) => entry.date < date) ?? []
  const slots = item.timeOfDay?.length ? item.timeOfDay : [null]
  for (const slot of slots) {
    days.push({ date, completed: completionFor(item, slot), weeklyGoal: item.weeklyGoal })
  }
  if (item.type === 'TASK') return { ...item, last: activityMetrics(days).last }
  const metrics = habitMetrics(days, date)
  return { ...item, metrics, goalMet: metrics.week?.met }
}

export default function TodayTab({ refreshToken = 0, onChange, onReminder }) {
  const { accessToken, email } = useAuth()
  const [now, setNow] = useState(() => new Date())
  const [query, setQuery] = useState('')
  const [result, setResult] = useState({})
  const [history, setHistory] = useState(null)
  const date = toIsoDate(now)
  const requestKey = `${accessToken ?? ''}|${date}|${refreshToken}`
  const { actionError, isPending, toggleCompleted, applyUpdate } = useCompletionToggle({
    accessToken,
    date,
    onChange,
    setActivities: (update) =>
      setResult((current) => ({
        ...current,
        activities: update(current.activities),
      })),
  })

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    let cancelled = false
    trackerApi
      .listOnDate(accessToken, date)
      .then((activities) => {
        if (!cancelled) setResult({ key: requestKey, activities })
      })
      .catch((error) => {
        if (!cancelled) setResult({ key: requestKey, error: error.message })
      })
    trackerApi
      .allHistory(accessToken)
      .then((data) => {
        if (!cancelled)
          setHistory({ key: requestKey, records: new Map(data.map((r) => [r.id, r])) })
      })
      .catch(() => {
        if (!cancelled) setHistory({ key: requestKey, error: true })
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, date, requestKey])

  const records = history?.key === requestKey ? history.records : null
  const activities = useMemo(
    () => (result.activities ?? []).map((item) => withProgress(item, records?.get(item.id), date)),
    [result.activities, records, date],
  )
  const habits = activities.filter((a) => a.type !== 'TASK')
  const fixed = habits.filter((a) => !a.weeklyGoal)
  const weekly = habits.filter((a) => a.weeklyGoal)
  const free = activities.filter((a) => a.type === 'TASK')
  const done = fixed.filter((a) => a.completed).length
  const groups = groupActivities(fixed, now)

  useEffect(() => {
    if (!records || result.key !== requestKey) return
    const names = dueReminders(
      email,
      activities.filter((a) => a.type !== 'TASK'),
      now,
      date,
    )
    if (names.length) onReminder?.(names.join(', '))
  }, [onReminder, email, records, activities, now, date, result.key, requestKey])

  function row(item, slot, showSlot = false) {
    const label = slot ? item.name + ' — ' + GROUP_LABELS[slot] : item.name
    const checked = completionFor(item, slot)
    const pending = isPending(item)
    const metrics = item.metrics
    return (
      <li key={item.id + ':' + slot} className="habit-item">
        <label className="today-activity">
          <input
            type="checkbox"
            className="habit-checkbox"
            aria-label={label}
            checked={checked}
            disabled={pending}
            onChange={() => toggleCompleted(item, slot)}
          />
          <span className="habit-name">{showSlot ? label : item.name}</span>
        </label>
        {records && (
          <small className="tracker-metric">
            {metrics ? (
              <>
                {metrics.week && (
                  <strong>
                    {metrics.week.hits} из {metrics.week.target} дн. ·{' '}
                  </strong>
                )}
                Серия {metrics.streak} {metrics.unit}
              </>
            ) : (
              elapsed(item.last, date)
            )}
          </small>
        )}
        {item.type === 'TASK' && checked && (
          <button
            type="button"
            className="habit-action"
            disabled={pending}
            aria-label={'Ещё раз · ' + label}
            onClick={() => toggleCompleted(item, slot, true)}
          >
            +1
          </button>
        )}
        <CompletionEditor
          activity={item}
          date={date}
          slot={slot}
          disabled={pending}
          onSaved={applyUpdate}
        />
      </li>
    )
  }

  function rows(items) {
    return items.flatMap((item) =>
      item.timeOfDay?.length
        ? item.timeOfDay.map((slot) => row(item, slot, true))
        : [row(item, null)],
    )
  }

  if (result.key !== requestKey) return <p className="tracker-status">Загрузка…</p>
  if (result.error)
    return (
      <p className="tracker-error" role="alert">
        {result.error}
      </p>
    )
  if (!activities.length) return <p className="tracker-empty">На сегодня активностей нет.</p>
  const visible = free
    .filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(a.last === date) - Number(b.last === date))

  return (
    <div className="today-tab">
      {actionError && (
        <p className="tracker-error" role="alert">
          {actionError}
        </p>
      )}
      {history?.key === requestKey && history.error && (
        <p role="alert">Не удалось загрузить показатели.</p>
      )}
      <div className="today-groups">
        {fixed.length > 0 && (
          <div className="tracker-progress">
            <div>
              <strong>Привычки на сегодня</strong>
              <span>
                {done} из {fixed.length} · {Math.round((100 * done) / fixed.length)}%
              </span>
            </div>
            <progress value={done} max={fixed.length} aria-label="Привычки на сегодня" />
          </div>
        )}
        {groups.map((group) => {
          const slot = group.key === ALL_DAY_GROUP ? null : group.key
          const current = group.key === currentTimeOfDay(now)
          return (
            <section
              key={group.key}
              className={current ? 'today-group today-group-current' : 'today-group'}
            >
              <div className="today-group-header">
                <h2 className="today-group-title">{GROUP_LABELS[group.key]}</h2>
                {current && <span className="today-group-now">Сейчас</span>}
              </div>
              <ul className="habits-list">{group.activities.map((item) => row(item, slot))}</ul>
            </section>
          )
        })}
        {weekly.length > 0 && (
          <section className="today-group">
            <h2 className="today-group-title">Цели на неделю</h2>
            <ul className="habits-list">{rows(weekly)}</ul>
          </section>
        )}
        {free.length > 0 && (
          <section className="today-group tracker-free">
            <h2 className="today-group-title">Активности</h2>
            <small>
              Без расписания · {free.filter((a) => a.last === date).length} отмечено сегодня
            </small>
            <input
              type="search"
              aria-label="Поиск активностей"
              placeholder="Найти активность"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {visible.length ? (
              <ul className="habits-list">{rows(visible)}</ul>
            ) : (
              <p>Ничего не найдено</p>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

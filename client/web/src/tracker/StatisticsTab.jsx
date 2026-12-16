import { Fragment, useEffect, useState, useRef } from 'react'
import { trackerApi } from '../api/trackerApi'
import { useAuth } from '../auth/AuthContext'
import { TIME_OF_DAY_LABELS } from './habitOptions'
import {
  addDays,
  eachIsoDate,
  firstDayOfMonthIso,
  formatDayLabel,
  isAfter,
  isFuture,
  todayIso,
} from './dates'

import { activityMetrics, habitMetrics, monday } from './metrics'

const STATUS_LABELS = {
  completed: 'выполнено',
  scheduled: 'не выполнено',
  pending: 'ещё есть время',
  unscheduled: 'не запланировано',
}

function defaultRange() {
  return { from: firstDayOfMonthIso(), to: todayIso() }
}

async function loadReport(token, query) {
  if (query.all) return trackerApi.allHistory(token)
  const data = await trackerApi.history(token, query.from, query.to)
  const start = monday(query.from)
  if (start === query.from || !data.some((row) => row.days.some((day) => day.weeklyGoal)))
    return data
  // Only weekly targets need context before the visible date range.
  const prior = await trackerApi.history(token, start, addDays(query.from, -1))
  const byId = new Map(
    prior.map((record) => [record.id, record.days.filter((day) => day.weeklyGoal)]),
  )
  return data.map((record) => ({
    ...record,
    weekContext: record.days.some((day) => day.weeklyGoal && monday(day.date) === start)
      ? byId.get(record.id)
      : null,
  }))
}

export default function StatisticsTab({ refreshToken = 0 }) {
  const { accessToken } = useAuth()
  const [applied, setApplied] = useState(defaultRange)
  const lastValid = useRef(applied)
  const [draft, setDraft] = useState(defaultRange)
  const [records, setRecords] = useState(null)
  const [loaded, setLoaded] = useState(null)
  const [error, setError] = useState(null)
  const [rangeError, setRangeError] = useState(null)
  const [query, setQuery] = useState(defaultRange)
  const isLoading = loaded?.query !== query || loaded?.refreshToken !== refreshToken
  const [page, setPage] = useState(0)

  useEffect(() => {
    let cancelled = false
    loadReport(accessToken, query)
      .then((data) => {
        if (cancelled) return
        const range = query.all
          ? {
              from: data.reduce(
                (min, row) => (row.startDate < min ? row.startDate : min),
                todayIso(),
              ),
              to: todayIso(),
            }
          : query
        setError(null)
        setRecords(data)
        lastValid.current = range
        setApplied(range)
        setDraft(range)
      })
      .catch((e) => {
        if (cancelled) return
        setError(e.message)
        if (e.status === 400) setDraft(lastValid.current)
        else setRecords(null)
      })
      .finally(() => {
        if (!cancelled) setLoaded({ query, refreshToken })
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, query, refreshToken])

  function show(range) {
    setRangeError(null)
    setPage(0)
    setQuery({ ...range })
  }

  function handleApply(event) {
    event.preventDefault()
    setRangeError(null)
    if (draft.from === '' || draft.to === '') {
      setRangeError('Укажите начало и конец диапазона')
      return
    }
    if (isFuture(draft.from) || isFuture(draft.to)) {
      setRangeError('Дата диапазона не может быть позже сегодняшней')
      return
    }
    if (isAfter(draft.from, draft.to)) {
      setRangeError('Начало диапазона не может быть позже конца')
      return
    }
    show(draft)
  }

  const today = todayIso()
  const dates = eachIsoDate(applied.from, applied.to)
  const offset = Math.max(0, dates.length - page * 31)
  const columns = dates.slice(Math.max(0, offset - 31), offset)

  function rowsForRecord(record) {
    const slots = new Set(record.days.map((day) => day.timeOfDay ?? null))
    if (slots.size === 0) slots.add(null)
    return [...slots].map((slot) => ({
      key: record.id + ':' + slot,
      record,
      timeOfDay: slot,
      label: slot ? record.name + ' · ' + TIME_OF_DAY_LABELS[slot] : record.name,
    }))
  }

  const groups = [
    { type: 'HABIT', label: 'Привычки' },
    { type: 'TASK', label: 'Активности' },
  ]
    .map((group) => ({
      ...group,
      rows: (records ?? [])
        .filter((record) => (record.type ?? 'HABIT') === group.type)
        .flatMap(rowsForRecord),
    }))
    .filter((group) => group.rows.length > 0)

  return (
    <div className="stats-tab">
      <div className="tracker-tools">
        {[
          [7, '7 дней'],
          [30, '30 дней'],
        ].map(([n, label]) => (
          <button
            key={n}
            className="habit-action"
            onClick={() => show({ from: addDays(today, 1 - n), to: today })}
          >
            {label}
          </button>
        ))}
        <button className="habit-action" onClick={() => show(defaultRange())}>
          Этот месяц
        </button>
        <button
          className="habit-action"
          onClick={() => show({ from: today.slice(0, 4) + '-01-01', to: today })}
        >
          Этот год
        </button>
        <button className="habit-action" onClick={() => show({ all: true })}>
          Всё время
        </button>
      </div>
      <form className="stats-controls" onSubmit={handleApply} noValidate>
        <div className="auth-field">
          <label htmlFor="stats-from">С</label>
          <input
            id="stats-from"
            name="from"
            type="date"
            value={draft.from}
            max={todayIso()}
            onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
          />
        </div>
        <div className="auth-field">
          <label htmlFor="stats-to">По</label>
          <input
            id="stats-to"
            name="to"
            type="date"
            value={draft.to}
            max={todayIso()}
            onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
          />
        </div>
        <button type="submit" className="auth-submit">
          Применить
        </button>
      </form>

      {rangeError && (
        <p className="tracker-error" role="alert">
          {rangeError}
        </p>
      )}

      {error && (
        <p className="tracker-error" role="alert">
          {error}
        </p>
      )}

      {isLoading && <p className="tracker-status">Загрузка…</p>}

      {!isLoading && records && records.length === 0 && (
        <p className="tracker-empty">За выбранный период данных нет.</p>
      )}

      {!isLoading && records && records.length > 0 && (
        <>
          <div className="tracker-summaries">
            {records.map((record) => (
              <Summary key={record.id} record={record} today={today} range={applied} />
            ))}
          </div>
          <small>
            Серия и рекорд — за выбранный период. Недельные цели считаются с понедельника. В отчёт
            входят недели, завершившиеся в выбранном периоде, и текущая неделя, если выбрано
            сегодня.
          </small>
          {dates.length > 31 && (
            <div className="tracker-tools">
              <button
                className="habit-action"
                disabled={offset <= 31}
                onClick={() => setPage(page + 1)}
              >
                Раньше
              </button>
              {columns[0]} — {columns.at(-1)}
              <button className="habit-action" disabled={!page} onClick={() => setPage(page - 1)}>
                Позже
              </button>
            </div>
          )}
          <div className="stats-legend">
            <span className="stats-legend-item">
              <span className="stats-square stats-square-pending" aria-hidden="true" />
              ещё есть время
            </span>
            <span className="stats-legend-item">
              <span className="stats-square stats-square-completed" aria-hidden="true" />
              выполнено
            </span>
            <span className="stats-legend-item">
              <span className="stats-square stats-square-scheduled" aria-hidden="true" />
              не выполнено
            </span>
            <span className="stats-legend-item">
              <span className="stats-square stats-square-unscheduled" aria-hidden="true" />
              не запланировано
            </span>
          </div>

          <div className="stats-scroll">
            <table className="stats-matrix">
              <thead>
                <tr>
                  <th scope="col" className="stats-habit-name">
                    Активность
                  </th>
                  {columns.map((date) => (
                    <th key={date} scope="col" className="stats-day-label" title={date}>
                      {formatDayLabel(date)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <Fragment key={group.type}>
                    <tr className="stats-group-row">
                      <th scope="colgroup" colSpan={columns.length + 1}>
                        {group.label}
                      </th>
                    </tr>
                    {group.rows.map((row) => {
                      const days = row.record.days.filter((day) =>
                        row.timeOfDay === null
                          ? day.timeOfDay == null
                          : day.timeOfDay === row.timeOfDay,
                      )
                      const byDate = new Map(days.map((day) => [day.date, day]))
                      return (
                        <tr key={row.key}>
                          <th scope="row" className="stats-habit-name">
                            {row.label}
                          </th>
                          {columns.map((date) => {
                            const day = byDate.get(date)
                            const status = day?.completed
                              ? 'completed'
                              : !day || group.type === 'TASK' || day.weeklyGoal
                                ? 'unscheduled'
                                : date === today
                                  ? 'pending'
                                  : 'scheduled'
                            return (
                              <td key={date} className="stats-cell">
                                <span
                                  className={`stats-square stats-square-${status}`}
                                  title={[
                                    date,
                                    STATUS_LABELS[status],
                                    day?.quantity > 1 && '×' + day.quantity,
                                    day?.note,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                  aria-label={`${row.label}, ${date}: ${STATUS_LABELS[status]}`}
                                  role="img"
                                />
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

function Summary({ record, today, range }) {
  const free = record.type === 'TASK'
  const facts = activityMetrics(record.days)
  const plan = free
    ? null
    : habitMetrics([...(record.weekContext ?? []), ...record.days], today, range.to)
  const notes = record.days.filter((day) => day.note || day.quantity > 1 || day.extra)
  return (
    <section className="tracker-summary">
      <strong>{record.name}</strong>
      {free ? (
        <div>
          <span>
            Выполнений <b>{facts.count}</b>
          </span>
          <span>
            Последняя дата <b>{facts.last ?? '—'}</b>
          </span>
          <span>
            Средний интервал <b>{facts.interval == null ? '—' : facts.interval + ' дн.'}</b>
          </span>
        </div>
      ) : (
        <div>
          <span>
            По плану{' '}
            <b>
              {plan.done} из {plan.total}
            </b>
          </span>
          <span>
            Регулярность <b>{plan.percent == null ? '—' : plan.percent + '%'}</b>
          </span>
          <span>
            Серия{' '}
            <b>
              {plan.streak} {plan.unit}
            </b>
          </span>
          <span>
            Рекорд{' '}
            <b>
              {plan.best} {plan.unit}
            </b>
          </span>
        </div>
      )}
      {notes.length > 0 && (
        <details>
          <summary>Подробности отметок · {notes.length}</summary>
          {notes.map((day) => (
            <p key={day.date + day.timeOfDay}>
              {day.date} {TIME_OF_DAY_LABELS[day.timeOfDay]} ×{day.quantity} {day.note}
            </p>
          ))}
        </details>
      )}
    </section>
  )
}

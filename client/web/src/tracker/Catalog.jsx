import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { trackerApi } from '../api/trackerApi'
import HabitFormModal from './HabitFormModal'
import { reminderTime, saveReminder } from './reminders'
import { WEEKDAY_OPTIONS } from './habitOptions'

const states = { ACTIVE: 'Активно', PAUSED: 'На паузе', ARCHIVED: 'В архиве' }

function plan(item) {
  if (item.type === 'TASK') return 'Без расписания'
  if (item.frequency === 'DAILY') return 'Ежедневно'
  if (item.frequency === 'WEEKLY') return item.weeklyGoal + ' дн. в неделю'
  return WEEKDAY_OPTIONS.filter((day) => item.weekdays.includes(day.value))
    .map((day) => day.label)
    .join(', ')
}

function Reminder({ item, onChange }) {
  const { email } = useAuth()
  const [time, setTime] = useState(() => reminderTime(email, item.id))
  const [message, setMessage] = useState('')
  async function save(value) {
    try {
      await saveReminder(email, item.id, value)
      setTime(value)
      setMessage(
        !value
          ? 'Отключено'
          : window.Notification?.permission === 'granted'
            ? 'Сохранено в этом браузере'
            : 'Сохранено. Напомним внутри трекера',
      )
      onChange()
    } catch {
      setMessage('Не удалось настроить уведомления браузера')
    }
  }
  return (
    <details>
      <summary>Напоминание {reminderTime(email, item.id)}</summary>
      <p>Пока трекер открыт на этом устройстве, напомним о незавершённой привычке.</p>
      <div className="tracker-tools">
        <input
          type="time"
          aria-label="Время напоминания"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <button className="habit-action" disabled={!time} onClick={() => save(time)}>
          Включить
        </button>
        <button className="habit-action" onClick={() => save('')}>
          Отключить
        </button>
      </div>
      <small role="status">{message}</small>
    </details>
  )
}

export default function Catalog({ type, onChange, refreshToken }) {
  const { accessToken } = useAuth()
  const [items, setItems] = useState(null)
  const [edit, setEdit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('ACTIVE')

  useEffect(() => {
    let cancelled = false
    trackerApi
      .catalog(accessToken)
      .then((data) => {
        if (!cancelled) {
          setItems(data.filter((item) => item.type === type))
          setError('')
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, type, refreshToken])

  function replace(updated) {
    setItems((list) => list.map((item) => (item.id === updated.id ? updated : item)))
    onChange()
  }

  async function change(item, state) {
    setBusy(true)
    setError('')
    try {
      replace(await trackerApi.changeState(accessToken, item.id, state))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const visible = items?.filter((item) => item.state === filter)
  return (
    <div className="today-groups">
      <div className="tracker-tools">
        {Object.entries(states)
          .filter(([state]) => type === 'HABIT' || state !== 'PAUSED')
          .map(([state, name]) => (
            <button
              key={state}
              className="habit-action"
              aria-pressed={filter === state}
              onClick={() => setFilter(state)}
            >
              {name} · {items?.filter((i) => i.state === state).length ?? 0}
            </button>
          ))}
      </div>
      {error && (
        <p role="alert" className="tracker-error">
          {error}
        </p>
      )}
      {!items && !error && <p>Загрузка…</p>}
      {visible?.length === 0 && <p>Здесь пока пусто.</p>}
      {visible?.map((item) => (
        <section key={item.id} className="today-group tracker-plan">
          <strong>{item.name}</strong>
          <small>{plan(item)}</small>
          <div className="tracker-tools">
            <button className="habit-action" disabled={busy} onClick={() => setEdit(item)}>
              Изменить
            </button>
            {filter !== 'ACTIVE' && (
              <button
                className="habit-action"
                disabled={busy}
                onClick={() => change(item, 'ACTIVE')}
              >
                Возобновить
              </button>
            )}
            {filter === 'ACTIVE' && type === 'HABIT' && (
              <button
                className="habit-action"
                disabled={busy}
                onClick={() => change(item, 'PAUSED')}
              >
                Пауза
              </button>
            )}
            {filter !== 'ARCHIVED' && (
              <button
                className="habit-action"
                disabled={busy}
                onClick={() => change(item, 'ARCHIVED')}
              >
                В архив
              </button>
            )}
          </div>
          {type === 'HABIT' && filter === 'ACTIVE' && <Reminder item={item} onChange={onChange} />}
        </section>
      ))}
      {edit && (
        <HabitFormModal
          initial={edit}
          type={type}
          title="Изменить"
          onClose={() => setEdit(null)}
          onSubmit={async (values) => {
            replace(await trackerApi.update(accessToken, edit.id, values))
            setEdit(null)
          }}
        />
      )}
    </div>
  )
}

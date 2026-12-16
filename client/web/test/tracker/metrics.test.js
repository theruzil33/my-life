import { expect, it } from 'vitest'
import { habitMetrics, activityMetrics } from '../../src/tracker/metrics'
import { dueReminders, saveReminder } from '../../src/tracker/reminders'

const today = '2026-12-15'

it('считает интервалы между разными датами и все повторы', () => {
  expect(
    activityMetrics([
      { date: '2026-12-01', completed: true, quantity: 3 },
      { date: '2026-12-01', completed: true },
      { date: '2026-12-02', completed: false },
      { date: '2026-12-10', completed: true },
    ]),
  ).toEqual({ count: 5, interval: 9, last: '2026-12-10' })
})

it('сохраняет серию через выходные, паузу и незавершённое сегодня', () => {
  const days = [
    { date: '2026-12-04', completed: true },
    { date: '2026-12-14', completed: true },
    { date: today, completed: true },
    { date: today, completed: false },
  ]
  expect(habitMetrics(days, today)).toMatchObject({ streak: 2, best: 2, done: 2, total: 3 })
  expect(habitMetrics(days, '2026-12-16')).toMatchObject({ streak: 0, best: 2 })
})

it('различает выполненную, пропущенную и незавершённую неделю', () => {
  const days = Array.from({ length: 16 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10),
    weeklyGoal: 3,
    completed: [0, 2, 4, 7, 14].includes(i),
    quantity: 5,
  }))
  expect(habitMetrics(days, today)).toMatchObject({
    streak: 0,
    best: 1,
    total: 9,
    done: 5,
    week: { hits: 1, target: 3, met: false },
  })
  days[9].completed = days[11].completed = true
  expect(habitMetrics(days, today).streak).toBe(2)
})

it('напоминает один раз, исключает выполненное и разделяет пользователей', async () => {
  const now = new Date(2026, 11, 15, 13)
  await saveReminder('one', 7, '12:30')
  const habit = { id: 7, name: 'Чтение' }
  expect(dueReminders('two', [habit], now, today)).toEqual([])
  expect(dueReminders('one', [{ ...habit, completed: true }], now, today)).toEqual([])
  expect(dueReminders('one', [habit], now, today)).toEqual(['Чтение'])
  expect(dueReminders('one', [habit], now, today)).toEqual([])
})

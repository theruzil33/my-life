import { addDays, parseIsoDate } from './dates'

function distance(first, last) {
  return Math.round((Date.parse(last) - Date.parse(first)) / 86400000)
}

export function elapsed(date, today) {
  if (!date) return 'Нет отметок'
  const days = distance(date, today)
  return days === 0 ? 'Сегодня' : days === 1 ? 'Вчера' : days + ' дн. назад'
}

export function activityMetrics(days) {
  const facts = days.filter((day) => day.completed)
  const dates = [...new Set(facts.map((day) => day.date))].sort()
  const last = dates.at(-1)
  return {
    count: facts.reduce((n, day) => n + (day.quantity ?? 1), 0),
    last,
    interval:
      dates.length > 1
        ? Math.round((distance(dates[0], last) * 10) / (dates.length - 1)) / 10
        : null,
  }
}

export function monday(date) {
  return addDays(date, -((parseIsoDate(date).getDay() + 6) % 7))
}

// A scheduled day counts once, and only after every required part is complete.
export function habitMetrics(entries, today, to = today) {
  const dates = new Map()
  for (const entry of entries) {
    if (entry.extra) continue
    const day = dates.get(entry.date) ?? { date: entry.date, goal: entry.weeklyGoal, done: true }
    day.done &&= entry.completed
    dates.set(entry.date, day)
  }

  const periods = new Map()
  for (const day of dates.values()) {
    const key = day.goal ? monday(day.date) : day.date
    const id = (day.goal ? 'week' : 'day') + key
    const period = periods.get(id) ?? {
      start: key,
      end: day.goal ? addDays(key, 6) : key,
      days: 0,
      hits: 0,
    }
    period.days++
    period.hits += Number(day.done)
    period.goal = day.goal
    periods.set(id, period)
  }

  let streak = 0,
    best = 0,
    done = 0,
    total = 0,
    week = null
  let unit = null
  for (const p of periods.values()) {
    const weekly = Boolean(p.goal)
    const open = p.end >= today
    const available = p.days + (open && weekly ? Math.max(0, distance(today, p.end)) : 0)
    const target = Math.min(p.goal ?? 1, available)
    const met = p.hits >= target
    if (weekly && p.start === monday(today)) week = { hits: p.hits, target, met }
    // A report boundary must not turn a fragment of a week into a missed goal.
    if (weekly && p.end > to && to < today) continue
    const nextUnit = weekly ? 'нед.' : 'дн.'
    if (nextUnit !== unit) {
      streak = best = 0
      unit = nextUnit
    }
    done += Math.min(p.hits, target)
    total += target
    if (met) streak++
    else if (!open) streak = 0
    best = Math.max(best, streak)
  }
  return {
    done,
    total,
    streak,
    best,
    unit,
    week,
    percent: total ? Math.round((done / total) * 100) : null,
  }
}

function key(email, id) {
  return `tracker:${email}:reminder:${id}`
}

export function reminderTime(email, id) {
  try {
    return localStorage.getItem(key(email, id)) ?? ''
  } catch {
    return ''
  }
}

export async function saveReminder(email, id, time) {
  if (!time) {
    localStorage.removeItem(key(email, id))
    return
  }
  localStorage.setItem(key(email, id), time)
  if (window.Notification?.permission === 'default') {
    await window.Notification.requestPermission()
  }
}

export function dueReminders(email, habits, now, date) {
  const names = []
  for (const habit of habits) {
    if (habit.completed || habit.goalMet) continue
    const time = reminderTime(email, habit.id)
    const sentKey = key(email, habit.id) + ':sent'
    const stamp = date + time
    if (!time || time > now.toTimeString().slice(0, 5) || localStorage.getItem(sentKey) === stamp)
      continue
    try {
      localStorage.setItem(sentKey, stamp)
    } catch {
      continue
    }
    names.push(habit.name)
  }
  if (names.length && window.Notification?.permission === 'granted') {
    try {
      new window.Notification('Привычки и активности', { body: names.join(', ') })
    } catch {
      // Некоторые мобильные браузеры поддерживают только уведомления через service worker.
    }
  }
  return names
}

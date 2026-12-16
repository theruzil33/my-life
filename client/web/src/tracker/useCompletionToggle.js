import { useState } from 'react'
import { trackerApi } from '../api/trackerApi'

export function completionFor(activity, slot) {
  if (!slot) {
    return activity.completed
  }
  return activity.completions?.find((entry) => entry.timeOfDay === slot)?.completed ?? false
}

export function useCompletionToggle({ accessToken, date, setActivities, onChange }) {
  const [actionError, setActionError] = useState(null)
  const [pendingKeys, setPendingKeys] = useState([])

  function isPending(activity) {
    return pendingKeys.includes(activity.id)
  }

  function applyUpdate(updated) {
    setActivities((list) =>
      list?.map((item) =>
        item.id === updated.id && (!item.date || item.date === date)
          ? { ...item, ...updated }
          : item,
      ),
    )
    onChange?.()
  }

  async function toggleCompleted(activity, slot, increment = false) {
    const key = activity.id
    if (pendingKeys.includes(key)) {
      return
    }
    const fact = activity.details?.find((detail) => (detail.timeOfDay ?? null) === slot)
    if (
      !increment &&
      (fact?.note || fact?.quantity > 1) &&
      !window.confirm('Снять отметку вместе с количеством и комментарием?')
    )
      return
    setActionError(null)
    setPendingKeys((keys) => [...keys, key])
    try {
      const save = completionFor(activity, slot)
        ? trackerApi.unmarkCompleted
        : trackerApi.markCompleted
      const updated = increment
        ? await trackerApi.describe(accessToken, activity.id, date, slot, {
            quantity: (fact?.quantity ?? 1) + 1,
            note: fact?.note ?? '',
          })
        : slot
          ? await save(accessToken, activity.id, date, slot)
          : await save(accessToken, activity.id, date)
      applyUpdate({ id: activity.id, ...updated })
    } catch (error) {
      setActionError(error.message)
    } finally {
      setPendingKeys((keys) => keys.filter((item) => item !== key))
    }
  }

  return { actionError, setActionError, completionFor, isPending, toggleCompleted, applyUpdate }
}

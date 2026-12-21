export function byPosition(a, b) {
  const end = Number.MAX_SAFE_INTEGER
  return (a.collectionPosition ?? end) - (b.collectionPosition ?? end) || a.id - b.id
}

export function collectionStats(items) {
  const completed = items.filter((item) => item.status === 'COMPLETED').length
  const rated = items.filter((item) => item.rating != null)
  const average = rated.length
    ? (rated.reduce((sum, item) => sum + item.rating, 0) / rated.length).toLocaleString('ru', {
        maximumFractionDigits: 1,
      })
    : null
  const started = completed || items.some((item) => item.status === 'IN_PROGRESS')
  return {
    completed,
    average,
    percent: items.length ? Math.round(completed / items.length * 100) : 0,
    status: !items.length ? 'Пустая коллекция' : completed === items.length
      ? 'Завершено' : started ? 'В процессе' : 'Не начато',
  }
}

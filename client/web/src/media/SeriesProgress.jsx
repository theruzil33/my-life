import { useRef, useState } from 'react'

function SeasonRow({ index, episodes, isNext, disabled, onChange }) {
  const [open, setOpen] = useState(true)
  const next = episodes.indexOf('0')
  const watched = episodes.replaceAll('0', '').length
  const label = `Сезон ${index + 1}`

  function toggle(i) {
    onChange(episodes.slice(0, i) + (episodes[i] === '1' ? '0' : '1') + episodes.slice(i + 1))
  }

  return (
    <div className="season-row">
      <button type="button" className="season-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span> {label}
      </button>
      {open && (
        <div className="series-episodes">
          {Array.from(episodes, (flag, i) => (
            <button
              type="button"
              key={i}
              aria-label={`${label}, серия ${i + 1}`}
              aria-pressed={flag === '1'}
              aria-current={isNext && i === next ? 'step' : undefined}
              disabled={disabled}
              onClick={() => toggle(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
      <div className="season-count">
        {watched}/{episodes.length}
        <button
          type="button"
          className="finish-season"
          title={next === -1 ? 'Сезон просмотрен' : 'Отметить весь сезон просмотренным'}
          aria-label={next === -1 ? `${label} просмотрен` : `Отметить сезон ${index + 1} просмотренным`}
          disabled={disabled || next === -1}
          onClick={() => onChange('1'.repeat(episodes.length))}
        >
          ✓
        </button>
      </div>
    </div>
  )
}

export default function SeriesProgress({ seasons, disabled, onChange, compact }) {
  const next = seasons.findIndex((season) => season.includes('0'))
  const all = seasons.join('')
  const watched = all.replaceAll('0', '').length
  const topToggle = useRef(null)
  const [expanded, setExpanded] = useState(!compact && next !== -1)

  function updateSeason(index, episodes) {
    const updated = [...seasons]
    updated[index] = episodes
    onChange(updated)
  }

  return (
    <div className="series-progress">
      {compact && (
        <button
          type="button"
          ref={topToggle}
          className="series-disclosure"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Скрыть серии' : 'Показать серии'}
          <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
        </button>
      )}
      {expanded && (
        <div className="season-list">
          {seasons.map((episodes, index) => (
            <SeasonRow
              key={index}
              index={index}
              episodes={episodes}
              isNext={index === next}
              disabled={disabled}
              onChange={(value) => updateSeason(index, value)}
            />
          ))}
        </div>
      )}
      {(!compact || expanded) && (
        <>
          <div className="series-total">
            <progress value={watched} max={all.length} aria-label="Просмотрено серий" />
            <span>{watched} из {all.length} · {Math.round(watched / all.length * 100)}%</span>
          </div>
          <div className="series-footer">
            <span aria-live="polite">
              {next === -1
                ? 'Все серии просмотрены'
                : `Далее: сезон ${next + 1}, серия ${seasons[next].indexOf('0') + 1}`}
            </span>
            {!compact && (
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Свернуть сезоны' : 'Показать сезоны'}
              </button>
            )}
          </div>
          {compact && (
            <button
              type="button"
              className="series-disclosure"
              aria-expanded={expanded}
              onClick={() => {
                setExpanded(false)
                topToggle.current.focus()
              }}
            >
              Скрыть серии
              <span aria-hidden="true">▴</span>
            </button>
          )}
        </>
      )}
    </div>
  )
}

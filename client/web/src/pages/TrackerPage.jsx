import { Link } from 'react-router-dom'
import { useState } from 'react'
import TodayTab from '../tracker/TodayTab'
import HabitsTab from '../tracker/HabitsTab'
import TasksTab from '../tracker/TasksTab'
import StatisticsTab from '../tracker/StatisticsTab'
import ImportFormModal from '../tracker/ImportFormModal'

const TODAY_TAB = 'today'
const HABITS_TAB = 'habits'
const TASKS_TAB = 'tasks'
const STATISTICS_TAB = 'statistics'

const TAB_ORDER = [TODAY_TAB, HABITS_TAB, TASKS_TAB, STATISTICS_TAB]

const TAB_LABELS = {
  [TODAY_TAB]: 'Сегодня',
  [HABITS_TAB]: 'Привычки',
  [TASKS_TAB]: 'Активности',
  [STATISTICS_TAB]: 'Статистика',
}

export default function TrackerPage() {
  const [activeTab, setActiveTab] = useState(TODAY_TAB)
  const [openedTabs, setOpenedTabs] = useState({
    [TODAY_TAB]: true,
    [HABITS_TAB]: false,
    [TASKS_TAB]: false,
    [STATISTICS_TAB]: false,
  })
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [dataVersion, setDataVersion] = useState({})

  function selectTab(tab) {
    setActiveTab(tab)
    setOpenedTabs((tabs) => (tabs[tab] ? tabs : { ...tabs, [tab]: true }))
  }

  function refreshOthers(source) {
    setDataVersion((versions) =>
      Object.fromEntries(
        TAB_ORDER.map((tab) => [tab, (versions[tab] ?? 0) + (tab === source ? 0 : 1)]),
      ),
    )
  }

  return (
    <section className="tracker-page">
      <div className="tracker-header">
        <Link className="tracker-back" to="/">
          ← На главную
        </Link>
        <div className="tracker-header-row">
          <h1 className="tracker-title">Привычки и активности</h1>
          <button type="button" className="balance-edit" onClick={() => setIsImportModalOpen(true)}>
            Импорт
          </button>
        </div>
      </div>

      <div className="tracker-tabs" role="tablist" aria-label="Разделы трекера">
        {TAB_ORDER.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            className={activeTab === tab ? 'tracker-tab tracker-tab-active' : 'tracker-tab'}
            onClick={() => selectTab(tab)}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      {notice && (
        <p role="status">
          Напоминание · {notice}{' '}
          <button className="habit-action" onClick={() => setNotice('')}>
            Закрыть
          </button>
        </p>
      )}
      <div role="tabpanel" aria-label="Сегодня" hidden={activeTab !== TODAY_TAB}>
        <TodayTab
          onReminder={setNotice}
          refreshToken={dataVersion.today}
          onChange={() => refreshOthers(TODAY_TAB)}
        />
      </div>

      {openedTabs[HABITS_TAB] && (
        <div role="tabpanel" aria-label="Привычки" hidden={activeTab !== HABITS_TAB}>
          <HabitsTab refreshToken={dataVersion.habits} onChange={() => refreshOthers(HABITS_TAB)} />
        </div>
      )}

      {openedTabs[TASKS_TAB] && (
        <div role="tabpanel" aria-label="Активности" hidden={activeTab !== TASKS_TAB}>
          <TasksTab refreshToken={dataVersion.tasks} onChange={() => refreshOthers(TASKS_TAB)} />
        </div>
      )}

      {openedTabs[STATISTICS_TAB] && (
        <div role="tabpanel" aria-label="Статистика" hidden={activeTab !== STATISTICS_TAB}>
          <StatisticsTab refreshToken={dataVersion.statistics} />
        </div>
      )}

      {isImportModalOpen && (
        <ImportFormModal
          onClose={() => setIsImportModalOpen(false)}
          onImported={() => refreshOthers()}
        />
      )}
    </section>
  )
}

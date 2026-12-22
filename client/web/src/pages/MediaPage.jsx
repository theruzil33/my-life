import { useEffect, useState } from 'react'
import { mediaApi } from '../api/mediaApi'
import { useAuth } from '../auth/AuthContext'
import CollectionsTab from '../media/CollectionsTab'
import { Link } from 'react-router-dom'
import MediaTab from '../media/MediaTab'
import { DEFAULT_MEDIA_TYPE, MEDIA_TABS } from '../media/mediaOptions'

const tabs = [...MEDIA_TABS, { type: 'COLLECTIONS', label: 'Коллекции' }]

export default function MediaPage() {
  const { accessToken } = useAuth()
  const [collections, setCollections] = useState(null)
  const [collectionError, setCollectionError] = useState('')
  const [membershipVersions, setMembershipVersions] = useState({})
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let cancelled = false
    mediaApi.collections(accessToken).then((data) => {
      if (!cancelled) {
        setCollections(data)
        setCollectionError('')
      }
    }).catch((error) => {
      if (!cancelled) setCollectionError(error.message)
    })
    return () => { cancelled = true }
  }, [accessToken, retry])

  function saveCollection(saved) {
    setCollections((previous) => [...(previous ?? []).filter((c) => c.id !== saved.id), saved]
      .sort((a, b) => a.name.localeCompare(b.name, 'ru')))
  }

  const [activeTab, setActiveTab] = useState(DEFAULT_MEDIA_TYPE)
  const [openedTabs, setOpenedTabs] = useState(() =>
    Object.fromEntries(MEDIA_TABS.map((tab) => [tab.type, tab.type === DEFAULT_MEDIA_TYPE])),
  )

  function selectTab(type) {
    setActiveTab(type)
    setOpenedTabs((tabs) => (tabs[type] ? tabs : { ...tabs, [type]: true }))
  }

  return (
    <section className="tracker-page media-page">
      <div className="tracker-header">
        <Link className="tracker-back" to="/">
          ← На главную
        </Link>
        <div className="tracker-header-row">
          <h1 className="tracker-title">Медиатека</h1>
        </div>
      </div>

      <div className="tracker-tabs" role="tablist" aria-label="Разделы медиатеки">
        {tabs.map((tab) => (
          <button
            key={tab.type}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.type}
            className={activeTab === tab.type ? 'tracker-tab tracker-tab-active' : 'tracker-tab'}
            onClick={() => selectTab(tab.type)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {collectionError && (
        <div role="alert">
          {collectionError}
          <button className="habit-action" onClick={() => setRetry(retry + 1)}>Обновить коллекции</button>
        </div>
      )}
      {!collections && !collectionError && <p>Загрузка коллекций…</p>}
      {activeTab === 'COLLECTIONS' && collections && (
        <div role="tabpanel" aria-label="Коллекции">
          <CollectionsTab token={accessToken} collections={collections} onSave={saveCollection}
            onMembershipChange={(chosen) => {
              setMembershipVersions((versions) => {
                const next = { ...versions }
                for (const type of new Set(chosen.map((item) => item.type))) {
                  next[type] = (next[type] ?? 0) + 1
                }
                return next
              })
            }}
            onRemove={(id) => setCollections((previous) => previous.filter((c) => c.id !== id))} />
        </div>
      )}

      {MEDIA_TABS.map((tab) =>
        openedTabs[tab.type] ? (
          <div
            key={tab.type}
            role="tabpanel"
            aria-label={tab.label}
            hidden={activeTab !== tab.type}
          >
            <MediaTab
              collections={collections ?? []}
              onCollectionCreated={saveCollection}
              membershipVersion={membershipVersions[tab.type]}
              type={tab.type}
              onMove={(destination) => {
                setOpenedTabs((tabs) => ({ ...tabs, [destination]: false }))
              }}
              addLabel={tab.addLabel}
              emptyMessage={tab.emptyMessage}
              modalTitle={tab.modalTitle}
              editTitle={tab.editTitle}
            />
          </div>
        ) : null,
      )}
    </section>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, PanelLeft, RotateCcw, Settings as SettingsIcon, Trash } from 'lucide-react'
import { runStatus, type AgentInfo, type AgentQuota, type Run, type RunSummary, type Settings, type StartRunInput } from '../../shared/types'
import { Composer } from './components/Composer'
import { RunView } from './components/RunView'
import { SettingsSheet } from './components/SettingsSheet'
import { Sidebar } from './components/Sidebar'
import { lens } from './glass'
import { api, errorMessage } from './lib'

/** Whether the sidebar is hidden, remembered on this Mac. */
const SIDEBAR_KEY = 'consensus.sidebar.hidden'
/** Whether the minimal view is on, remembered on this Mac. */
const MINIMAL_KEY = 'consensus.minimal'

type View = { kind: 'new'; draft: string; key: number } | { kind: 'run'; id: string }

export default function App() {
  const [agents, setAgents] = useState<AgentInfo[] | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [quotas, setQuotas] = useState<AgentQuota[]>([])
  const [view, setView] = useState<View>({ kind: 'new', draft: '', key: 0 })
  const [run, setRun] = useState<Run | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sidebarHidden, setSidebarHidden] = useState(() => localStorage.getItem(SIDEBAR_KEY) === '1')
  useEffect(() => localStorage.setItem(SIDEBAR_KEY, sidebarHidden ? '1' : '0'), [sidebarHidden])
  // The minimal view hides what sits at the right of each header until the pointer reaches it (styles.css).
  const [minimal, setMinimal] = useState(() => localStorage.getItem(MINIMAL_KEY) === '1')
  useEffect(() => localStorage.setItem(MINIMAL_KEY, minimal ? '1' : '0'), [minimal])
  // ⌘B shows or hides the sidebar. Terminals keep the key for themselves (Ctrl+B is theirs anyway).
  // ⇧⌘M switches the minimal view.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarHidden((v) => !v)
      }
      if (e.metaKey && !e.ctrlKey && !e.altKey && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        setMinimal((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const viewRef = useRef(view)
  viewRef.current = view
  // A new view starts at the top. The toolbar names the panel only once its headline has scrolled away.
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const viewKey = view.kind === 'run' ? view.id : `new-${view.key}`
  useEffect(() => {
    contentRef.current?.scrollTo(0, 0)
    setScrolled(false)
  }, [viewKey])

  const refreshQuotas = useCallback((refresh = false) => {
    api
      .getQuotas(refresh)
      .then(setQuotas)
      .catch(() => {})
  }, [])

  const refreshRuns = useCallback(() => {
    api.listRuns().then(setRuns).catch((err) => setError(errorMessage(err)))
    // A panel that just finished has used some quota.
    refreshQuotas()
  }, [refreshQuotas])

  // Plan usage: on launch, when the window comes back to the front, and every 5 minutes.
  useEffect(() => {
    refreshQuotas()
    const onFocus = () => refreshQuotas()
    window.addEventListener('focus', onFocus)
    const timer = setInterval(() => refreshQuotas(), 5 * 60_000)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [refreshQuotas])

  const newPanel = useCallback((draft = '') => {
    setRun(null)
    setView((v) => ({ kind: 'new', draft, key: (v.kind === 'new' ? v.key : 0) + 1 }))
  }, [])

  useEffect(() => {
    Promise.all([api.detectAgents(), api.getSettings()])
      .then(([detected, loaded]) => {
        setAgents(detected)
        setSettings(loaded)
      })
      .catch((err) => setError(errorMessage(err)))
    refreshRuns()

    const offUpdate = api.onRunUpdate((updated) => {
      const current = viewRef.current
      if (current.kind === 'run' && current.id === updated.id) setRun(updated)
    })
    const offRuns = api.onRunsChanged(refreshRuns)
    const offMenu = api.onMenu((action) => {
      if (action === 'new') newPanel()
      if (action === 'settings') setSettingsOpen(true)
    })
    return () => {
      offUpdate()
      offRuns()
      offMenu()
    }
  }, [refreshRuns, newPanel])

  const openRun = useCallback((id: string) => {
    setView({ kind: 'run', id })
    setRun(null)
    api
      .getRun(id)
      .then((loaded) => {
        if (viewRef.current.kind === 'run' && viewRef.current.id === id) setRun(loaded)
      })
      .catch((err) => setError(errorMessage(err)))
  }, [])

  const startRun = useCallback(
    async (input: StartRunInput) => {
      const started = await api.startRun(input)
      setView({ kind: 'run', id: started.id })
      setRun(started)
      refreshRuns()
    },
    [refreshRuns]
  )

  /** Delete the open panel, or any panel from the history list. */
  const deleteRun = useCallback(
    async (id?: string) => {
      const target = id ?? run?.id
      if (!target) return
      if (!window.confirm('Delete this panel and its answers? This cannot be undone.')) return
      try {
        await api.deleteRun(target)
        if (view.kind === 'run' && view.id === target) newPanel()
        refreshRuns()
      } catch (err) {
        setError(errorMessage(err))
      }
    },
    [run, view, newPanel, refreshRuns]
  )

  const ready = agents && settings
  const runLive = run ? runStatus(run) === 'running' : false

  return (
    <div className={`app ${sidebarHidden ? 'sidebar-hidden' : ''} ${minimal ? 'minimal' : ''}`}>
      {!sidebarHidden && (
        <Sidebar
          onHide={() => setSidebarHidden(true)}
          runs={runs}
          activeId={view.kind === 'run' ? view.id : null}
          agents={agents ?? []}
          quotas={quotas}
          onSelect={openRun}
          onDelete={(id) => void deleteRun(id)}
          onNew={() => newPanel()}
          onSettings={() => setSettingsOpen(true)}
        />
      )}

      <main className="main">
        <header className={`toolbar drag ${scrolled ? 'scrolled' : ''}`}>
          {sidebarHidden && (
            <button
              className="icon-btn no-drag"
              ref={lens}
              title="Show the sidebar (⌘B)"
              aria-label="Show the sidebar"
              onClick={() => setSidebarHidden(false)}
            >
              <PanelLeft size={16} />
            </button>
          )}
          <div className="toolbar-title" ref={lens}>
            {view.kind === 'run' ? (run?.question ?? '') : ''}
          </div>
          <div className="toolbar-actions no-drag" ref={lens}>
            {run && (
              <>
                <button className="btn ghost small" onClick={() => newPanel(run.question)} title="Start a new panel with this question">
                  <RotateCcw size={13} /> Ask again
                </button>
                <button
                  className="icon-btn"
                  onClick={() => void deleteRun()}
                  disabled={runLive}
                  title={runLive ? 'Stop the run before deleting it' : 'Delete this panel'}
                >
                  <Trash size={15} />
                </button>
              </>
            )}
            <button className="icon-btn" onClick={() => setSettingsOpen(true)} title="Settings (⌘,)">
              <SettingsIcon size={15} />
            </button>
            <button
              className={`icon-btn minimal-toggle ${minimal ? 'on' : ''}`}
              aria-pressed={minimal}
              aria-label="Minimal view"
              title={
                minimal
                  ? 'Minimal view is on: statuses, timers and buttons appear when you point at a header. Click to show them all the time (⇧⌘M)'
                  : 'Minimal view: hide statuses, timers and buttons until you point at a header (⇧⌘M)'
              }
              onClick={() => setMinimal((v) => !v)}
            >
              {minimal ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </header>

        {error && (
          <div className="banner-error" onClick={() => setError(null)}>
            {error} <span className="muted">(click to dismiss)</span>
          </div>
        )}

        <div className="content" ref={contentRef} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 64)}>
          {!ready ? (
            <div className="loading">Looking for agent CLIs…</div>
          ) : view.kind === 'new' ? (
            <Composer
              key={view.key}
              agents={agents}
              settings={settings}
              draft={view.draft}
              onStart={startRun}
              onSettingsChange={(next) => {
                setSettings(next)
                void api.saveSettings(next).then(setSettings)
              }}
            />
          ) : run ? (
            <RunView run={run} agents={agents} />
          ) : (
            <div className="loading">Loading…</div>
          )}
        </div>
      </main>

      {settingsOpen && settings && agents && (
        <SettingsSheet
          settings={settings}
          agents={agents}
          onClose={() => setSettingsOpen(false)}
          onSaved={(saved, detected) => {
            setSettings(saved)
            setAgents(detected)
            setSettingsOpen(false)
          }}
        />
      )}
    </div>
  )
}

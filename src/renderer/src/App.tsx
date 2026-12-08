import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCcw, Settings as SettingsIcon, Trash } from 'lucide-react'
import { runStatus, type AgentInfo, type AgentQuota, type Run, type RunSummary, type Settings, type StartRunInput } from '../../shared/types'
import { Composer } from './components/Composer'
import { RunView } from './components/RunView'
import { SettingsSheet } from './components/SettingsSheet'
import { Sidebar } from './components/Sidebar'
import { api, errorMessage } from './lib'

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
  const viewRef = useRef(view)
  viewRef.current = view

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

  const deleteRun = useCallback(async () => {
    if (!run) return
    if (!window.confirm('Delete this panel and its answers? This cannot be undone.')) return
    try {
      await api.deleteRun(run.id)
      newPanel()
      refreshRuns()
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [run, newPanel, refreshRuns])

  const ready = agents && settings
  const runLive = run ? runStatus(run) === 'running' : false

  return (
    <div className="app">
      <Sidebar
        runs={runs}
        activeId={view.kind === 'run' ? view.id : null}
        agents={agents ?? []}
        quotas={quotas}
        onSelect={openRun}
        onNew={() => newPanel()}
        onSettings={() => setSettingsOpen(true)}
      />

      <main className="main">
        <header className="toolbar drag">
          <div className="toolbar-title">{view.kind === 'run' ? (run?.question ?? '') : 'New panel'}</div>
          <div className="toolbar-actions no-drag">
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
          </div>
        </header>

        {error && (
          <div className="banner-error" onClick={() => setError(null)}>
            {error} <span className="muted">(click to dismiss)</span>
          </div>
        )}

        <div className="content">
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

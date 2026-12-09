import { useEffect, useState } from 'react'
import { Brain, ChevronsDownUp, ChevronsUpDown, FolderOpen, Globe, Hand, SquareTerminal, X } from 'lucide-react'
import { runStatus, type AgentInfo, type Run } from '../../../shared/types'
import { totalUsage } from '../../../shared/usage'
import { api, seatInfo, timeAgo, useNow } from '../lib'
import { AdminPanel } from './AdminPanel'
import { AgentPane } from './AgentPane'
import { usageDetails, usageLabel } from './Usage'

export function RunView({ run, agents }: { run: Run; agents: AgentInfo[] }) {
  const live = runStatus(run) === 'running'
  const now = useNow(live)
  const terminalMode = run.mode === 'terminal'
  const labelOf = new Map<string, string>()
  for (const [label, seatId] of Object.entries(run.labels)) labelOf.set(seatId, label)
  const openTerminals = terminalMode
    ? [...run.panel.map((id) => run.agents[id]), run.admin].filter((a) => a?.terminal?.alive).length
    : 0

  // Panes fold away once the panel has finished, so the summary comes first. A pane you
  // opened or closed yourself stays that way, and one that waits for you is always open.
  const [manual, setManual] = useState<Record<string, boolean>>({})
  useEffect(() => setManual({}), [run.id])
  const waitsForYou = (seatId: string) => !!run.agents[seatId]?.terminal?.alive && !!run.agents[seatId]?.attention
  const isCollapsed = (seatId: string) =>
    !waitsForYou(seatId) && (manual[seatId] ?? (!live && run.agents[seatId]?.status === 'done'))
  const allCollapsed = run.panel.every(isCollapsed)
  const setAll = (collapsed: boolean) => setManual(Object.fromEntries(run.panel.map((id) => [id, collapsed])))
  const waiting = [
    ...run.panel.filter(waitsForYou).map((id) => ({ key: id, name: seatInfo(run, id).full, what: run.agents[id]!.attention! })),
    ...(run.admin?.terminal?.alive && run.admin.attention
      ? [{ key: 'admin', name: 'The administrator', what: run.admin.attention }]
      : [])
  ]
  const showPane = (key: string) =>
    document.querySelector(key === 'admin' ? '.admin' : `#pane-${CSS.escape(key)}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  // The question is the page's headline; a long prompt is set smaller.
  const questionLength = run.question.trim().length
  const questionSize = questionLength > 420 ? 'long' : questionLength > 150 ? 'medium' : ''
  const answered = run.panel.filter((id) => run.agents[id]?.status === 'done').length
  // What the panel's agents used together. The administrator's tokens are on its own header.
  const panelUsage = totalUsage(...run.panel.map((id) => run.agents[id]?.usage))

  return (
    <div className="run-view">
      <header className="run-head">
        <h1 className={`question-text ${questionSize}`}>{run.question}</h1>
        <div className="question-meta">
          <span className="meta-chip">
            {run.research ? <Globe size={12} /> : <Brain size={12} />}
            {run.research ? 'Research mode' : 'Knowledge mode'}
          </span>
          {terminalMode && (
            <span className="meta-chip" title="Each agent runs in its own interactive terminal">
              <SquareTerminal size={12} />
              In terminals
            </span>
          )}
          {run.folder && (
            <span className="meta-chip" title={`The agents ran in ${run.folder} and could read its files`}>
              <FolderOpen size={12} />
              {run.folder.split('/').filter(Boolean).pop()}
            </span>
          )}
          <span className="meta-chip">{timeAgo(run.createdAt, Date.now())}</span>
        </div>
      </header>

      {waiting.length > 0 && (
        <div className="attention-banner" role="alert">
          <Hand size={15} />
          <div className="attention-list">
            <strong>
              {waiting.length === 1 ? 'An agent is waiting for you' : `${waiting.length} agents are waiting for you`}
            </strong>
            {waiting.map((w) => (
              <button key={w.key} className="attention-item" title="Go to its terminal and answer there" onClick={() => showPane(w.key)}>
                {w.name}: {w.what}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="section-head">
        <h2>Panel</h2>
        <span className="section-note">
          {answered} of {run.panel.length} answered
          {panelUsage && (
            <span className="usage-total" title={usageDetails(panelUsage, null)}>
              {usageLabel(panelUsage)}
            </span>
          )}
        </span>
        <span className="spacer" />
        {openTerminals > 0 && !live && (
          <button
            className="btn ghost small"
            title="End the agents' sessions. Their answers stay here, and each conversation can be reopened."
            onClick={() => void api.endSessions(run.id)}
          >
            <X size={13} />
            Close {openTerminals} terminal{openTerminals === 1 ? '' : 's'}
          </button>
        )}
        <button
          className="btn ghost small"
          title={allCollapsed ? "Show every agent's pane" : "Fold every agent's pane down to its header"}
          onClick={() => setAll(!allCollapsed)}
        >
          {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </button>
      </div>

      <div className={`panes ${terminalMode ? 'panes-terminal' : ''} ${allCollapsed ? 'all-collapsed' : ''}`}>
        {run.panel.map((seatId) => (
          <AgentPane
            key={seatId}
            run={run}
            seatId={seatId}
            label={labelOf.get(seatId)}
            now={now}
            collapsed={isCollapsed(seatId)}
            onToggle={() => setManual((m) => ({ ...m, [seatId]: !isCollapsed(seatId) }))}
          />
        ))}
      </div>

      <AdminPanel run={run} agents={agents} now={now} />
    </div>
  )
}

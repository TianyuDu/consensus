import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, CircleQuestionMark, LoaderCircle, PanelLeftClose, Settings as SettingsIcon, SquarePen, Trash } from 'lucide-react'
import type { AgentInfo, AgentQuota, RunSummary } from '../../../shared/types'
import { AGENT_META, timeAgo, useNow } from '../lib'
import { Logo } from './Logo'

interface Props {
  runs: RunSummary[]
  activeId: string | null
  agents: AgentInfo[]
  quotas: AgentQuota[]
  onSelect(id: string): void
  onDelete(id: string): void
  onNew(): void
  onSettings(): void
  onHide(): void
}

/** Whether the History list is folded, remembered on this Mac. */
const HISTORY_KEY = 'consensus.sidebar.historyHidden'

function untilText(ts: number, now: number): string {
  const ms = ts - now
  if (ms <= 0) return 'now'
  const h = Math.floor(ms / 3_600_000)
  const m = Math.round((ms % 3_600_000) / 60_000)
  if (h >= 24) return `in ${Math.floor(h / 24)}d ${h % 24}h`
  return h > 0 ? `in ${h}h ${m}m` : `in ${m}m`
}

/** Plan usage under an agent: up to two compact bars, details in the tooltip. */
function QuotaBars({ quota, now }: { quota: AgentQuota | undefined; now: number }) {
  if (!quota) return null
  // A window whose reset time has passed is back to zero.
  const windows = quota.windows.map((w) => (w.resetsAt && w.resetsAt < now ? { ...w, usedPercent: 0 } : w))
  const tooltip = [
    quota.plan ? `Plan: ${quota.plan}` : null,
    ...windows.map((w) => `${w.label}: ${Math.round(w.usedPercent)}% used${w.resetsAt ? `, resets ${untilText(w.resetsAt, now)}` : ''}`),
    quota.note,
    quota.asOf ? `As of ${timeAgo(quota.asOf, now)} · from ${quota.source}` : `From ${quota.source}`
  ]
    .filter(Boolean)
    .join('\n')
  if (windows.length === 0) {
    return (
      <div className="quota quota-empty" title={tooltip}>
        {quota.note ? 'Usage: not reported yet' : ''}
      </div>
    )
  }
  return (
    <div className="quota" title={tooltip}>
      {windows.slice(0, 2).map((w) => (
        <span key={w.label} className="quota-window">
          <span className="quota-label">{w.label}</span>
          <span className="quota-track">
            <span
              className={`quota-fill ${w.usedPercent >= 90 ? 'high' : w.usedPercent >= 70 ? 'mid' : ''}`}
              style={{ width: `${Math.max(2, w.usedPercent)}%` }}
            />
          </span>
          <span className="quota-pct">{Math.round(w.usedPercent)}%</span>
        </span>
      ))}
    </div>
  )
}

export function Sidebar({ runs, activeId, agents, quotas, onSelect, onDelete, onNew, onSettings, onHide }: Props) {
  const now = useNow(true, 60_000)
  const [historyHidden, setHistoryHidden] = useState(() => localStorage.getItem(HISTORY_KEY) === '1')
  useEffect(() => localStorage.setItem(HISTORY_KEY, historyHidden ? '1' : '0'), [historyHidden])
  return (
    <aside className="sidebar">
      <div className="sidebar-top drag">
        <button className="icon-btn no-drag" title="Hide the sidebar (⌘B)" aria-label="Hide the sidebar" onClick={onHide}>
          <PanelLeftClose size={16} />
        </button>
        <button className="icon-btn no-drag" title="New panel (⌘N)" onClick={onNew}>
          <SquarePen size={16} />
        </button>
      </div>

      <div className="brand">
        <Logo size={26} />
        <div>
          <div className="brand-name">Consensus</div>
          <div className="brand-sub">A panel of AI agents</div>
        </div>
      </div>

      <button className={`new-panel ${activeId === null ? 'active' : ''}`} onClick={onNew}>
        <SquarePen size={14} /> New panel
        <kbd>⌘N</kbd>
      </button>

      <button
        className="sidebar-label sidebar-fold"
        aria-expanded={!historyHidden}
        title={historyHidden ? 'Show the history' : 'Hide the history'}
        onClick={() => setHistoryHidden((v) => !v)}
      >
        {historyHidden ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        History
        {historyHidden && runs.length > 0 && <span className="sidebar-count">{runs.length}</span>}
      </button>
      <nav className="history" hidden={historyHidden}>
        {runs.length === 0 && <p className="history-empty">Your panels will show up here.</p>}
        {runs.map((run) => (
          <div key={run.id} className="history-row">
            <button
              className={`history-item ${run.id === activeId ? 'active' : ''}`}
              onClick={() => onSelect(run.id)}
              title={run.question}
            >
              <span className="history-q">{run.question}</span>
              <span className="history-meta">
                <span className="history-dots">
                  {run.panel.map((id) => (
                    <span key={id} className="agent-dot" style={{ background: AGENT_META[id].color }} />
                  ))}
                </span>
                <span>{timeAgo(run.createdAt, now)}</span>
                {run.status === 'running' && <LoaderCircle size={11} className="spin" />}
                {run.status === 'error' && <span className="status-dot error" title="Did not finish" />}
              </span>
            </button>
            <button
              className="history-delete"
              title="Delete this panel"
              aria-label="Delete this panel"
              onClick={() => onDelete(run.id)}
            >
              <Trash size={12} />
            </button>
          </div>
        ))}
      </nav>
      {historyHidden && <div className="spacer" />}

      <div className="sidebar-footer">
        <div className="sidebar-label">Agents</div>
        <ul className="agent-list">
          {agents.map((agent) => {
            const quota = agent.installed ? quotas.find((q) => q.agent === agent.id) : undefined
            return (
            <li key={agent.id} className={agent.installed ? '' : 'missing'}>
              <div className="agent-list-row" title={agent.path ?? `${agent.bin} not found`}>
                <span className="agent-dot" style={{ background: AGENT_META[agent.id].color }} />
                <span className="agent-list-name">{agent.name}</span>
                {agent.installed && agent.update && (
                  <span
                    className="update-tag"
                    title={`Version ${agent.update.version} of ${agent.name} is available. Consensus can't update it for you: open a terminal and run\n${agent.update.command}`}
                  >
                    Update available
                    <CircleQuestionMark size={11} />
                  </span>
                )}
                <span className="agent-list-version">{agent.installed ? agent.version ?? 'installed' : 'not installed'}</span>
              </div>
              {/* Who the CLI is signed in as, as the CLI itself reports it. */}
              {quota?.account && (
                <div className="agent-account" title={`${agent.name} is signed in as ${quota.account}`}>
                  {quota.account}
                </div>
              )}
              {agent.installed && <QuotaBars quota={quota} now={now} />}
            </li>
            )
          })}
        </ul>
        <button className="settings-btn" onClick={onSettings}>
          <SettingsIcon size={14} /> Settings
          <kbd>⌘,</kbd>
        </button>
      </div>
    </aside>
  )
}

import { useEffect, useState, type CSSProperties } from 'react'
import { CircleStop, ClipboardList, Hand, Lightbulb, RefreshCw, Split, Sparkles, SquareTerminal } from 'lucide-react'
import { seatDetail, type AgentId, type AgentInfo, type Run } from '../../../shared/types'
import { AGENT_META, api, elapsed, errorMessage, seatInfo } from '../lib'
import { Consensus } from './Consensus'
import { Estimates } from './Estimates'
import { Markdown } from './Markdown'
import { Matrix } from './Matrix'
import { StatusPill, Thinking } from './StatusPill'
import { TerminalView } from './TerminalView'
import { UsageNote } from './Usage'

type Tab = 'overview' | 'disagreements' | 'raw'

/** The administrator only sees "Panelist A"; the user sees which model that was. */
function deanonymize(text: string, run: Run): string {
  const labels = run.labels
  const name = (label: string) => (labels[label] ? seatInfo(run, labels[label]).full : `Panelist ${label}`)
  return (
    text
      // "Panelists A, B and C" -> "Claude Code, Codex and Gemini"
      .replace(/\bPanelists ([A-Z](?:(?:,\s*|,?\s+and\s+|\s*&\s*)[A-Z])+)\b/g, (_m, list: string) =>
        list.replace(/\b([A-Z])\b/g, (_l, label: string) => name(label))
      )
      // "Panelist A" -> "Claude Code"
      .replace(/\bPanelist ([A-Z])\b/g, (match, label: string) => (labels[label] ? name(label) : match))
  )
}

interface Props {
  run: Run
  agents: AgentInfo[]
  now: number
}

export function AdminPanel({ run, agents, now }: Props) {
  const admin = run.admin
  const [tab, setTab] = useState<Tab>('overview')
  const [rerunWith, setRerunWith] = useState<AgentId>(run.adminAgent)
  const [actionError, setActionError] = useState<string | null>(null)
  const [showTerminal, setShowTerminal] = useState(false)
  useEffect(() => setRerunWith(run.adminAgent), [run.id, run.adminAgent])
  useEffect(() => setTab('overview'), [run.id])
  useEffect(() => setShowTerminal(false), [run.id])

  const meta = AGENT_META[run.adminAgent]
  const adminDetail = seatDetail({ agent: run.adminAgent, model: run.adminModel ?? '', effort: run.adminEffort ?? '' })
  const panelLive = run.panel.filter((id) => {
    const status = run.agents[id]?.status
    return status === 'running' || status === 'queued'
  })
  const answered = run.panel.filter((id) => run.agents[id]?.status === 'done')
  const adminLive = admin?.status === 'running' || admin?.status === 'queued'
  const installed = agents.filter((a) => a.installed)
  const time = admin ? elapsed(admin.startedAt, admin.endedAt, now) : null
  const report = admin?.report ?? null
  const estimates = report?.estimates ?? []
  // Terminal mode: the administrator is a real CLI session too.
  const adminTerminal = run.mode === 'terminal' ? (admin?.terminal ?? null) : null
  const terminal = adminTerminal && (
    <div className="admin-terminal">
      <TerminalView id={adminTerminal.id} />
    </div>
  )

  const act = async (fn: () => Promise<void>) => {
    setActionError(null)
    try {
      await fn()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  let status
  if (!admin) {
    status = panelLive.length ? <StatusPill status="queued" label="Waiting for the panel" /> : null
  } else if (adminLive) {
    status = <StatusPill status="running" label="Collecting feedback" />
  } else {
    status = <StatusPill status={admin.status} />
  }

  return (
    <section className="admin" style={{ '--agent': meta.color } as CSSProperties}>
      <header className="admin-head">
        <div className="admin-title">
          <span className="admin-icon" aria-hidden>
            <ClipboardList size={16} />
          </span>
          <div>
            <div className="admin-name">Administrator</div>
            <div
              className="admin-sub"
              title="The administrator reads every answer without knowing which model wrote it, then writes the summary and the matrix"
            >
              <span className="agent-dot" /> {meta.name}
              {adminDetail && <span className="mono">{adminDetail}</span>}
              <UsageNote usage={admin?.usage} who={meta.name} className="admin-usage" />
              {!report && <span className="admin-role">reads every answer without knowing which model wrote it, then writes the summary and the matrix</span>}
            </div>
          </div>
        </div>
        <span className="spacer" />
        {adminTerminal?.alive && admin?.attention && (
          <span className="pill pill-attention" title="Answer it in the administrator's terminal">
            <Hand size={12} /> {admin.attention}
          </span>
        )}
        {status}
        {time && <span className="timer">{time}</span>}
        {adminTerminal && report && (
          <button
            className={`icon-btn ${showTerminal ? 'on' : ''}`}
            title={showTerminal ? "Hide the administrator's terminal" : "Show the administrator's terminal"}
            onClick={() => setShowTerminal((v) => !v)}
          >
            <SquareTerminal size={15} />
          </button>
        )}

        {!admin && panelLive.length > 0 && (
          <button
            className="btn small"
            disabled={answered.length === 0}
            title={answered.length === 0 ? 'Wait until at least one agent has answered' : 'Stop the agents still running and summarize the answers so far'}
            onClick={() => void act(() => api.summarizeNow(run.id))}
          >
            <Sparkles size={13} /> Summarize now
          </button>
        )}
        {adminLive && (
          <button className="icon-btn" title="Stop the administrator" onClick={() => void act(() => api.stopAgent(run.id, 'admin'))}>
            <CircleStop size={15} />
          </button>
        )}
        {admin && !adminLive && panelLive.length === 0 && (
          <div className="rerun">
            <select value={rerunWith} onChange={(e) => setRerunWith(e.target.value as AgentId)} title="Administrator">
              {installed.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button
              className="btn small"
              onClick={() =>
                void act(() =>
                  api.rerunAdmin(
                    run.id,
                    // Same CLI: keep its model and effort. Another CLI: its defaults.
                    rerunWith === run.adminAgent
                      ? { agent: rerunWith, model: run.adminModel ?? '', effort: run.adminEffort ?? '' }
                      : { agent: rerunWith, model: '', effort: '' }
                  )
                )
              }
            >
              <RefreshCw size={13} /> Run again
            </button>
          </div>
        )}
      </header>

      {actionError && <div className="error-box">{actionError}</div>}

      {!admin && (
        <div className="admin-waiting">
          <div className="progress">
            <div className="progress-bar" style={{ width: `${(100 * (run.panel.length - panelLive.length)) / run.panel.length}%` }} />
          </div>
          <p className="muted">
            {panelLive.length
              ? `${run.panel.length - panelLive.length} of ${run.panel.length} agents finished. The administrator starts once every agent is done, or when you click Summarize now.`
              : 'No agent finished with an answer.'}
          </p>
        </div>
      )}

      {admin && adminLive && (
        <div className="admin-body">
          {terminal ? (
            <>
              <p className="muted admin-note">
                Reading {admin.panelists.length} answer{admin.panelists.length === 1 ? '' : 's'} in its own terminal. The summary and
                matrix appear here when it replies.
              </p>
              {terminal}
            </>
          ) : (
            <Thinking
              label={`Reading ${admin.panelists.length} answer${admin.panelists.length === 1 ? '' : 's'}, merging overlapping points and building the matrix…`}
            />
          )}
        </div>
      )}

      {admin && !adminLive && !report && (
        <div className="admin-body">
          {admin.error && <div className="error-box">{admin.error}</div>}
          {terminal}
          {admin.text && (
            <details className="raw">
              <summary>Raw output</summary>
              <pre>{admin.text}</pre>
            </details>
          )}
        </div>
      )}

      {admin && report && (
        <div className="admin-body">
          {showTerminal && terminal}
          <div className="segmented">
            <button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>
              Summary &amp; matrix
            </button>
            <button className={tab === 'disagreements' ? 'on' : ''} onClick={() => setTab('disagreements')}>
              Disagreements{report.disagreements.length ? ` (${report.disagreements.length})` : ''}
            </button>
            <button className={tab === 'raw' ? 'on' : ''} onClick={() => setTab('raw')}>
              Raw
            </button>
          </div>

          {/* The report opens with how far the models agree. */}
          {tab === 'overview' && (
            <Consensus report={report} panelists={admin.panelists} reason={deanonymize(report.consensus?.reason ?? '', run)} />
          )}

          {/* On a wide window the summary sits beside the data; otherwise above it. */}
          {tab === 'overview' && (
            <div className={`report ${report.summary_markdown ? '' : 'no-text'}`}>
              {report.summary_markdown && (
                <div className="summary report-text">
                  <Markdown text={deanonymize(report.summary_markdown, run)} />
                </div>
              )}
              <div className="report-data">
                {estimates.length > 0 && (
                  <>
                    <h3 className="section-title">Estimates</h3>
                    <Estimates estimates={estimates} run={run} panelists={admin.panelists} />
                  </>
                )}
                {(report.factors.length > 0 || estimates.length === 0) && (
                  <>
                    <h3 className="section-title">Factor × model matrix</h3>
                    <Matrix report={report} run={run} panelists={admin.panelists} />
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'disagreements' && (
            <div className="insights">
              <h3 className="section-title">
                <Split size={14} /> Where the models disagree
              </h3>
              {report.disagreements.length === 0 ? (
                <p className="muted">No real disagreements found.</p>
              ) : (
                <ul className="cards">
                  {report.disagreements.map((d, i) => (
                    <li key={i}>
                      <strong>{deanonymize(d.topic, run)}</strong>
                      <span>{deanonymize(d.detail, run)}</span>
                    </li>
                  ))}
                </ul>
              )}

              <h3 className="section-title">
                <Sparkles size={14} /> Raised by only one model
              </h3>
              {report.unique_insights.length === 0 ? (
                <p className="muted">Every point was raised by more than one model.</p>
              ) : (
                <ul className="cards">
                  {report.unique_insights.map((u, i) => {
                    const seatId = run.labels[u.panelist]
                    const info = seatId ? seatInfo(run, seatId) : null
                    return (
                      <li key={i}>
                        <strong>
                          {info && <span className="agent-dot" style={{ background: info.color }} />}
                          {info ? info.full : `Panelist ${u.panelist}`}
                        </strong>
                        <span>{deanonymize(u.point, run)}</span>
                      </li>
                    )
                  })}
                </ul>
              )}

              {report.admin_additions.length > 0 && (
                <>
                  <h3 className="section-title">
                    <Lightbulb size={14} /> Missed by every model <span className="title-note">added by the administrator</span>
                  </h3>
                  <ul className="cards additions">
                    {report.admin_additions.map((a, i) => (
                      <li key={i}>
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {tab === 'raw' && <pre className="raw-json">{JSON.stringify(report, null, 2)}</pre>}
        </div>
      )}
    </section>
  )
}

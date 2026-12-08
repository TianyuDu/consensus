import { Brain, Globe, SquareTerminal, Users, X } from 'lucide-react'
import { runStatus, type AgentInfo, type Run } from '../../../shared/types'
import { api, timeAgo, useNow } from '../lib'
import { AdminPanel } from './AdminPanel'
import { AgentPane } from './AgentPane'

export function RunView({ run, agents }: { run: Run; agents: AgentInfo[] }) {
  const live = runStatus(run) === 'running'
  const now = useNow(live)
  const terminalMode = run.mode === 'terminal'
  const labelOf = new Map<string, string>()
  for (const [label, seatId] of Object.entries(run.labels)) labelOf.set(seatId, label)
  const openTerminals = terminalMode
    ? [...run.panel.map((id) => run.agents[id]), run.admin].filter((a) => a?.terminal?.alive).length
    : 0

  return (
    <div className="run-view">
      <section className="question-card">
        <div className="question-text">{run.question}</div>
        <div className="question-meta">
          <span className="meta-chip">
            {run.research ? <Globe size={12} /> : <Brain size={12} />}
            {run.research ? 'Research mode' : 'Knowledge mode'}
          </span>
          <span className="meta-chip">
            <Users size={12} />
            {run.panel.length} agent{run.panel.length === 1 ? '' : 's'}
          </span>
          {terminalMode && (
            <span className="meta-chip" title="Each agent runs in its own interactive terminal">
              <SquareTerminal size={12} />
              In terminals
            </span>
          )}
          <span className="meta-chip">{timeAgo(run.createdAt, Date.now())}</span>
          {openTerminals > 0 && !live && (
            <button
              className="meta-chip meta-button"
              title="End the agents' sessions. Their answers stay here, and each conversation can be reopened."
              onClick={() => void api.endSessions(run.id)}
            >
              <X size={12} />
              Close {openTerminals} terminal{openTerminals === 1 ? '' : 's'}
            </button>
          )}
        </div>
      </section>

      <div className={`panes ${terminalMode ? 'panes-terminal' : ''}`}>
        {run.panel.map((seatId) => (
          <AgentPane key={seatId} run={run} seatId={seatId} label={labelOf.get(seatId)} now={now} />
        ))}
      </div>

      <AdminPanel run={run} agents={agents} now={now} />
    </div>
  )
}

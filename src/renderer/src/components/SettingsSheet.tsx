import { useEffect, useState, type CSSProperties } from 'react'
import { FolderOpen, X } from 'lucide-react'
import type { AgentId, AgentInfo, AgentSettings, Settings } from '../../../shared/types'
import { AGENT_META, api, errorMessage } from '../lib'

interface Props {
  settings: Settings
  agents: AgentInfo[]
  onClose(): void
  onSaved(settings: Settings, agents: AgentInfo[]): void
}

export function SettingsSheet({ settings, agents, onClose, onSaved }: Props) {
  const [draft, setDraft] = useState<Settings>(settings)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const setAgent = (id: AgentId, patch: Partial<AgentSettings>) =>
    setDraft((d) => ({ ...d, agents: { ...d.agents, [id]: { ...d.agents[id], ...patch } } }))

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await api.saveSettings(draft)
      const detected = await api.detectAgents()
      onSaved(saved, detected)
    } catch (err) {
      setError(errorMessage(err))
      setSaving(false)
    }
  }

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label="Settings">
        <header className="sheet-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} title="Close (Esc)">
            <X size={16} />
          </button>
        </header>

        <div className="sheet-body">
          <h3 className="section-title">Run agents</h3>
          <div className="run-mode">
            <label className={`run-mode-option ${draft.runMode === 'terminal' ? 'on' : ''}`}>
              <input
                type="radio"
                name="runMode"
                checked={draft.runMode === 'terminal'}
                onChange={() => setDraft((d) => ({ ...d, runMode: 'terminal' }))}
              />
              <span>
                <span className="option-title">
                  <strong>In terminals</strong>
                  <span className="tag">recommended</span>
                </span>
                <span className="muted small">
                  Each CLI runs interactively in its own terminal in the window, the way you would use it yourself. You can
                  watch it, answer its prompts and keep chatting. Answers are read from the CLIs&rsquo; own session files.
                  Needed for Kimi Code, whose subscription is for interactive use only.
                </span>
              </span>
            </label>
            <label className={`run-mode-option ${draft.runMode === 'headless' ? 'on' : ''}`}>
              <input
                type="radio"
                name="runMode"
                checked={draft.runMode === 'headless'}
                onChange={() => setDraft((d) => ({ ...d, runMode: 'headless' }))}
              />
              <span>
                <strong>In the background</strong>
                <span className="muted small">
                  Each CLI runs in its non-interactive print mode (<code>claude -p</code>, <code>codex exec</code>,{' '}
                  <code>kimi -p</code>) with every tool off. Faster and fully automatic, but check each provider&rsquo;s terms
                  for automated use.
                </span>
              </span>
            </label>
          </div>

          <h3 className="section-title">Agents</h3>
          <p className="muted small">
            Each agent is the official CLI, signed in with your own account. Sign in once in a terminal (for example run{' '}
            <code>claude</code> or <code>codex login</code>) and Consensus reuses that login.
          </p>
          <div className="agent-settings">
            {agents.map((agent) => {
              const s = draft.agents[agent.id]
              return (
                <div
                  key={agent.id}
                  className="agent-setting"
                  style={{ '--agent': AGENT_META[agent.id].color } as CSSProperties}
                >
                  <div className="agent-setting-head">
                    <span className="agent-dot" />
                    <strong>{agent.name}</strong>
                    <span className="muted small">{agent.vendor}</span>
                    {!agent.verified && <span className="beta">beta</span>}
                    <span className="spacer" />
                    <span className={`small ${agent.installed ? 'ok' : 'muted'}`}>
                      {agent.installed ? `${agent.version ?? 'installed'} · ${agent.path}` : 'Not installed'}
                    </span>
                  </div>
                  {agent.note && <p className="muted small note">{agent.note}</p>}
                  <div className="agent-setting-grid">
                    <label className="check-inline">
                      <input
                        type="checkbox"
                        checked={s.enabled}
                        onChange={(e) => setAgent(agent.id, { enabled: e.target.checked })}
                      />
                      On the panel by default
                    </label>
                    <label>
                      <span>Model</span>
                      <input
                        value={s.model}
                        placeholder="CLI default"
                        onChange={(e) => setAgent(agent.id, { model: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Command path</span>
                      <input
                        value={s.binPath}
                        placeholder={agent.bin}
                        onChange={(e) => setAgent(agent.id, { binPath: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Extra arguments</span>
                      <input
                        value={s.extraArgs}
                        placeholder="none"
                        onChange={(e) => setAgent(agent.id, { extraArgs: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              )
            })}
          </div>

          <h3 className="section-title">Panel</h3>
          <div className="panel-settings">
            <label>
              <span>Default administrator</span>
              <select
                value={draft.adminAgent}
                onChange={(e) => setDraft((d) => ({ ...d, adminAgent: e.target.value as AgentId }))}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.installed}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Time limit per agent (minutes)</span>
              <input
                type="number"
                min={1}
                max={120}
                value={draft.timeoutMinutes}
                onChange={(e) => setDraft((d) => ({ ...d, timeoutMinutes: Number(e.target.value) }))}
              />
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.research}
                onChange={(e) => setDraft((d) => ({ ...d, research: e.target.checked }))}
              />
              Start new panels in research mode (web search)
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.askForRanking}
                onChange={(e) => setDraft((d) => ({ ...d, askForRanking: e.target.checked }))}
              />
              Ask agents for a ranked list (gives the matrix its ranks)
            </label>
          </div>
          {error && <div className="error-box">{error}</div>}
        </div>

        <footer className="sheet-foot">
          <button className="btn ghost small" onClick={() => void api.revealRunsFolder()}>
            <FolderOpen size={13} /> Show runs folder
          </button>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={saving} onClick={() => void save()}>
            Save
          </button>
        </footer>
      </div>
    </div>
  )
}

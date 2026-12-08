import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import type { AgentId, AgentInfo, SeatSpec } from '../../../shared/types'
import { AGENT_META } from '../lib'

/** Effort levels for this seat's model: the model's own list, or the CLI's general one. */
export function effortsFor(agent: AgentInfo | undefined, model: string): string[] {
  if (!agent) return []
  const known = agent.models.find((m) => m.id === model)
  if (known) return known.efforts
  if (!model) return agent.models.find((m) => m.isDefault)?.efforts ?? agent.efforts
  return agent.efforts
}

/** Short label for a model id: its display name when the CLI lists it. */
export function modelLabel(agent: AgentInfo | undefined, model: string): string {
  if (!model) return ''
  return agent?.models.find((m) => m.id === model)?.label ?? model
}

interface Props {
  agents: AgentInfo[]
  value: SeatSpec
  onChange(next: SeatSpec): void
  onClose(): void
  /** Show a CLI picker (the administrator can be any CLI). */
  pickAgent?: boolean
  /** Model the seat uses when none is chosen (from Settings), shown as the default. */
  defaultModel?: (agent: AgentId) => string
  footer?: ReactNode
}

/** A small popover to choose a seat's model and effort (and, for the administrator, its CLI). */
export function SeatMenu({ agents, value, onChange, onClose, pickAgent, defaultModel, footer }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const agent = agents.find((a) => a.id === value.agent)
  const listed = agent?.models.some((m) => m.id === value.model) ?? false
  const [custom, setCustom] = useState(value.model && !listed ? value.model : '')
  const efforts = effortsFor(agent, value.model)
  const fallbackModel = defaultModel?.(value.agent) || ''
  const cliDefault = agent?.models.find((m) => m.isDefault)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    // Defer so the click that opened the menu doesn't close it.
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 0)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // An effort the new model doesn't support falls back to the default.
  const setModel = (model: string) => {
    const allowed = effortsFor(agent, model)
    onChange({ ...value, model, effort: allowed.includes(value.effort) ? value.effort : '' })
  }

  return (
    <div className="seat-menu" ref={ref} role="dialog" onMouseDown={(e) => e.stopPropagation()}>
      {pickAgent && (
        <section>
          <h4>Agent</h4>
          <div className="seat-options">
            {agents.map((a) => (
              <button
                key={a.id}
                className={a.id === value.agent ? 'on' : ''}
                onClick={() => onChange({ agent: a.id, model: '', effort: '' })}
              >
                <span className="agent-dot" style={{ background: AGENT_META[a.id].color }} />
                {a.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h4>Model</h4>
        <ul className="seat-models">
          <li>
            <button className={!value.model ? 'on' : ''} onClick={() => setModel('')}>
              <span>Default</span>
              <span className="muted small">
                {fallbackModel
                  ? `${modelLabel(agent, fallbackModel)} (from Settings)`
                  : cliDefault
                    ? cliDefault.label
                    : `${agent?.name ?? 'The CLI'}'s own default`}
              </span>
              {!value.model && <Check size={13} />}
            </button>
          </li>
          {agent?.models.map((m) => (
            <li key={m.id}>
              <button className={value.model === m.id ? 'on' : ''} onClick={() => setModel(m.id)}>
                <span>{m.label}</span>
                <span className="muted small mono">{m.id === m.label ? '' : m.id}</span>
                {value.model === m.id && <Check size={13} />}
              </button>
            </li>
          ))}
        </ul>
        <input
          className="seat-custom"
          placeholder="Other model id…"
          value={custom}
          spellCheck={false}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && custom.trim()) setModel(custom.trim())
          }}
          onBlur={() => {
            if (custom.trim() && custom.trim() !== value.model) setModel(custom.trim())
          }}
        />
      </section>

      <section>
        <h4>Effort</h4>
        {efforts.length === 0 ? (
          <p className="muted small">{agent?.id === 'gemini' ? 'Not adjustable for this CLI.' : 'This model has no effort setting.'}</p>
        ) : (
          <div className="seat-options">
            <button className={!value.effort ? 'on' : ''} onClick={() => onChange({ ...value, effort: '' })}>
              Default
            </button>
            {efforts.map((e) => (
              <button key={e} className={value.effort === e ? 'on' : ''} onClick={() => onChange({ ...value, effort: e })}>
                {e}
              </button>
            ))}
          </div>
        )}
      </section>

      {footer && <footer>{footer}</footer>}
    </div>
  )
}

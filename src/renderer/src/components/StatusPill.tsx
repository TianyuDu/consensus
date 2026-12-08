import { Check, CircleDashed, CircleSlash, CircleX, LoaderCircle } from 'lucide-react'
import type { AgentStatus } from '../../../shared/types'

const LABELS: Record<AgentStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  done: 'Done',
  error: 'Failed',
  stopped: 'Stopped'
}

const ICONS = {
  queued: CircleDashed,
  running: LoaderCircle,
  done: Check,
  error: CircleX,
  stopped: CircleSlash
} satisfies Record<AgentStatus, unknown>

export function StatusPill({ status, label }: { status: AgentStatus; label?: string }) {
  const Icon = ICONS[status]
  return (
    <span className={`pill pill-${status}`}>
      <Icon size={12} strokeWidth={2.4} className={status === 'running' ? 'spin' : undefined} />
      {label ?? LABELS[status]}
    </span>
  )
}

export function Thinking({ label }: { label: string }) {
  return (
    <div className="thinking" aria-live="polite">
      <div className="shimmer" style={{ width: '92%' }} />
      <div className="shimmer" style={{ width: '78%' }} />
      <div className="shimmer" style={{ width: '85%' }} />
      <div className="shimmer" style={{ width: '60%' }} />
      <span className="thinking-label">{label}</span>
    </div>
  )
}

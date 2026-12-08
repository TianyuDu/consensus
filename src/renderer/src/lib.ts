import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { seatDetail, seatOf, type AgentId, type ConsensusApi, type Run, type Seat } from '../../shared/types'

declare global {
  interface Window {
    api: ConsensusApi
  }
}

export const api: ConsensusApi = window.api

export const AGENT_META: Record<AgentId, { name: string; vendor: string; color: string }> = {
  claude: { name: 'Claude Code', vendor: 'Anthropic', color: '#d97757' },
  codex: { name: 'Codex', vendor: 'OpenAI', color: '#10a37f' },
  gemini: { name: 'Gemini', vendor: 'Google', color: '#4c8df6' },
  kimi: { name: 'Kimi', vendor: 'Moonshot AI', color: '#8b5cf6' }
}

export const agentName = (id: AgentId): string => AGENT_META[id]?.name ?? id

export interface SeatInfo {
  seat: Seat
  /** The CLI's name ("Claude Code"). */
  name: string
  /** "opus · high"; "#2" when the panel seats the same CLI twice with the same settings; or ''. */
  detail: string
  /** "Claude Code (opus · high)" */
  full: string
  color: string
}

/** How a seat is named in the window. */
export function seatInfo(run: Run, seatId: string): SeatInfo {
  const seat = seatOf(run, seatId)
  const meta = AGENT_META[seat.agent]
  let detail = seatDetail(seat)
  const twins = run.panel.filter((id) => {
    const other = seatOf(run, id)
    return other.agent === seat.agent && seatDetail(other) === seatDetail(seat)
  })
  if (twins.length > 1) detail = [detail, `#${twins.indexOf(seatId) + 1}`].filter(Boolean).join(' ')
  return { seat, name: meta.name, detail, full: detail ? `${meta.name} (${detail})` : meta.name, color: meta.color }
}

/** Re-render every `interval` ms while `active` (for live timers). */
export function useNow(active: boolean, interval = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), interval)
    return () => clearInterval(timer)
  }, [active, interval])
  return now
}

/** Keep a scroll container pinned to the bottom while new content streams in, unless the user scrolled up. */
export function useStickToBottom<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T | null>(null)
  const pinned = useRef(true)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onScroll = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [dep])
  return ref
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
}

export function elapsed(startedAt: number | null, endedAt: number | null, now: number): string | null {
  if (!startedAt) return null
  return formatElapsed((endedAt ?? now) - startedAt)
}

export function timeAgo(ts: number, now = Date.now()): string {
  const diff = now - ts
  const minute = 60_000
  if (diff < minute) return 'just now'
  if (diff < 60 * minute) return `${Math.floor(diff / minute)}m ago`
  if (diff < 24 * 60 * minute) return `${Math.floor(diff / (60 * minute))}h ago`
  const date = new Date(ts)
  const yesterday = new Date(now - 24 * 60 * minute)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

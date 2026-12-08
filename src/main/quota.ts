import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AgentQuota, QuotaWindow } from '../shared/types'

/**
 * How much of each subscription's usage limits is used, from what the CLIs
 * themselves report. Consensus never reads or sends your login tokens:
 *
 * - Claude Code passes `rate_limits` (5-hour and 7-day) to its status line
 *   command. Claude sessions started by Consensus get a status line that saves
 *   that data, then runs your own status line if you have one.
 * - Codex writes `rate_limits` into its own session files after each reply.
 * - Kimi Code serves its account usage on its local protocol server
 *   (`kimi web --port 0 --json`, then GET /api/v1/oauth/usage), the way its
 *   protocol guide tells other apps to.
 */

function windowLabel(minutes: number): string {
  if (minutes === 300) return '5 hours'
  if (minutes === 10080) return 'Week'
  if (minutes % 1440 === 0) return `${minutes / 1440} days`
  if (minutes % 60 === 0) return `${minutes / 60} hours`
  return `${minutes} min`
}

function clampPercent(value: unknown): number | null {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null
}

// ---------------------------------------------------------------------------
// Claude Code

/** The status line Consensus gives the Claude sessions it starts (session-only, via --settings). */
export function claudeStatusLineSettings(quotaDir: string): string {
  fs.mkdirSync(quotaDir, { recursive: true })
  const dataFile = path.join(quotaDir, 'claude-status.json')
  const script = path.join(quotaDir, 'claude-statusline.sh')
  const own = userStatusLine()
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
  const lines = [
    '#!/bin/sh',
    '# Written by Consensus. Claude Code passes its status-line data (including',
    "# your plan's rate limits) on stdin: save it for Consensus, then show your",
    '# own status line, if you have one.',
    'input=$(cat)',
    `printf '%s' "$input" > ${q(`${dataFile}.tmp`)} && mv ${q(`${dataFile}.tmp`)} ${q(dataFile)}`
  ]
  if (own?.command) lines.push(`printf '%s' "$input" | sh -c ${q(own.command)}`)
  fs.writeFileSync(script, `${lines.join('\n')}\n`, { mode: 0o755 })
  const statusLine: Record<string, unknown> = { type: 'command', command: `/bin/sh ${q(script)}` }
  if (typeof own?.padding === 'number') statusLine.padding = own.padding
  if (typeof own?.refreshInterval === 'number') statusLine.refreshInterval = own.refreshInterval
  return JSON.stringify({ statusLine })
}

/** Your own Claude Code status line (user settings), so Consensus can keep showing it. */
function userStatusLine(): { command: string; padding?: number; refreshInterval?: number } | null {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'))
    const s = settings?.statusLine
    if (s?.type === 'command' && typeof s.command === 'string' && s.command.trim()) return s
  } catch {
    // no user settings
  }
  return null
}

export function claudeQuota(quotaDir: string): AgentQuota {
  const file = path.join(quotaDir, 'claude-status.json')
  const base: AgentQuota = {
    agent: 'claude',
    windows: [],
    plan: null,
    asOf: null,
    source: "Claude Code's status line, in sessions Consensus starts",
    note: 'Appears after Claude answers in a Consensus terminal (Pro, Max and Ultra plans).'
  }
  let data: any
  let mtime = 0
  try {
    mtime = fs.statSync(file).mtimeMs
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return base
  }
  const limits = data?.rate_limits ?? {}
  const windows: QuotaWindow[] = []
  for (const [key, label] of [
    ['five_hour', '5 hours'],
    ['seven_day', 'Week']
  ] as const) {
    const w = limits[key]
    const used = clampPercent(w?.used_percentage)
    if (used === null) continue
    windows.push({ label, usedPercent: used, resetsAt: Number(w.resets_at) ? Number(w.resets_at) * 1000 : null })
  }
  return { ...base, windows, asOf: mtime || null, note: windows.length ? null : base.note }
}

// ---------------------------------------------------------------------------
// Codex

function recentCodexFiles(home: string, days: number): string[] {
  const files: Array<{ file: string; mtime: number }> = []
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86_400_000)
    const dir = path.join(home, 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'))
    let names: string[] = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!name.startsWith('rollout-') || !name.endsWith('.jsonl')) continue
      try {
        files.push({ file: path.join(dir, name), mtime: fs.statSync(path.join(dir, name)).mtimeMs })
      } catch {
        // vanished
      }
    }
  }
  return files.sort((a, b) => b.mtime - a.mtime).map((f) => f.file)
}

/** The last `rate_limits` snapshot in a session file (reads its tail only). */
function lastRateLimits(file: string): { limits: any; at: number } | null {
  let text: string
  try {
    const fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    const length = Math.min(size, 512 * 1024)
    const buffer = Buffer.alloc(length)
    fs.readSync(fd, buffer, 0, length, size - length)
    fs.closeSync(fd)
    text = buffer.toString('utf8')
  } catch {
    return null
  }
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]
    if (!line.includes('"rate_limits"')) continue
    try {
      const e = JSON.parse(line)
      const limits = e?.payload?.rate_limits
      if (limits && (limits.primary || limits.secondary)) return { limits, at: Date.parse(e.timestamp) || fs.statSync(file).mtimeMs }
    } catch {
      // partial first line
    }
  }
  return null
}

export function codexQuota(env: NodeJS.ProcessEnv): AgentQuota {
  const home = env.CODEX_HOME || path.join(os.homedir(), '.codex')
  const base: AgentQuota = {
    agent: 'codex',
    windows: [],
    plan: null,
    asOf: null,
    source: "Codex's own session files",
    note: 'Appears after Codex answers (in a terminal, or anywhere else you use Codex).'
  }
  for (const file of recentCodexFiles(home, 8).slice(0, 40)) {
    const found = lastRateLimits(file)
    if (!found) continue
    const windows: QuotaWindow[] = []
    for (const w of [found.limits.primary, found.limits.secondary]) {
      const used = clampPercent(w?.used_percent)
      if (used === null) continue
      windows.push({
        label: windowLabel(Number(w.window_minutes) || 0),
        usedPercent: used,
        resetsAt: Number(w.resets_at) ? Number(w.resets_at) * 1000 : null
      })
    }
    const plan = typeof found.limits.plan_type === 'string' ? found.limits.plan_type.replace(/_/g, ' ') : null
    return { ...base, windows, plan, asOf: found.at, note: null }
  }
  return base
}

// ---------------------------------------------------------------------------
// Kimi Code

export async function kimiQuota(bin: string, cwd: string, env: NodeJS.ProcessEnv): Promise<AgentQuota> {
  const base: AgentQuota = {
    agent: 'kimi',
    windows: [],
    plan: null,
    asOf: null,
    source: "Kimi Code's local server (kimi web)",
    note: null
  }
  fs.mkdirSync(cwd, { recursive: true })
  const child = spawn(bin, ['web', '--port', '0', '--json'], { cwd, env, stdio: ['ignore', 'pipe', 'ignore'] })
  try {
    const ready = await new Promise<{ origin: string; token: string }>((resolve, reject) => {
      let buffer = ''
      const timer = setTimeout(() => reject(new Error("Kimi's local server didn't start")), 15_000)
      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8')
        const nl = buffer.indexOf('\n')
        if (nl < 0) return
        clearTimeout(timer)
        try {
          resolve(JSON.parse(buffer.slice(0, nl)))
        } catch (err) {
          reject(err)
        }
      })
      child.on('error', reject)
      child.on('exit', (code) => reject(new Error(`kimi web exited (${code})`)))
    })
    const res = await fetch(`${ready.origin}/api/v1/oauth/usage`, {
      headers: { Authorization: `Bearer ${ready.token}` },
      signal: AbortSignal.timeout(15_000)
    })
    const body: any = await res.json()
    const data = body?.data
    if (data?.kind !== 'ok') return { ...base, note: data?.message || 'Kimi did not return usage. Is it signed in (kimi login)?' }
    const usages = data.quota?.usages ?? {}
    const windows: QuotaWindow[] = []
    for (const [key, label] of [
      ['limit5h', '5 hours'],
      ['limit7d', 'Week'],
      ['monthTotal', 'Month'],
      ['monthCode', 'Month (code)']
    ] as const) {
      const w = usages[key]
      const used = clampPercent(Number(w?.usedRatio) * 100)
      if (used === null) continue
      windows.push({ label, usedPercent: used, resetsAt: w.resetAt ? Date.parse(w.resetAt) || null : null })
    }
    const extra = data.quota?.extraUsage
    const note =
      extra && Number(extra.totalCents) > 0
        ? `Extra usage: ${(extra.balanceCents / 100).toFixed(2)} of ${(extra.totalCents / 100).toFixed(2)} ${extra.currency} left`
        : null
    return { ...base, windows, asOf: Date.now(), note }
  } catch (err) {
    return { ...base, note: `Couldn't read Kimi's usage: ${(err as Error).message}` }
  } finally {
    child.kill('SIGTERM')
  }
}

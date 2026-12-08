import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Reading answers back from the agents' own session files.
 *
 * In terminal mode the CLIs run interactively, exactly as you would run them
 * yourself, so there is no machine-readable output stream. Every one of them
 * saves the conversation on disk as it goes, though, and that is where the app
 * picks up each finished reply for the administrator.
 *
 * These are the CLIs' internal formats (checked with Claude Code 2.1, Codex
 * 0.172 and Kimi Code 2.8), so the readers are deliberately forgiving.
 */

export interface ReplyState {
  /** The session file has been found. */
  found: boolean
  /** The CLI's own session id, for resuming the conversation later. */
  sessionId: string | null
  /** Number of turns the agent has finished. */
  turns: number
  /** Final text of the latest finished turn. */
  reply: string | null
}

export interface ReplyReader {
  poll(): ReplyState
}

/** Reads the lines appended to a JSONL file since the last call. */
class JsonlTail {
  private offset = 0
  private partial = ''
  readonly file: string

  constructor(file: string) {
    this.file = file
  }

  read(): any[] {
    let fd: number
    try {
      fd = fs.openSync(this.file, 'r')
    } catch {
      return []
    }
    try {
      const size = fs.fstatSync(fd).size
      if (size < this.offset) {
        this.offset = 0
        this.partial = ''
      }
      if (size === this.offset) return []
      const buffer = Buffer.alloc(size - this.offset)
      fs.readSync(fd, buffer, 0, buffer.length, this.offset)
      this.offset = size
      const text = this.partial + buffer.toString('utf8')
      const lines = text.split('\n')
      this.partial = lines.pop() ?? ''
      const events: any[] = []
      for (const line of lines) {
        if (!line.trim()) continue
        try {
          events.push(JSON.parse(line))
        } catch {
          // a line we can't parse: skip it
        }
      }
      return events
    } finally {
      fs.closeSync(fd)
    }
  }
}

function realpath(p: string): string {
  try {
    return fs.realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}

function listDir(dir: string): string[] {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}

/** Collapse whitespace so a typed prompt can be matched against what the CLI recorded. */
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function samePrompt(recorded: string, sent: string): boolean {
  const a = normalize(recorded)
  const b = normalize(sent)
  if (!a || !b) return false
  const n = Math.min(160, b.length)
  return a.slice(0, n) === b.slice(0, n)
}

// ---------------------------------------------------------------------------
// Claude Code: ~/.claude/projects/<folder>/<session id>.jsonl
//
// We choose the session id (--session-id), so the file name is known. A turn
// ends with a `system` entry of subtype `turn_duration` (or an assistant
// message whose stop_reason is end_turn); its reply is the text of the last
// assistant message. One message can span several lines with the same id.

export function claudeReader(sessionId: string, env: NodeJS.ProcessEnv): ReplyReader {
  const configDir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  const projects = path.join(configDir, 'projects')
  let tail: JsonlTail | null = null
  const texts = new Map<string, string[]>()
  let lastTextId: string | null = null
  let pendingEnd = false
  let state: ReplyState = { found: false, sessionId, turns: 0, reply: null }

  const finishTurn = () => {
    pendingEnd = false
    const reply = lastTextId ? (texts.get(lastTextId) ?? []).join('\n\n').trim() : ''
    state = { ...state, turns: state.turns + 1, reply: reply || state.reply }
  }

  return {
    poll() {
      if (!tail) {
        for (const dir of listDir(projects)) {
          const file = path.join(projects, dir, `${sessionId}.jsonl`)
          if (fs.existsSync(file)) {
            tail = new JsonlTail(file)
            state = { ...state, found: true }
            break
          }
        }
        if (!tail) return state
      }
      const events = tail.read()
      for (const e of events) {
        if (e?.type === 'assistant' && e.message) {
          const id = String(e.message.id ?? e.uuid ?? '')
          const parts = Array.isArray(e.message.content) ? e.message.content : []
          const blockTexts = parts.filter((c: any) => c?.type === 'text' && c.text).map((c: any) => String(c.text))
          if (blockTexts.length > 0) {
            texts.set(id, [...(texts.get(id) ?? []), ...blockTexts])
            lastTextId = id
          }
          if (e.message.stop_reason === 'end_turn') pendingEnd = true
        } else if (e?.type === 'system' && e.subtype === 'turn_duration') {
          finishTurn()
        } else if (e?.type === 'user' && !e.isMeta && pendingEnd) {
          // A new prompt arrived without a turn_duration line: the previous turn ended.
          finishTurn()
        }
      }
      // end_turn seen and nothing else arrived since: treat the turn as finished.
      if (pendingEnd && events.length === 0) finishTurn()
      return state
    }
  }
}

// ---------------------------------------------------------------------------
// Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl
//
// The first line (session_meta) records the working folder. A finished turn is
// an `event_msg` of type `task_complete` carrying `last_agent_message`. Codex
// can't be told a session id, so we pick the new rollout in our folder whose
// first user message is the prompt we sent.

function codexDayDirs(home: string): string[] {
  const dirs: string[] = []
  for (const offset of [0, -1]) {
    const d = new Date(Date.now() + offset * 86_400_000)
    const parts = [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')]
    dirs.push(path.join(home, 'sessions', ...parts))
  }
  return dirs
}

export function codexReader(cwd: string, since: number, prompt: string, env: NodeJS.ProcessEnv): ReplyReader {
  const home = env.CODEX_HOME || path.join(os.homedir(), '.codex')
  const wantCwd = realpath(cwd)
  const rejected = new Set<string>()
  let tail: JsonlTail | null = null
  let lastAgentMessage: string | null = null
  let state: ReplyState = { found: false, sessionId: null, turns: 0, reply: null }

  const identify = (file: string): string | null => {
    // Returns the session id when this rollout is ours.
    let head: string
    try {
      const fd = fs.openSync(file, 'r')
      const buffer = Buffer.alloc(256 * 1024)
      const n = fs.readSync(fd, buffer, 0, buffer.length, 0)
      fs.closeSync(fd)
      head = buffer.toString('utf8', 0, n)
    } catch {
      return null
    }
    let id: string | null = null
    let cwdMatches = false
    for (const line of head.split('\n')) {
      let e: any
      try {
        e = JSON.parse(line)
      } catch {
        continue
      }
      const p = e?.payload ?? {}
      if (e?.type === 'session_meta') {
        const meta = p.meta ?? p
        id = String(meta.id ?? '')
        cwdMatches = !!meta.cwd && realpath(String(meta.cwd)) === wantCwd
        if (!cwdMatches) return null
      } else if (cwdMatches && p.type === 'message' && p.role === 'user') {
        const text = (Array.isArray(p.content) ? p.content : [])
          .map((c: any) => (typeof c?.text === 'string' ? c.text : ''))
          .join('')
        if (text.startsWith('<environment_context>') || text.startsWith('<')) continue
        return samePrompt(text, prompt) ? id : null
      } else if (cwdMatches && p.type === 'user_message') {
        return samePrompt(String(p.message ?? ''), prompt) ? id : null
      }
    }
    return null // our prompt hasn't been written yet: look again next time
  }

  return {
    poll() {
      if (!tail) {
        for (const dir of codexDayDirs(home)) {
          for (const name of listDir(dir)) {
            if (!name.startsWith('rollout-') || !name.endsWith('.jsonl')) continue
            const file = path.join(dir, name)
            if (rejected.has(file)) continue
            let mtime = 0
            try {
              mtime = fs.statSync(file).mtimeMs
            } catch {
              continue
            }
            if (mtime < since - 5000) {
              rejected.add(file)
              continue
            }
            const id = identify(file)
            if (id) {
              tail = new JsonlTail(file)
              state = { ...state, found: true, sessionId: id }
              break
            }
          }
          if (tail) break
        }
        if (!tail) return state
      }
      for (const e of tail.read()) {
        const p = e?.payload ?? {}
        if (e?.type === 'event_msg' && p.type === 'agent_message' && typeof p.message === 'string') {
          lastAgentMessage = p.message
        } else if (e?.type === 'response_item' && p.type === 'message' && p.role === 'assistant') {
          const text = (Array.isArray(p.content) ? p.content : [])
            .map((c: any) => (typeof c?.text === 'string' ? c.text : ''))
            .join('')
          if (text.trim()) lastAgentMessage = text
        } else if (e?.type === 'event_msg' && p.type === 'task_complete') {
          const reply = typeof p.last_agent_message === 'string' && p.last_agent_message.trim() ? p.last_agent_message : lastAgentMessage
          state = { ...state, turns: state.turns + 1, reply: reply?.trim() || state.reply }
        }
      }
      return state
    }
  }
}

// ---------------------------------------------------------------------------
// Kimi Code: ~/.kimi-code/sessions/wd_<folder>_<hash>/session_<id>/
//   state.json              { id, cwd, createdAt, ... }
//   agents/main/wire.jsonl  turn.prompt, context.append_loop_event (content.part,
//                           step.end), turn.ended { reason: "completed" }
// The reply is the text of the last step that produced text in the turn.

export function kimiReader(cwd: string, since: number, prompt: string, env: NodeJS.ProcessEnv): ReplyReader {
  const home = env.KIMI_CODE_HOME || path.join(os.homedir(), '.kimi-code')
  const sessionsDir = path.join(home, 'sessions')
  const wantCwd = realpath(cwd)
  const prefix = `wd_${path.basename(wantCwd)}_`
  const rejected = new Set<string>()
  let tail: JsonlTail | null = null
  let stepTexts = new Map<string, string[]>()
  let lastStep: string | null = null
  let state: ReplyState = { found: false, sessionId: null, turns: 0, reply: null }

  const firstPrompt = (wire: string): string | null => {
    let head: string
    try {
      const fd = fs.openSync(wire, 'r')
      const buffer = Buffer.alloc(512 * 1024)
      const n = fs.readSync(fd, buffer, 0, buffer.length, 0)
      fs.closeSync(fd)
      head = buffer.toString('utf8', 0, n)
    } catch {
      return null
    }
    for (const line of head.split('\n')) {
      if (!line.includes('"turn.prompt"')) continue
      try {
        const e = JSON.parse(line)
        if (e?.type === 'turn.prompt') {
          return (Array.isArray(e.input) ? e.input : []).map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('')
        }
      } catch {
        // partial line: try again later
      }
    }
    return null
  }

  return {
    poll() {
      if (!tail) {
        const wdDirs = listDir(sessionsDir).filter((d) => d.startsWith(prefix))
        for (const wd of wdDirs.length > 0 ? wdDirs : listDir(sessionsDir).filter((d) => d.startsWith('wd_'))) {
          for (const name of listDir(path.join(sessionsDir, wd))) {
            if (!name.startsWith('session_')) continue
            const dir = path.join(sessionsDir, wd, name)
            if (rejected.has(dir)) continue
            let meta: any
            try {
              meta = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'))
            } catch {
              continue
            }
            if (!meta?.cwd || realpath(String(meta.cwd)) !== wantCwd || Number(meta.createdAt ?? 0) < since - 5000) {
              rejected.add(dir)
              continue
            }
            const wire = path.join(dir, 'agents', 'main', 'wire.jsonl')
            const recorded = firstPrompt(wire)
            if (recorded === null) continue // not written yet
            if (!samePrompt(recorded, prompt)) {
              rejected.add(dir)
              continue
            }
            tail = new JsonlTail(wire)
            state = { ...state, found: true, sessionId: String(meta.id ?? name) }
            break
          }
          if (tail) break
        }
        if (!tail) return state
      }
      for (const e of tail.read()) {
        if (e?.type === 'turn.prompt') {
          stepTexts = new Map()
          lastStep = null
        } else if (e?.type === 'context.append_loop_event') {
          const ev = e.event ?? {}
          if (ev.type === 'content.part' && ev.part?.type === 'text' && typeof ev.part.text === 'string') {
            const step = String(ev.stepUuid ?? ev.step ?? '')
            stepTexts.set(step, [...(stepTexts.get(step) ?? []), ev.part.text])
            lastStep = step
          }
        } else if (e?.type === 'turn.ended') {
          if (e.reason === 'completed' && lastStep) {
            const reply = (stepTexts.get(lastStep) ?? []).join('').trim()
            state = { ...state, turns: state.turns + 1, reply: reply || state.reply }
          }
        }
      }
      return state
    }
  }
}

import * as pty from 'node-pty'
import * as headlessModule from '@xterm/headless'
import * as serializeModule from '@xterm/addon-serialize'
import type { Terminal as HeadlessTerminal } from '@xterm/headless'
import type { SerializeAddon as Serializer } from '@xterm/addon-serialize'

// The app bundle loads these packages' ES builds (named exports); plain Node, as
// in the offline tests, loads their CommonJS builds (everything under default).
function pick<T>(mod: unknown, name: string): T {
  const m = mod as Record<string, any>
  return (m[name] ?? m.default?.[name]) as T
}
const Terminal = pick<typeof HeadlessTerminal>(headlessModule, 'Terminal')
const SerializeAddon = pick<typeof Serializer>(serializeModule, 'SerializeAddon')

/**
 * Real terminals for the agent CLIs, the way Orca runs them: each CLI runs in its
 * own pseudo-terminal in its normal interactive mode, and the window shows it
 * with xterm.js.
 *
 * The main process keeps a headless xterm "mirror" of every terminal. It is the
 * one that answers the CLI's terminal queries (cursor position, device
 * attributes, ...), it lets us redraw a terminal when a pane is shown again,
 * and it lets us read the screen (to notice when a CLI is waiting for you).
 */

export interface TerminalSpawn {
  file: string
  args: string[]
  cwd: string
  env: NodeJS.ProcessEnv
}

export interface TerminalHooks {
  onExit(code: number | null): void
  /** Called when the CLI starts or stops waiting for the user (a question, a permission prompt). */
  onAttention(text: string | null): void
}

interface Session {
  proc: pty.IPty
  mirror: HeadlessTerminal
  serializer: Serializer
  hooks: TerminalHooks
  startedAt: number
  lastOutputAt: number
  views: number
  attaching: string[] | null
  exited: boolean
  attention: string | null
  attentionTimer: NodeJS.Timeout | null
  killTimer: NodeJS.Timeout | null
}

const COLS = 100
const ROWS = 30
const SCROLLBACK = 5000

/**
 * Is the CLI showing a dialog that waits for you (a trust or permission prompt,
 * a question)? A dialog has a selection footer such as "Enter to confirm",
 * "Enter select", "↵ confirm" or "Esc to cancel". Requiring the footer keeps an
 * answer that merely mentions "do you want to proceed" from counting. The whole
 * screen is checked: inline UIs (Kimi) draw dialogs near the top. The Gemini
 * CLI's status line while it works, "(esc to cancel, 12s)", is not a dialog.
 */
const DIALOG_FOOTER = /(?:Enter|↵)\s+(?:to\s+)?(?:confirm|select)|Esc\s+to\s+(?:cancel|exit)(?!,\s*\d)|Press enter to (?:continue|confirm)|\(y\/n\)|\[y\/N\]/i

const DIALOG_LABELS: Array<[RegExp, string]> = [
  [/trust (?:this|the files in this) folder|Is this a project you created or one you trust/i, 'Asks you to trust its folder'],
  [/Run this command\?|Approve once|Allow (?:command|this)|Do you want to (?:proceed|make this edit|run)|Would you like to run/i, 'Asks for your permission']
]

/**
 * agy's footer while it works: "esc to cancel" at the left of the line, then its
 * mode and model at the right ("esc to cancel      auto · Gemini 4 Carbon · high").
 * A dialog's footer puts its other keys right after, with no gap.
 */
const WORKING_FOOTER = /^[ \t]*esc to cancel[ \t]{2,}\S.*$/gim

/** What the screen is waiting for you to answer, or null. */
export function dialogOnScreen(screen: string): string | null {
  if (!DIALOG_FOOTER.test(screen)) return null
  const label = DIALOG_LABELS.find(([re]) => re.test(screen))?.[1]
  // Trust or permission wording is on screen: any footer counts, agy's working one
  // included, since agy starts on the question while its trust prompt is still up.
  if (label) return label
  return DIALOG_FOOTER.test(screen.replace(WORKING_FOOTER, '')) ? 'Waiting for you' : null
}

export function terminalEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
  // Launched from a terminal multiplexer, the CLIs would think they run inside it.
  for (const key of ['TMUX', 'TMUX_PANE', 'STY', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'TERM_SESSION_ID', 'ITERM_SESSION_ID', 'LC_TERMINAL', 'LC_TERMINAL_VERSION']) {
    delete env[key]
  }
  // Apps started from the Dock often have no locale, and the CLIs then draw ASCII instead of Unicode.
  if (!env.LANG && !env.LC_ALL && !env.LC_CTYPE) env.LANG = 'en_US.UTF-8'
  return env
}

export class TerminalManager {
  private readonly sessions = new Map<string, Session>()
  private readonly send: (id: string, data: string, reset: boolean) => void

  constructor(send: (id: string, data: string, reset: boolean) => void) {
    this.send = send
  }

  spawn(id: string, opts: TerminalSpawn, hooks: TerminalHooks): void {
    this.dispose(id)
    const mirror = new Terminal({ cols: COLS, rows: ROWS, scrollback: SCROLLBACK, allowProposedApi: true })
    const serializer = new SerializeAddon()
    mirror.loadAddon(serializer)
    const proc = pty.spawn(opts.file, opts.args, {
      name: 'xterm-256color',
      cols: COLS,
      rows: ROWS,
      cwd: opts.cwd,
      env: opts.env as Record<string, string>
    })
    const session: Session = {
      proc,
      mirror,
      serializer,
      hooks,
      startedAt: Date.now(),
      lastOutputAt: Date.now(),
      views: 0,
      attaching: null,
      exited: false,
      attention: null,
      attentionTimer: null,
      killTimer: null
    }
    this.sessions.set(id, session)

    // The mirror answers the CLI's queries; views in the window never do (see the renderer).
    mirror.onData((reply) => {
      if (!session.exited) proc.write(reply)
    })
    proc.onData((data) => {
      session.lastOutputAt = Date.now()
      mirror.write(data)
      if (session.attaching) session.attaching.push(data)
      else if (session.views > 0) this.send(id, data, false)
      this.scheduleAttentionCheck(session)
    })
    proc.onExit(({ exitCode }) => {
      session.exited = true
      if (session.killTimer) clearTimeout(session.killTimer)
      this.setAttention(session, null)
      const note = `\r\n\x1b[2m[${exitCode === 0 ? 'Session ended' : `Session ended (exit code ${exitCode})`}]\x1b[0m\r\n`
      mirror.write(note)
      if (session.views > 0 && !session.attaching) this.send(id, note, false)
      hooks.onExit(exitCode ?? null)
    })
  }

  has(id: string): boolean {
    return this.sessions.has(id)
  }

  isAlive(id: string): boolean {
    const s = this.sessions.get(id)
    return !!s && !s.exited
  }

  write(id: string, data: string): void {
    const s = this.sessions.get(id)
    if (s && !s.exited) s.proc.write(data)
  }

  /** Type text into the CLI as a paste, then press Enter. */
  submit(id: string, text: string): void {
    const s = this.sessions.get(id)
    if (!s || s.exited) return
    const bracketed = s.mirror.modes.bracketedPasteMode
    const body = bracketed ? `\x1b[200~${text}\x1b[201~` : text.replace(/\r?\n/g, ' ')
    s.proc.write(body)
    setTimeout(() => {
      if (!s.exited) s.proc.write('\r')
    }, 600)
  }

  resize(id: string, cols: number, rows: number): void {
    const s = this.sessions.get(id)
    if (!s || cols < 10 || rows < 4) return
    if (cols === s.mirror.cols && rows === s.mirror.rows) return
    s.mirror.resize(cols, rows)
    if (!s.exited) s.proc.resize(cols, rows)
  }

  /** A pane started showing this terminal: send it the current screen, then live output. */
  attach(id: string): void {
    const s = this.sessions.get(id)
    if (!s) {
      if (id) this.send(id, '\x1b[2m[This terminal was closed. Reopen the conversation to continue it.]\x1b[0m\r\n', true)
      return
    }
    s.views += 1
    if (s.attaching) return
    s.attaching = []
    // Wait until the mirror has parsed everything written so far, then snapshot it.
    s.mirror.write('', () => {
      const snapshot = s.serializer.serialize({ scrollback: SCROLLBACK })
      const pending = s.attaching ?? []
      s.attaching = null
      this.send(id, snapshot, true)
      for (const chunk of pending) this.send(id, chunk, false)
    })
  }

  detach(id: string): void {
    const s = this.sessions.get(id)
    if (s && s.views > 0) s.views -= 1
  }

  /** The visible screen as plain text (for readiness checks). */
  screenText(id: string): string {
    const s = this.sessions.get(id)
    if (!s) return ''
    const buffer = s.mirror.buffer.active
    const lines: string[] = []
    for (let i = buffer.viewportY; i < buffer.viewportY + s.mirror.rows; i++) {
      lines.push(buffer.getLine(i)?.translateToString(true) ?? '')
    }
    return lines.join('\n')
  }

  idleMs(id: string): number {
    const s = this.sessions.get(id)
    return s ? Date.now() - s.lastOutputAt : 0
  }

  ageMs(id: string): number {
    const s = this.sessions.get(id)
    return s ? Date.now() - s.startedAt : 0
  }

  /** End the CLI the way closing a terminal window does (hang-up), then force it. */
  kill(id: string): void {
    const s = this.sessions.get(id)
    if (!s || s.exited) return
    const pid = s.proc.pid
    try {
      process.kill(-pid, 'SIGHUP')
    } catch {
      try {
        s.proc.kill('SIGHUP')
      } catch {
        // already gone
      }
    }
    s.killTimer = setTimeout(() => {
      if (s.exited) return
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {
        try {
          s.proc.kill('SIGKILL')
        } catch {
          // already gone
        }
      }
    }, 3000)
  }

  /** Kill (if needed) and forget a terminal. */
  dispose(id: string): void {
    const s = this.sessions.get(id)
    if (!s) return
    this.kill(id)
    if (s.attentionTimer) clearTimeout(s.attentionTimer)
    this.sessions.delete(id)
    setTimeout(() => s.mirror.dispose(), 5000)
  }

  /** Dispose every terminal whose id starts with `prefix` (one run's terminals). */
  disposeWhere(prefix: string): void {
    for (const id of [...this.sessions.keys()]) if (id.startsWith(prefix)) this.dispose(id)
  }

  killAll(): void {
    for (const id of this.sessions.keys()) this.kill(id)
  }

  private scheduleAttentionCheck(session: Session): void {
    if (session.attentionTimer) return
    session.attentionTimer = setTimeout(() => {
      session.attentionTimer = null
      session.mirror.write('', () => {
        const buffer = session.mirror.buffer.active
        const lines: string[] = []
        for (let i = buffer.viewportY; i < buffer.viewportY + session.mirror.rows; i++) {
          lines.push(buffer.getLine(i)?.translateToString(true) ?? '')
        }
        this.setAttention(session, dialogOnScreen(lines.join('\n')))
      })
    }, 400)
  }

  private setAttention(session: Session, text: string | null): void {
    if (session.attention === text) return
    session.attention = text
    session.hooks.onAttention(text)
  }
}

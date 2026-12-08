import { useEffect, useRef } from 'react'
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { api } from '../lib'

/**
 * Replies to terminal queries (cursor position, device attributes, colours, ...).
 * The main process's mirror terminal already sends these to the CLI, so the
 * copies xterm.js generates here are dropped; only your typing goes through.
 */
const QUERY_REPLY =
  /^(?:\x1b\[\d+;\d+R|\x1b\[[?>=][\d;]*c|\x1b\[\?[\d;]*\$y|\x1b\[\?\d*u|\x1b\[\?99[67];\d+n|\x1b\[\d*n|\x1b\][0-9]+;[^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[\s\S]*?\x1b\\)+$/

const THEME: ITheme = {
  background: '#16171d',
  foreground: '#d8dae3',
  cursor: '#d8dae3',
  cursorAccent: '#16171d',
  selectionBackground: '#3b4261',
  black: '#1f2029',
  red: '#f7768e',
  green: '#9ece6a',
  yellow: '#e0af68',
  blue: '#7aa2f7',
  magenta: '#bb9af7',
  cyan: '#7dcfff',
  white: '#c0caf5',
  brightBlack: '#565f89',
  brightRed: '#ff7a93',
  brightGreen: '#b9f27c',
  brightYellow: '#ff9e64',
  brightBlue: '#7da6ff',
  brightMagenta: '#c7a9ff',
  brightCyan: '#a4daff',
  brightWhite: '#e5e9f7'
}

// One IPC listener, dispatched to the terminal views that are mounted.
const views = new Map<string, (data: string, reset: boolean) => void>()
let unsubscribe: (() => void) | null = null

function listen(id: string, cb: (data: string, reset: boolean) => void): () => void {
  views.set(id, cb)
  if (!unsubscribe) unsubscribe = api.onTerminalData((tid, data, reset) => views.get(tid)?.(data, reset))
  return () => {
    if (views.get(id) === cb) views.delete(id)
  }
}

interface Props {
  id: string
  /** Put the keyboard focus in this terminal when it appears. */
  autoFocus?: boolean
}

/** A live view of one agent's terminal. Typing goes straight to the CLI. */
export function TerminalView({ id, autoFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const term = new Terminal({
      fontFamily: '"SF Mono", Menlo, Monaco, monospace',
      fontSize: 12,
      lineHeight: 1.12,
      cursorBlink: true,
      scrollback: 5000,
      macOptionIsMeta: true,
      allowProposedApi: true,
      theme: THEME
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)

    let ready = false
    const stopListening = listen(id, (data, reset) => {
      if (reset) {
        term.reset()
        ready = true
      }
      if (ready) term.write(data)
    })
    const input = term.onData((data) => {
      if (!QUERY_REPLY.test(data)) api.terminalInput(id, data)
    })

    let lastSize = ''
    const fitNow = () => {
      if (!el.isConnected || el.clientWidth === 0 || el.clientHeight === 0) return
      try {
        fit.fit()
      } catch {
        return
      }
      const size = `${term.cols}x${term.rows}`
      if (size !== lastSize) {
        lastSize = size
        api.terminalResize(id, term.cols, term.rows)
      }
    }
    const observer = new ResizeObserver(() => fitNow())
    observer.observe(el)
    fitNow()
    api.terminalAttach(id)
    if (autoFocus) term.focus()

    return () => {
      observer.disconnect()
      input.dispose()
      stopListening()
      api.terminalDetach(id)
      term.dispose()
    }
  }, [id, autoFocus])

  return <div className="terminal-view" ref={ref} />
}

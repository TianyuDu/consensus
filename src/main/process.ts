import { spawn } from 'node:child_process'

export interface ProcessResult {
  code: number | null
  signal: NodeJS.Signals | null
  stderr: string
  spawnError: string | null
}

export interface ProcessHandle {
  stop(): void
  exited: Promise<ProcessResult>
}

export interface ProcessOptions {
  file: string
  args: string[]
  cwd: string
  env: NodeJS.ProcessEnv
  stdin: string | null
  timeoutMs: number
  onStdout(chunk: string): void
  onTimeout(): void
}

/**
 * Spawn a CLI in its own process group so that stopping it also stops any
 * helpers it started (Codex and Claude Code both spawn subprocesses).
 */
export function startProcess(opts: ProcessOptions): ProcessHandle {
  const child = spawn(opts.file, opts.args, {
    cwd: opts.cwd,
    env: opts.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: true
  })

  let stderr = ''
  let spawnError: string | null = null
  child.stdout?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => opts.onStdout(chunk))
  child.stderr?.setEncoding('utf8')
  child.stderr?.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-8000)
  })
  child.stdin?.on('error', () => {
    // The CLI may exit before reading stdin (EPIPE); the exit code tells the story.
  })
  child.stdin?.end(opts.stdin ?? undefined)

  const signalGroup = (signal: NodeJS.Signals) => {
    try {
      if (child.pid) process.kill(-child.pid, signal)
    } catch {
      try {
        child.kill(signal)
      } catch {
        // already gone
      }
    }
  }

  let killTimer: NodeJS.Timeout | undefined
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    signalGroup('SIGTERM')
    killTimer = setTimeout(() => signalGroup('SIGKILL'), 3000)
  }

  const timeout = setTimeout(() => {
    opts.onTimeout()
    stop()
  }, opts.timeoutMs)

  const exited = new Promise<ProcessResult>((resolve) => {
    let settled = false
    const done = (code: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      if (killTimer) clearTimeout(killTimer)
      resolve({ code, signal, stderr, spawnError })
    }
    child.on('error', (err) => {
      spawnError = err.message
      done(null, null)
    })
    child.on('close', (code, signal) => done(code, signal))
  })

  return { stop, exited }
}

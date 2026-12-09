import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Rectangle } from 'electron'

/**
 * How the app's window was left, kept across the restarts of one dev server.
 *
 * `electron-vite dev --watch` stops the app and starts it again each time the main process is
 * rebuilt. A restarted app that opened its window in front, in the middle of the main screen,
 * would land on top of whatever its developer is doing in another app. So the app notes where its
 * window is and whether it is the active app, and the next start under the same dev server reads
 * the note back.
 */
export interface WindowNote {
  /** The app was the active one, in front of the others. */
  active: boolean
  /** Where the window was, if there was one. */
  bounds?: Rectangle
}

export interface DevWindow {
  /** What the app this one replaces left behind, or null on a dev server's first start. */
  before: WindowNote | null
  save(note: WindowNote): void
}

/**
 * The dev server that started this app: its process id and start time, since ids are reused.
 * Null when it can't be told.
 */
function devServer(): string | null {
  try {
    const started = execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(process.ppid)], {
      encoding: 'utf8',
      timeout: 2000
    }).trim()
    return started ? `${process.ppid} ${started}` : null
  } catch {
    return null
  }
}

function rectangle(value: unknown): Rectangle | undefined {
  const r = value as Partial<Rectangle> | null
  if (!r || typeof r !== 'object') return undefined
  const { x, y, width, height } = r
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))
    ? { x: x!, y: y!, width: width!, height: height! }
    : undefined
}

/**
 * The note for this dev server, kept in the temp folder so the app's own data stays as it is.
 * Null outside `electron-vite dev`, where every start is one its user asked for.
 */
export function openDevWindow(tempDir: string): DevWindow | null {
  if (process.platform !== 'darwin' || !process.env.ELECTRON_RENDERER_URL) return null
  const server = devServer()
  if (!server) return null
  const file = path.join(tempDir, 'consensus-dev', `${process.ppid}.json`)

  let before: WindowNote | null = null
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { server?: unknown; active?: unknown; bounds?: unknown }
    if (saved.server === server) before = { active: saved.active === true, bounds: rectangle(saved.bounds) }
  } catch {
    // No note yet: this dev server is starting the app for the first time.
  }

  return {
    before,
    save(note) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, JSON.stringify({ server, ...note }))
      } catch {
        // Without the note the next restart opens in front, as a first start does.
      }
    }
  }
}

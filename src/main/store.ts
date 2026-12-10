import fs from 'node:fs'
import path from 'node:path'
import { runStatus, seatOf, type Run, type RunSummary, type Settings } from '../shared/types'

const ID_PATTERN = /^[A-Za-z0-9_-]+$/

/** What the app was called until 0.1.0-alpha.2, and so what its data folder is called on a Mac that ran it then. */
const FORMER_NAME = 'Consensus'

/**
 * The data folder of an install from before the app was renamed, if this Mac has one and has not
 * yet started a folder under the new name. Such an install keeps its folder where it is: the
 * agents' own conversations are filed under the workspace folders inside it, so moving it would
 * leave them unable to be reopened. null: use the folder with the app's name.
 *
 * A folder counts as started once it holds `runs`, which the app makes on its first launch.
 */
export function formerDataFolder(appData: string, name: string, exists: (file: string) => boolean = fs.existsSync): string | null {
  const started = (folder: string) => exists(path.join(folder, 'runs'))
  const former = path.join(appData, FORMER_NAME)
  return !started(path.join(appData, name)) && started(former) ? former : null
}

/** Runs are plain JSON files, one per run, in the app's userData folder. */
export class Store {
  readonly runsDir: string
  private readonly settingsFile: string

  constructor(root: string) {
    this.runsDir = path.join(root, 'runs')
    this.settingsFile = path.join(root, 'settings.json')
    fs.mkdirSync(this.runsDir, { recursive: true })
  }

  readSettings(): Partial<Settings> | null {
    try {
      return JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'))
    } catch {
      return null
    }
  }

  writeSettings(settings: Settings): void {
    this.atomicWrite(this.settingsFile, JSON.stringify(settings, null, 2))
  }

  private runFile(id: string): string {
    if (!ID_PATTERN.test(id)) throw new Error(`Invalid run id: ${id}`)
    return path.join(this.runsDir, `${id}.json`)
  }

  readRun(id: string): Run | null {
    try {
      return JSON.parse(fs.readFileSync(this.runFile(id), 'utf8')) as Run
    } catch {
      return null
    }
  }

  writeRun(run: Run): void {
    this.atomicWrite(this.runFile(run.id), JSON.stringify(run))
  }

  deleteRun(id: string): void {
    fs.rmSync(this.runFile(id), { force: true })
  }

  listRuns(): RunSummary[] {
    const summaries: RunSummary[] = []
    for (const name of fs.readdirSync(this.runsDir)) {
      if (!name.endsWith('.json')) continue
      const run = this.readRun(name.slice(0, -5))
      if (!run) continue
      summaries.push({
        id: run.id,
        question: run.question,
        createdAt: run.createdAt,
        panel: run.panel.map((seatId) => seatOf(run, seatId).agent),
        status: runStatus(run)
      })
    }
    return summaries.sort((a, b) => b.createdAt - a.createdAt)
  }

  private atomicWrite(file: string, content: string): void {
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, content)
    fs.renameSync(tmp, file)
  }
}

/** A run read from disk that is not executing any more cannot still be "running". */
export function settleInterrupted(run: Run): Run {
  const interrupted = (status: string) => status === 'running' || status === 'queued'
  for (const agent of Object.values(run.agents)) {
    if (agent && interrupted(agent.status)) {
      agent.status = 'stopped'
      agent.error = agent.error ?? 'Interrupted: the app was closed while this agent was running.'
    }
  }
  if (run.admin && interrupted(run.admin.status)) {
    run.admin.status = 'stopped'
    run.admin.error = run.admin.error ?? 'Interrupted: the app was closed while the administrator was running.'
  }
  return run
}

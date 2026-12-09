import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  AGENT_IDS,
  runStatus,
  type AdminRun,
  type AgentId,
  type AgentRun,
  type ModelUsage,
  type Run,
  type RunStatus,
  type Seat,
  type SeatSpec,
  type Settings,
  type StartRunInput,
  seatOf
} from '../shared/types'
import { randomUUID } from 'node:crypto'
import {
  DRIVERS,
  driverFor,
  parseJsonLoose,
  type AgentDriver,
  type InteractiveContext,
  type InvocationContext,
  type StreamSink
} from './agents'
import { agentEnv, splitArgs } from './env'
import { modelCatalog } from './models'
import { startProcess, type ProcessHandle, type ProcessResult } from './process'
import { ADMIN_SCHEMA, adminPrompt, normalizeReport, panelistPrompt } from './prompts'
import { settleInterrupted, type Store } from './store'
import { dialogOnScreen, terminalEnv, type TerminalManager } from './terminals'
import { sessionUsageReader } from './transcripts'

export interface OrchestratorDeps {
  store: Store
  /** Root for per-run scratch directories the agents run in. */
  tempRoot: string
  /**
   * Root for the persistent, empty folders of drivers with `sharedWorkdir`, and of
   * every agent in terminal mode (one per agent).
   */
  workspaceRoot: string
  /** Terminal mode: the real terminals the CLIs run in. */
  terminals: TerminalManager
  /** Claude Code: session-only settings adding a status line that records plan usage. */
  claudeSettings?(): string | null
  settings(): Settings
  resolveBin(id: AgentId): Promise<string | null>
  emit(run: Run): void
  runsChanged(): void
}

/** A seat id ("claude", "claude-2", ...) or 'admin'. */
type Key = string

interface ActiveRun {
  run: Run
  procs: Map<Key, ProcessHandle>
  stopRequested: Set<Key>
  adminStarted: boolean
  emitTimer: NodeJS.Timeout | null
  saveTimer: NodeJS.Timeout | null
  lastStatus: RunStatus
  /** Terminal mode: re-read an agent's latest finished reply from its session file. */
  capture: Map<Key, () => void>
  /** Terminal mode: seats that start one at a time, by CLI and folder (see takeTurn). */
  lines: Map<string, { last: Key; over: boolean; settled: Promise<void> }>
  /** The run was deleted: don't save or emit it any more. */
  discarded?: boolean
}

function terminalId(runId: string, key: Key): string {
  return `${runId}:${key}`
}

/**
 * The workspace folder a seat's CLI runs in. Seats of one CLI share a folder
 * when the CLI's sessions can be told apart by id (Claude); otherwise each seat
 * has its own ("codex", "codex-2"), because seats send identical prompts. The
 * administrator shares the CLI's first folder: its prompt is different.
 */
function workspaceName(driver: AgentDriver, key: Key): string {
  if (key === 'admin' || driver.interactive?.sharesWorkspace) return driver.id
  return key
}

const EMIT_INTERVAL_MS = 80
const SAVE_INTERVAL_MS = 1000

function newAgentRun(agentId: AgentId): AgentRun {
  return {
    agentId,
    status: 'queued',
    startedAt: null,
    endedAt: null,
    text: '',
    activity: [],
    model: null,
    error: null,
    costUsd: null,
    usage: null
  }
}

function isLive(agent: AgentRun | null | undefined): boolean {
  return !!agent && (agent.status === 'running' || agent.status === 'queued')
}

/** Record the tokens a CLI reports. Returns whether they changed. */
function setUsage(target: AgentRun, usage: ModelUsage[] | null): boolean {
  if (!usage || JSON.stringify(usage) === JSON.stringify(target.usage ?? null)) return false
  target.usage = usage
  return true
}

/** The model a CLI runs when none is chosen, where its own files say (for pricing tokens it reports without a model). */
function defaultModel(agent: AgentId, env: NodeJS.ProcessEnv): string {
  try {
    return modelCatalog(agent, env).models.find((m) => m.isDefault)?.id ?? ''
  } catch {
    return ''
  }
}

function makeRunId(): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')
  return `${stamp}-${crypto.randomBytes(3).toString('hex')}`
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Point the user at the sign-in command when a CLI fails because it isn't logged in. */
function withLoginHint(message: string, driver: AgentDriver): string {
  const looksLikeAuth = /\blog ?in\b|sign ?in|not logged|unauthori[sz]ed|authenticat|credential|api[ _-]?key|token (has )?expired|\b401\b/i
  if (!looksLikeAuth.test(message) || message.includes(driver.loginHint)) return message
  return `${message}\n\nIf ${driver.name} isn't signed in, run this in a terminal: ${driver.loginHint}`
}

function describeFailure(name: string, result: ProcessResult): string {
  if (result.spawnError) return `Couldn't start ${name}: ${result.spawnError}`
  const tail = result.stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/Reading additional input from stdin|disallowed by requirements/i.test(line))
    .slice(-6)
    .join('\n')
  const how = result.signal ? `was stopped (${result.signal})` : `exited with code ${result.code}`
  return tail ? `${name} ${how}:\n${tail}` : `${name} ${how} without giving an answer.`
}

/**
 * Runs panels: fans the question out to every selected agent in parallel, then
 * hands the finished answers (anonymised as Panelist A, B, ...) to the
 * administrator agent, which returns the consensus report.
 */
export class Orchestrator {
  private readonly active = new Map<string, ActiveRun>()
  /** The app is quitting: nothing new starts. */
  private stopping = false

  constructor(private readonly deps: OrchestratorDeps) {}

  get(id: string): Run | null {
    return this.active.get(id)?.run ?? null
  }

  async start(input: StartRunInput): Promise<Run> {
    const question = input.question.trim()
    const specs = input.seats.filter((s) => AGENT_IDS.includes(s.agent)).slice(0, 12)
    if (!question) throw new Error('Ask a question first.')
    if (specs.length === 0) throw new Error('Pick at least one agent for the panel.')
    if (!AGENT_IDS.includes(input.admin.agent)) throw new Error('Pick an administrator.')

    // Seat ids: the CLI id for its first seat, then "claude-2", "claude-3", ...
    const seats: Record<string, Seat> = {}
    const panel: string[] = []
    const count = new Map<AgentId, number>()
    for (const spec of specs) {
      const n = (count.get(spec.agent) ?? 0) + 1
      count.set(spec.agent, n)
      const id = n === 1 ? spec.agent : `${spec.agent}-${n}`
      seats[id] = { id, agent: spec.agent, model: spec.model, effort: spec.effort }
      panel.push(id)
    }
    const labels: Record<string, string> = {}
    shuffle(panel).forEach((seatId, i) => {
      labels[String.fromCharCode(65 + i)] = seatId
    })
    const run: Run = {
      id: makeRunId(),
      question,
      createdAt: Date.now(),
      research: input.research,
      mode: input.mode,
      ...(input.folder ? { folder: input.folder } : {}),
      panel,
      seats,
      labels,
      agents: {},
      adminAgent: input.admin.agent,
      adminModel: input.admin.model,
      adminEffort: input.admin.effort,
      admin: null
    }
    for (const id of panel) run.agents[id] = newAgentRun(seats[id].agent)

    // Only the panels still in progress keep their terminals open; finished ones
    // keep their answers, and their conversations can be reopened.
    for (const other of [...this.active.values()]) {
      if (runStatus(other.run) !== 'running') this.endSessions(other.run.id)
    }

    const state = this.track(run)
    this.deps.store.writeRun(run)
    this.deps.runsChanged()
    for (const id of panel) void this.runPanelist(state, id)
    return run
  }

  stopAgent(runId: string, key: Key): void {
    const state = this.active.get(runId)
    if (!state) return
    state.stopRequested.add(key)
    const handle = state.procs.get(key)
    if (handle) {
      handle.stop()
      return
    }
    if (this.deps.terminals.isAlive(terminalId(runId, key))) {
      this.deps.terminals.kill(terminalId(runId, key))
      return
    }
    // Not spawned yet: mark it stopped right away.
    const target = key === 'admin' ? state.run.admin : state.run.agents[key]
    if (target && isLive(target)) {
      target.status = 'stopped'
      target.endedAt = Date.now()
      this.touch(state, true)
      if (key !== 'admin') this.maybeStartAdmin(state)
    }
  }

  /** Stop waiting: stop the panelists that are still running and collect what is there. */
  summarizeNow(runId: string): void {
    const state = this.active.get(runId)
    if (!state || state.adminStarted) return
    for (const id of state.run.panel) {
      if (isLive(state.run.agents[id])) this.stopAgent(runId, id)
    }
    this.maybeStartAdmin(state)
  }

  /** Run the administrator again, optionally with a different agent. */
  rerunAdmin(runId: string, admin: SeatSpec): void {
    if (!AGENT_IDS.includes(admin.agent)) throw new Error('Unknown administrator.')
    let state = this.active.get(runId)
    if (!state) {
      const stored = this.deps.store.readRun(runId)
      if (!stored) throw new Error('That run no longer exists.')
      state = this.track(settleInterrupted(stored))
    }
    if (state.procs.has('admin')) return
    // Terminal mode: the new administrator replaces the previous one's terminal.
    this.deps.terminals.dispose(terminalId(runId, 'admin'))
    state.capture.delete('admin')
    state.run.adminAgent = admin.agent
    state.run.adminModel = admin.model
    state.run.adminEffort = admin.effort
    state.stopRequested.delete('admin')
    if (state.run.panel.some((id) => isLive(state.run.agents[id]))) {
      this.touch(state, true) // will start when the panel finishes
      return
    }
    state.adminStarted = false
    this.maybeStartAdmin(state)
  }

  stopAll(): void {
    this.stopping = true
    for (const state of this.active.values()) {
      for (const [key, handle] of state.procs) {
        state.stopRequested.add(key)
        handle.stop()
      }
    }
    this.deps.terminals.killAll()
  }

  private safeClaudeSettings(): string | null {
    try {
      return this.deps.claudeSettings?.() ?? null
    } catch (err) {
      console.error('Could not prepare the Claude status line', err)
      return null
    }
  }

  /** The run is being deleted: close its terminals and never save it again. */
  discard(runId: string): void {
    const state = this.active.get(runId)
    if (state) {
      state.discarded = true
      this.active.delete(runId)
    }
    this.deps.terminals.disposeWhere(`${runId}:`)
  }

  /** Terminal mode: close a run's terminals. Answers already collected are kept. */
  endSessions(runId: string): void {
    const state = this.active.get(runId)
    if (state) {
      for (const key of [...state.run.panel, 'admin' as const]) {
        const target = key === 'admin' ? state.run.admin : state.run.agents[key]
        // Agents that hadn't answered yet count as stopped, not failed.
        if (target && isLive(target) && this.deps.terminals.isAlive(terminalId(runId, key))) state.stopRequested.add(key)
      }
    }
    this.deps.terminals.disposeWhere(`${runId}:`)
  }

  /** Terminal mode: open an agent's saved conversation again, to keep talking to it. */
  async reopenSession(runId: string, key: Key): Promise<void> {
    let state = this.active.get(runId)
    if (!state) {
      const stored = this.deps.store.readRun(runId)
      if (!stored) throw new Error('That run no longer exists.')
      state = this.track(settleInterrupted(stored))
    }
    const target = key === 'admin' ? state.run.admin : state.run.agents[key]
    const agentId = key === 'admin' ? state.run.adminAgent : seatOf(state.run, key).agent
    const driver = DRIVERS[agentId]
    if (!target?.session || !driver.interactive) throw new Error(`There is no saved ${driver.name} conversation to reopen.`)
    const id = terminalId(runId, key)
    if (this.deps.terminals.isAlive(id)) return
    const [env, bin] = await Promise.all([agentEnv(), this.deps.resolveBin(agentId)])
    if (!bin) throw new Error(`${driver.name} isn't installed.`)
    const resumeArgs = (driverFor(agentId, bin).interactive ?? driver.interactive).resumeArgs(target.session.id)
    fs.mkdirSync(target.session.cwd, { recursive: true })
    const live = state
    // The conversation's tokens keep counting while you talk to it.
    const usage = sessionUsageReader(agentId, target.session.id, target.startedAt ?? live.run.createdAt, env)
    const refreshUsage = () => {
      try {
        if (setUsage(target, usage.poll())) this.touch(live)
      } catch (err) {
        console.error(`[${agentId}] reading the session's tokens failed`, err)
      }
    }
    let usageTimer: NodeJS.Timeout | null = null
    this.deps.terminals.spawn(
      id,
      { file: bin, args: resumeArgs, cwd: target.session.cwd, env: terminalEnv(env) },
      {
        onExit: () => {
          if (usageTimer) clearInterval(usageTimer)
          refreshUsage()
          target.terminal = { id, alive: false }
          target.attention = null
          this.touch(live, true)
          this.release(live)
        },
        onAttention: (text) => {
          target.attention = text
          this.touch(live, true)
        }
      }
    )
    target.terminal = { id, alive: true }
    this.touch(live, true)
    usageTimer = setInterval(refreshUsage, 2000)
  }

  // -------------------------------------------------------------------------

  private track(run: Run): ActiveRun {
    const state: ActiveRun = {
      run,
      procs: new Map(),
      stopRequested: new Set(),
      adminStarted: run.admin !== null,
      emitTimer: null,
      saveTimer: null,
      lastStatus: runStatus(run),
      capture: new Map(),
      lines: new Map()
    }
    this.active.set(run.id, state)
    return state
  }

  private async runPanelist(state: ActiveRun, seatId: string): Promise<void> {
    const settings = this.deps.settings()
    const seat = seatOf(state.run, seatId)
    const agentSettings = settings.agents[seat.agent]
    await this.execute(state, seatId, state.run.agents[seatId]!, DRIVERS[seat.agent], {
      role: 'panelist',
      prompt: panelistPrompt(state.run.question, state.run.research, settings.askForRanking, !!state.run.folder),
      folder: state.run.folder,
      research: state.run.research,
      model: seat.model || agentSettings.model.trim(),
      effort: seat.effort,
      extraArgs: splitArgs(agentSettings.extraArgs)
    })
    this.maybeStartAdmin(state)
    // A panelist stopped late can outlive the administrator; whoever finishes last releases the run.
    const admin = state.run.admin
    if (admin && admin.status !== 'running' && admin.status !== 'queued') this.release(state)
  }

  private maybeStartAdmin(state: ActiveRun): void {
    if (state.adminStarted) return
    if (state.run.panel.some((id) => isLive(state.run.agents[id]))) return
    state.adminStarted = true
    void this.runAdmin(state)
  }

  private async runAdmin(state: ActiveRun): Promise<void> {
    const { run } = state
    const settings = this.deps.settings()
    // Terminal mode: you may have kept talking to a panelist; use its latest reply.
    for (const id of run.panel) state.capture.get(id)?.()
    const answered = Object.entries(run.labels)
      .filter(([, id]) => run.agents[id]?.status === 'done' && run.agents[id]!.text.trim())
      .sort(([a], [b]) => a.localeCompare(b))

    const admin: AdminRun = {
      ...newAgentRun(run.adminAgent),
      report: null,
      panelists: answered.map(([label]) => label)
    }
    run.admin = admin

    if (answered.length === 0) {
      admin.status = 'error'
      admin.error = 'No panelist produced an answer, so there was nothing to collect.'
      admin.endedAt = Date.now()
      this.touch(state, true)
      this.release(state)
      return
    }

    const driver = DRIVERS[run.adminAgent]
    const adminSettings = settings.agents[run.adminAgent]
    const result = await this.execute(
      state,
      'admin',
      admin,
      driver,
      {
        role: 'admin',
        prompt: adminPrompt(
          run.question,
          answered.map(([label, id]) => ({ label, text: run.agents[id]!.text }))
        ),
        research: false,
        model: run.adminModel || adminSettings.model.trim(),
        effort: run.adminEffort ?? '',
        extraArgs: splitArgs(adminSettings.extraArgs),
        schema: driver.structuredOutput ? ADMIN_SCHEMA : undefined
      },
      {
        holdDone: true,
        // Terminal mode: if the first reply wasn't the report, you can ask again in its terminal.
        onLaterReply: () => {
          if (!admin.report) this.applyAdminReport(state, admin)
        }
      }
    )

    if (result.ok) this.applyAdminReport(state, admin, result.structured)
    this.release(state)
  }

  private applyAdminReport(state: ActiveRun, admin: AdminRun, structured?: unknown): void {
    const report = normalizeReport(structured ?? parseJsonLoose(admin.text), admin.panelists)
    if (report && (report.factors.length > 0 || report.summary_markdown || report.estimates?.length)) {
      admin.report = report
      admin.status = 'done'
      admin.error = null
    } else {
      admin.status = 'error'
      admin.error =
        state.run.mode === 'terminal'
          ? 'The administrator did not return the expected JSON. Its reply is under "Raw". You can ask it again in its terminal, or run it again.'
          : 'The administrator did not return the expected JSON. Its raw output is under "Raw".'
    }
    admin.endedAt = Date.now()
    this.touch(state, true)
  }

  /** Spawn one CLI, stream its output into `target`, and wait for it to exit. */
  private async execute(
    state: ActiveRun,
    key: Key,
    target: AgentRun,
    driver: AgentDriver,
    base: Omit<InvocationContext, 'cwd'>,
    options: { holdDone?: boolean; onLaterReply?: (text: string) => void } = {}
  ): Promise<{ ok: boolean; structured?: unknown }> {
    if (state.run.mode === 'terminal') return this.executeInTerminal(state, key, target, driver, base, options)
    const settings = this.deps.settings()
    const timeoutMs = Math.max(1, settings.timeoutMinutes) * 60_000
    const cwd = path.join(this.deps.tempRoot, state.run.id, key)
    fs.rmSync(cwd, { recursive: true, force: true })
    fs.mkdirSync(cwd, { recursive: true })

    if (state.stopRequested.has(key)) {
      target.status = 'stopped'
      target.endedAt = Date.now()
      this.touch(state, true)
      return { ok: false }
    }

    Object.assign(target, {
      status: 'running',
      startedAt: Date.now(),
      endedAt: null,
      text: '',
      activity: [],
      error: null,
      costUsd: null,
      usage: null
    } satisfies Partial<AgentRun>)
    this.touch(state, true)

    let settled = false
    let ok = false
    let structured: unknown
    // For tokens the CLI reports without naming the model: the model chosen, or the CLI's default.
    let usageModel = base.model
    // The CLI's own session, when its tokens are recorded there and not in its output.
    let usageSession: string | null = null
    const sink: StreamSink = {
      setText: (text) => {
        if (settled) return
        target.text = text
        this.touch(state)
      },
      activity: (kind, text) => {
        const clean = text.trim()
        if (!clean) return
        target.activity.push({ at: Date.now(), kind, text: clean.length > 4000 ? `${clean.slice(0, 4000)}…` : clean })
        this.touch(state)
      },
      setModel: (model) => {
        target.model = model
        this.touch(state)
      },
      setCost: (usd) => {
        target.costUsd = usd
      },
      setUsage: (usage) => {
        if (setUsage(target, usage.map((u) => (u.model ? u : { ...u, model: usageModel })))) this.touch(state)
      },
      setSession: (id) => {
        usageSession = id
      },
      finish: (text, structuredOutput) => {
        if (settled) return
        settled = true
        ok = true
        structured = structuredOutput
        target.text = text
        if (!options.holdDone) {
          target.status = 'done'
          target.endedAt = Date.now()
        }
        this.touch(state, true)
      },
      fail: (message) => {
        if (settled) return
        settled = true
        target.status = 'error'
        target.error = withLoginHint(message, driver)
        target.endedAt = Date.now()
        this.touch(state, true)
      }
    }

    const ctx: InvocationContext = { ...base, cwd }
    const [env, bin] = await Promise.all([agentEnv(), this.deps.resolveBin(driver.id)])
    driver = driverFor(driver.id, bin)
    if (!usageModel) usageModel = defaultModel(driver.id, env)
    if (state.stopRequested.has(key)) {
      // Stopped while we were resolving the command: don't start it at all.
      settled = true
      target.status = 'stopped'
      target.endedAt = Date.now()
      this.touch(state, true)
      return { ok: false }
    }
    if (!bin) {
      sink.fail(
        `${driver.name} isn't installed: the "${driver.bin}" command wasn't found. Install it, or set its path in Settings.`
      )
      return { ok: false }
    }

    let invocation
    let workdir = cwd
    try {
      invocation = driver.invocation(ctx)
      if (driver.sharedWorkdir) {
        workdir = path.join(this.deps.workspaceRoot, workspaceName(driver, key))
        fs.mkdirSync(workdir, { recursive: true })
      } else if (ctx.folder) {
        // The folder the user chose. The driver's own files stay in the scratch folder.
        workdir = ctx.folder
      }
    } catch (err) {
      sink.fail(`Couldn't prepare ${driver.name}: ${(err as Error).message}`)
      return { ok: false }
    }
    const parser = driver.parser(ctx, sink)
    let timedOut = false
    const handle = startProcess({
      file: bin,
      args: invocation.args,
      cwd: workdir,
      env: { ...invocation.envDefaults, ...env, ...invocation.env },
      stdin: invocation.stdin,
      timeoutMs,
      onStdout: (chunk) => {
        try {
          parser.write(chunk)
        } catch (err) {
          console.error(`[${driver.id}] parser error`, err)
        }
      },
      onTimeout: () => {
        timedOut = true
      }
    })
    state.procs.set(key, handle)
    if (state.stopRequested.has(key)) handle.stop()

    const result = await handle.exited
    state.procs.delete(key)
    try {
      parser.close(result.code)
    } catch (err) {
      console.error(`[${driver.id}] parser close error`, err)
    }
    if (usageSession && !target.usage) {
      try {
        const reader = sessionUsageReader(driver.id, usageSession, target.startedAt ?? Date.now(), env)
        if (setUsage(target, reader.poll())) this.touch(state, true)
      } catch (err) {
        console.error(`[${driver.id}] reading the session's tokens failed`, err)
      }
    }

    if (!settled) {
      if (state.stopRequested.has(key)) {
        settled = true
        target.status = 'stopped'
        target.endedAt = Date.now()
        this.touch(state, true)
      } else if (timedOut) {
        sink.fail(`Stopped after ${settings.timeoutMinutes} min without finishing. You can raise the limit in Settings.`)
      } else if (result.code === 0 && target.text.trim()) {
        sink.finish(target.text)
      } else {
        sink.fail(describeFailure(driver.name, result))
      }
    }
    return { ok, structured }
  }

  /**
   * Terminal mode: start the CLI interactively in a real terminal, give it the
   * prompt like a person would, and read its reply from its own session file.
   * Resolves once the first reply is in (or the CLI closes); the terminal stays
   * open afterwards, so you can keep talking to the agent.
   */
  private async executeInTerminal(
    state: ActiveRun,
    key: Key,
    target: AgentRun,
    driver: AgentDriver,
    base: Omit<InvocationContext, 'cwd'>,
    options: { holdDone?: boolean; onLaterReply?: (text: string) => void }
  ): Promise<{ ok: boolean }> {
    const id = terminalId(state.run.id, key)
    const markStopped = () => {
      target.status = 'stopped'
      target.endedAt = Date.now()
      target.attention = null
      this.touch(state, true)
    }
    const fail = (message: string) => {
      target.status = 'error'
      target.error = withLoginHint(message, driver)
      target.endedAt = Date.now()
      target.attention = null
      this.touch(state, true)
    }

    if (state.stopRequested.has(key)) {
      markStopped()
      return { ok: false }
    }

    const [baseEnv, bin] = await Promise.all([agentEnv(), this.deps.resolveBin(driver.id)])
    if (state.stopRequested.has(key)) {
      markStopped()
      return { ok: false }
    }
    if (!bin) {
      fail(`${driver.name} isn't installed: the "${driver.bin}" command wasn't found. Install it, or set its path in Settings.`)
      return { ok: false }
    }
    driver = driverFor(driver.id, bin)
    const spec = driver.interactive
    if (!spec) {
      fail(`${driver.name} can't run in a terminal yet. To include it, switch Settings → "Run agents" to the background.`)
      return { ok: false }
    }

    // A panelist runs in the folder the user chose, if any; otherwise in its own empty workspace.
    const cwd = base.folder ?? path.join(this.deps.workspaceRoot, workspaceName(driver, key))

    // In a folder the user chose, seats of one CLI send the same prompt from the same place. Unless
    // the CLI lets the app choose its session id, nothing in its session files says which seat a
    // conversation belongs to. So those seats start one at a time (see takeTurn).
    const endTurn = base.folder && !spec.sharesWorkspace ? await this.takeTurn(state, `${driver.id}\n${cwd}`, key, target) : () => {}
    if (state.stopRequested.has(key) || state.discarded || this.stopping) {
      endTurn()
      markStopped()
      return { ok: false }
    }

    Object.assign(target, {
      status: 'running',
      startedAt: Date.now(),
      endedAt: null,
      text: '',
      activity: [],
      error: null,
      costUsd: null,
      usage: null,
      terminal: null,
      attention: null,
      session: null
    } satisfies Partial<AgentRun>)
    this.touch(state, true)

    const ctx: InteractiveContext = {
      role: base.role,
      prompt: base.prompt,
      research: base.research,
      model: base.model,
      effort: base.effort,
      extraArgs: base.extraArgs,
      cwd,
      folder: base.folder,
      sessionId: randomUUID(),
      claudeSettings: driver.id === 'claude' ? (this.safeClaudeSettings() ?? undefined) : undefined
    }
    let args: string[]
    try {
      if (!base.folder) fs.mkdirSync(cwd, { recursive: true })
      args = spec.args(ctx)
    } catch (err) {
      endTurn()
      fail(`Couldn't prepare ${driver.name}: ${(err as Error).message}`)
      return { ok: false }
    }
    const env = terminalEnv({ ...spec.envDefaults?.(ctx), ...baseEnv, ...spec.env?.(ctx) })
    const terminals = this.deps.terminals
    const reader = spec.reader(ctx, Date.now(), env)

    return new Promise((resolve) => {
      let answered = false
      let typed = spec.promptVia === 'arg'
      let timer: NodeJS.Timeout | null = null
      let resolved = false
      const finish = (ok: boolean) => {
        if (resolved) return
        resolved = true
        resolve({ ok })
      }

      const capture = () => {
        let reply
        try {
          reply = reader.poll()
        } catch (err) {
          console.error(`[${driver.id}] reading session failed`, err)
          return
        }
        // This seat's conversation is found: the next seat in its line can start.
        if (reply.found) endTurn()
        if (reply.sessionId && !target.session) {
          target.session = { id: reply.sessionId, cwd }
          this.touch(state)
        }
        // The count keeps growing while you talk to the agent, even once its answer is collected.
        if (setUsage(target, reply.usage)) this.touch(state)
        if (!reply.reply || reply.reply === target.text) return
        // A CLI whose session file doesn't mark the end of a turn (Gemini): take
        // the reply only once its screen shows it has finished, with no dialog up.
        if (spec.idle && terminals.isAlive(id)) {
          const screen = terminals.screenText(id)
          if (!spec.idle(screen) || dialogOnScreen(screen)) return
        }
        if (!answered) {
          answered = true
          target.text = reply.reply
          if (!options.holdDone) {
            target.status = 'done'
            target.endedAt = Date.now()
          }
          this.touch(state, true)
          finish(true)
          return
        }
        // A later reply (you kept talking to the agent in its terminal). Panelists'
        // answers are frozen once the administrator has collected them.
        if (key !== 'admin' && state.adminStarted) return
        target.text = reply.reply
        this.touch(state, true)
        options.onLaterReply?.(reply.reply)
      }
      state.capture.set(key, capture)

      try {
        terminals.spawn(
          id,
          { file: bin, args, cwd, env },
          {
            onExit: (code) => {
              if (timer) clearInterval(timer)
              capture() // a reply written just before it closed
              endTurn()
              target.terminal = { id, alive: false }
              target.attention = null
              if (!answered) {
                if (state.stopRequested.has(key)) markStopped()
                else fail(`${driver.name} closed before answering${code ? ` (exit code ${code})` : ''}.`)
              } else {
                this.touch(state, true)
              }
              finish(answered)
              this.release(state)
            },
            onAttention: (text) => {
              target.attention = text
              this.touch(state, true)
            }
          }
        )
      } catch (err) {
        endTurn()
        fail(`Couldn't start ${driver.name}: ${(err as Error).message}`)
        finish(false)
        return
      }
      target.terminal = { id, alive: true }
      this.touch(state, true)

      timer = setInterval(() => {
        if (!terminals.isAlive(id)) return
        if (!typed) {
          // Type the prompt once the CLI's input box is up. Never while it is asking
          // you something (a trust or permission prompt): that is yours to answer.
          const screen = terminals.screenText(id)
          if (target.attention || dialogOnScreen(screen)) return
          const ready = spec.ready?.(screen) && terminals.idleMs(id) > 800
          const settledLongAgo = terminals.ageMs(id) > 25_000 && terminals.idleMs(id) > 3000
          if (ready || settledLongAgo) {
            typed = true
            terminals.submit(id, ctx.prompt)
          }
          return
        }
        capture()
      }, 1000)
    })
  }

  /**
   * Terminal mode: wait for this seat's turn to start, in a line of seats that
   * only the order they start in can tell apart: the same CLI, sending the same
   * prompt from the same folder, with sessions the app can't name. Started
   * together, a seat could be matched to its neighbour's conversation and be
   * credited with that model's answer. A seat's turn is over once its own
   * conversation has been found in the CLI's files, or its terminal has closed.
   * Resolves when the turn begins, with the function that ends it.
   */
  private async takeTurn(state: ActiveRun, line: string, key: Key, target: AgentRun): Promise<() => void> {
    const ahead = state.lines.get(line)
    let endTurn: () => void = () => {}
    const turn = new Promise<void>((resolve) => (endTurn = resolve))
    const mine = { last: key, over: false, settled: (ahead?.settled ?? Promise.resolve()).then(() => turn) }
    void mine.settled.then(() => (mine.over = true))
    state.lines.set(line, mine)
    if (ahead && !ahead.over) {
      target.waitsFor = ahead.last
      this.touch(state, true)
      await ahead.settled
      target.waitsFor = null
    }
    return endTurn
  }

  // -------------------------------------------------------------------------
  // change propagation

  private touch(state: ActiveRun, immediate = false): void {
    if (state.discarded) return
    if (immediate) {
      this.flushEmit(state)
      this.save(state)
      return
    }
    if (!state.emitTimer) state.emitTimer = setTimeout(() => this.flushEmit(state), EMIT_INTERVAL_MS)
    if (!state.saveTimer) state.saveTimer = setTimeout(() => this.save(state), SAVE_INTERVAL_MS)
  }

  private flushEmit(state: ActiveRun): void {
    if (state.emitTimer) {
      clearTimeout(state.emitTimer)
      state.emitTimer = null
    }
    this.deps.emit(state.run)
    const status = runStatus(state.run)
    if (status !== state.lastStatus) {
      state.lastStatus = status
      this.deps.runsChanged()
    }
  }

  private save(state: ActiveRun): void {
    if (state.saveTimer) {
      clearTimeout(state.saveTimer)
      state.saveTimer = null
    }
    if (state.discarded) return
    try {
      this.deps.store.writeRun(state.run)
    } catch (err) {
      console.error('Failed to save run', err)
    }
  }

  /** The run is finished: persist it, stop tracking it, remove its scratch dirs. */
  private release(state: ActiveRun): void {
    if (state.procs.size > 0) return
    // Terminal mode: keep tracking while any of its terminals is open (later replies, prompts).
    const keys: Key[] = [...state.run.panel, 'admin']
    if (keys.some((key) => this.deps.terminals.isAlive(terminalId(state.run.id, key)))) return
    if (runStatus(state.run) === 'running') return
    this.flushEmit(state)
    this.save(state)
    this.active.delete(state.run.id)
    fs.rm(path.join(this.deps.tempRoot, state.run.id), { recursive: true, force: true }, () => {})
  }
}

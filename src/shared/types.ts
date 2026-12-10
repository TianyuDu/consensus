// Types shared by the main process (Node) and the renderer (React).

export type AgentId = 'claude' | 'codex' | 'gemini' | 'kimi'
export const AGENT_IDS: AgentId[] = ['claude', 'codex', 'gemini', 'kimi']

export interface AgentInfo {
  id: AgentId
  name: string
  vendor: string
  bin: string
  /** Absolute path of the CLI, or null when it is not installed. */
  path: string | null
  version: string | null
  /** A newer version of the CLI is published, and the command that installs it. null: up to date or unknown. */
  update: { version: string; command: string } | null
  installed: boolean
  /** Whether this integration has been verified end to end (flags + output parsing). */
  verified: boolean
  /** Short caveat shown in the UI (login changes, policy limits, ...). */
  note: string | null
  /** Can run interactively in a terminal (terminal mode). */
  terminal: boolean
  /** Models this CLI offers (from its own config or cache where it has one), for the composer. */
  models: ModelOption[]
  /** Effort levels the CLI accepts when no specific model is chosen. Empty = no effort control. */
  efforts: string[]
}

export interface ModelOption {
  /** Value passed to the CLI's model flag. */
  id: string
  label: string
  /** Effort levels this model accepts (empty: none). */
  efforts: string[]
  /** The CLI's own default model. */
  isDefault?: boolean
}

/** What one seat on the panel runs: an agent CLI, optionally with a model and an effort. */
export interface SeatSpec {
  agent: AgentId
  /** Passed to the CLI's model flag. '' = the default model in Settings, or the CLI's own. */
  model: string
  /** Reasoning effort. '' = the CLI's default. */
  effort: string
}

/** A seat in a run. A panel can seat the same CLI several times with different models or efforts. */
export interface Seat extends SeatSpec {
  /** Id within the run: the CLI id for its first seat ("claude"), then "claude-2", "claude-3", ... */
  id: string
}

export interface AgentSettings {
  /** Selected by default when composing a new panel. */
  enabled: boolean
  /** Optional model override passed to the CLI (empty = the CLI's default). */
  model: string
  /** Optional absolute path override for the CLI binary. */
  binPath: string
  /** Extra CLI arguments, space separated, appended to every invocation. */
  extraArgs: string
}

/**
 * How the agent CLIs run:
 * - terminal: each CLI runs interactively in a real terminal in the window (like Orca);
 *   you can watch it, answer its prompts and keep chatting. Answers are read from
 *   the CLIs' own session files.
 * - headless: each CLI runs in its non-interactive print mode in the background.
 */
export type RunMode = 'terminal' | 'headless'

export interface Settings {
  agents: Record<AgentId, AgentSettings>
  adminAgent: AgentId
  research: boolean
  askForRanking: boolean
  timeoutMinutes: number
  runMode: RunMode
}

export type AgentStatus = 'queued' | 'running' | 'done' | 'error' | 'stopped'

export type ActivityKind = 'search' | 'fetch' | 'tool' | 'note' | 'error'

export interface ActivityItem {
  at: number
  kind: ActivityKind
  text: string
}

/** The tokens one model used in an agent's conversation, as the agent's CLI recorded them. */
export interface ModelUsage {
  /** The model as the CLI names it ("claude-opus-5-5", "gpt-6.2-astra", "kimi-code/k3.1-pro"). '' = not reported. */
  model: string
  /** Input tokens that were neither read from the prompt cache nor written to it. */
  input: number
  /** Input tokens read from the prompt cache. */
  cacheRead: number
  /** Input tokens written to the prompt cache. */
  cacheWrite: number
  /** The part of `cacheWrite` kept for the longer period (an hour on Claude), which costs more. */
  cacheWriteLong?: number
  /** Output tokens, reasoning included. */
  output: number
  /** The part of `output` spent on reasoning, when the CLI says. */
  reasoning?: number
  /** What the CLI itself says these tokens cost (Claude Code does). Otherwise the cost is estimated from list prices. */
  costUsd?: number
}

export interface AgentRun {
  agentId: AgentId
  status: AgentStatus
  startedAt: number | null
  endedAt: number | null
  /** Live text while running; the final answer once done. */
  text: string
  activity: ActivityItem[]
  model: string | null
  error: string | null
  costUsd: number | null
  /**
   * Tokens the conversation has used so far, one entry per model. null: the CLI
   * recorded none. Missing: a run saved before tokens were collected.
   */
  usage?: ModelUsage[] | null
  /** Terminal mode: the live terminal showing this CLI. */
  terminal?: { id: string; alive: boolean } | null
  /** Terminal mode: the CLI is waiting for you (a permission prompt, a question). */
  attention?: string | null
  /**
   * Terminal mode: this seat starts once that seat (its id) is under way. Seats of
   * one CLI in the same folder start one at a time, so each keeps its own conversation.
   */
  waitsFor?: string | null
  /** Terminal mode: the CLI's own session, so the conversation can be reopened. */
  session?: { id: string; cwd: string } | null
}

export interface MatrixPosition {
  /** Anonymous panelist label ("A", "B", ...). */
  panelist: string
  /** 1 = most important. null = the panelist did not mention this factor. */
  rank: number | null
  note: string
}

export interface MatrixFactor {
  name: string
  description: string
  positions: MatrixPosition[]
}

/** One panelist's estimate of a quantity: an 80% range and a most likely value. */
export interface EstimatePosition {
  /** Anonymous panelist label ("A", "B", ...). */
  panelist: string
  /** In the quantity's unit; null = not given. All three null = no estimate. */
  low: number | null
  likely: number | null
  high: number | null
  /** The assumptions behind the estimate, or why the panelist gave none ('' = it did not address the quantity). */
  note: string
}

/** A number the question asks for, as each panelist estimated it. */
export interface EstimateQuantity {
  name: string
  /** Every value is in this unit. Quantities with the same unit share an axis. */
  unit: string
  positions: EstimatePosition[]
}

/** How far the panelists agree, as the administrator rated it on the scale in `consensus.ts`. */
export interface ConsensusRating {
  /** 0 (they contradict each other) to 100 (the same answer). null: not rated, or only one panelist answered. */
  score: number | null
  /** One sentence: the main thing the panelists agree on and the main thing they differ on. */
  reason: string
}

export interface AdminReport {
  summary_markdown: string
  factors: MatrixFactor[]
  /** Numeric questions only. Reports saved before estimates existed have none. */
  estimates?: EstimateQuantity[]
  /** Reports saved before the consensus score existed have none. */
  consensus?: ConsensusRating
  disagreements: { topic: string; detail: string }[]
  unique_insights: { panelist: string; point: string }[]
  admin_additions: string[]
}

export interface AdminRun extends AgentRun {
  report: AdminReport | null
  /** Panelist labels the administrator was given. */
  panelists: string[]
}

export interface Run {
  id: string
  question: string
  createdAt: number
  research: boolean
  /** How the agents ran. Runs saved before terminal mode existed have none (headless). */
  mode?: RunMode
  /** The folder the panelists ran in and could read. None: each ran in an empty folder of the app's. */
  folder?: string
  /** Seat ids, in display order. */
  panel: string[]
  /** Seat id -> what it runs. Runs saved before seats existed have none: their seat ids are agent ids. */
  seats?: Record<string, Seat>
  /** Anonymous label -> seat id. The administrator only ever sees the labels. */
  labels: Record<string, string>
  /** Seat id -> that seat's run. */
  agents: Record<string, AgentRun>
  adminAgent: AgentId
  /** Model and effort the administrator ran with ('' = defaults). */
  adminModel?: string
  adminEffort?: string
  /** null while the administrator is still waiting for panelists. */
  admin: AdminRun | null
}

/** One usage window of a subscription (e.g. "5 hours", "Week"). */
export interface QuotaWindow {
  label: string
  /** 0–100 */
  usedPercent: number
  /** When the window resets (ms since epoch), if known. */
  resetsAt: number | null
}

/** How much of a subscription's usage limits is used, as the CLI reports it. */
export interface AgentQuota {
  agent: AgentId
  windows: QuotaWindow[]
  /** Plan name when the CLI reports it (e.g. "plus"). */
  plan: string | null
  /** The signed-in account as the CLI itself reports it: an email, or a nickname where it has no email. */
  account?: string | null
  /** When these numbers were reported (ms since epoch). */
  asOf: number | null
  /** Where the numbers come from. */
  source: string
  /** Why there are no numbers yet, or an extra detail. */
  note: string | null
}

export type RunStatus = 'running' | 'done' | 'error'

export interface RunSummary {
  id: string
  question: string
  createdAt: number
  panel: AgentId[]
  status: RunStatus
}

export interface StartRunInput {
  question: string
  seats: SeatSpec[]
  research: boolean
  admin: SeatSpec
  mode: RunMode
  /** Absolute path of a folder for the panelists to run in and read ('' or missing: none). */
  folder?: string
}

export type MenuAction = 'new' | 'settings'

export interface PosteriorApi {
  detectAgents(refresh?: boolean): Promise<AgentInfo[]>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<Settings>
  listRuns(): Promise<RunSummary[]>
  getRun(id: string): Promise<Run | null>
  deleteRun(id: string): Promise<void>
  startRun(input: StartRunInput): Promise<Run>
  stopAgent(runId: string, seatId: string): Promise<void>
  summarizeNow(runId: string): Promise<void>
  rerunAdmin(runId: string, admin: SeatSpec): Promise<void>
  revealRunsFolder(): Promise<void>
  /** Ask the user for a folder with the system's dialog. null: cancelled. */
  chooseFolder(current?: string): Promise<string | null>
  /** Plan usage per installed agent CLI (Kimi's is fetched live; refresh skips the short cache). */
  getQuotas(refresh?: boolean): Promise<AgentQuota[]>
  /** Close every terminal of a run (the CLIs exit; answers already collected are kept). */
  endSessions(runId: string): Promise<void>
  /** Open an agent's saved conversation again in a terminal (claude --resume, codex resume, kimi -S). */
  reopenSession(runId: string, seatId: string): Promise<void>
  /** Show a terminal in a pane: the main process replies with a snapshot (reset) and then live output. */
  terminalAttach(id: string): void
  terminalDetach(id: string): void
  terminalInput(id: string, data: string): void
  terminalResize(id: string, cols: number, rows: number): void
  onTerminalData(cb: (id: string, data: string, reset: boolean) => void): () => void
  onRunUpdate(cb: (run: Run) => void): () => void
  onRunsChanged(cb: () => void): () => void
  onMenu(cb: (action: MenuAction) => void): () => void
}

/** The seat behind a seat id (runs saved before seats existed: the seat id is the agent id). */
export function seatOf(run: Run, seatId: string): Seat {
  const seat = run.seats?.[seatId]
  if (seat) return seat
  const agent = (run.agents[seatId]?.agentId ?? seatId) as AgentId
  return { id: seatId, agent, model: '', effort: '' }
}

/** "opus · high", or '' when the seat uses the defaults ("kimi-code/k3" shows as "k3"). */
export function seatDetail(seat: SeatSpec): string {
  return [seat.model.replace(/^[\w.-]+\//, ''), seat.effort].filter(Boolean).join(' · ')
}

export function runStatus(run: Run): RunStatus {
  const panel = Object.values(run.agents)
  if (panel.some((a) => a && (a.status === 'running' || a.status === 'queued'))) return 'running'
  if (!run.admin) return 'error'
  if (run.admin.status === 'running' || run.admin.status === 'queued') return 'running'
  return run.admin.status === 'done' && run.admin.report ? 'done' : 'error'
}

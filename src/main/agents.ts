import fs from 'node:fs'
import path from 'node:path'
import type { ActivityKind, AgentId, ModelUsage } from '../shared/types'
import {
  agyReader,
  claudeModelUsage,
  claudeReader,
  codexReader,
  geminiReader,
  kimiReader,
  type ReplyReader
} from './transcripts'

/** Receives everything an agent's CLI reports while it runs. */
export interface StreamSink {
  setText(text: string): void
  activity(kind: ActivityKind, text: string): void
  setModel(model: string): void
  setCost(usd: number): void
  /** The tokens used so far, per model ('' when the CLI doesn't name the model). */
  setUsage(usage: ModelUsage[]): void
  /** The CLI's own session id, when its tokens are recorded in that session's files and not in its output. */
  setSession(id: string): void
  /** Final answer (plus structured JSON when the CLI enforced a schema). First call wins. */
  finish(text: string, structured?: unknown): void
  fail(message: string): void
}

export interface InvocationContext {
  /** Answering the question, or collecting the panel's answers. */
  role: 'panelist' | 'admin'
  prompt: string
  /**
   * Per-run scratch directory (never the user's files). The CLI runs in it,
   * unless the driver sets `sharedWorkdir`; the driver may put its own files here.
   */
  cwd: string
  /**
   * A folder the user chose for the panelists: the CLI runs there and may read
   * its files, never change them. The driver's own files still go in `cwd`.
   */
  folder?: string
  research: boolean
  model: string
  /** Reasoning effort ('' = the CLI's default). */
  effort: string
  extraArgs: string[]
  /** JSON schema for a structured final answer (used for the administrator). */
  schema?: object
}

export interface Invocation {
  args: string[]
  /** Text written to the CLI's stdin (the prompt), or null to close stdin immediately. */
  stdin: string | null
  /** Environment variables to set, unless the user's own environment already sets them. */
  envDefaults?: Record<string, string>
  /** Environment variables to set, overriding the user's environment (an explicit choice in the app). */
  env?: Record<string, string>
}

export interface OutputParser {
  write(chunk: string): void
  /** The process exited. Call sink.finish/fail here if the output allows it. */
  close(exitCode: number | null): void
}

export interface AgentDriver {
  id: AgentId
  name: string
  vendor: string
  bin: string
  /** Another command for this agent, used when `bin` isn't installed (see driverFor). */
  fallbackBin?: string
  /** How to sign in, shown when a run fails with an authentication error. */
  loginHint: string
  verified: boolean
  note: string | null
  /** The CLI can enforce a JSON schema on its final answer. */
  structuredOutput: boolean
  /**
   * Run the CLI in one persistent, empty folder for this agent instead of a new
   * folder per run. For CLIs that register every folder they run in, so panels
   * don't each add an entry to the CLI's own project and session lists.
   */
  sharedWorkdir?: boolean
  invocation(ctx: InvocationContext): Invocation
  parser(ctx: InvocationContext, sink: StreamSink): OutputParser
  /** How to run the CLI interactively in a terminal (terminal mode). */
  interactive?: InteractiveSpec
}

/** Terminal mode: the CLI runs in its normal interactive interface, in a real terminal. */
export interface InteractiveContext {
  role: 'panelist' | 'admin'
  prompt: string
  research: boolean
  model: string
  /** Reasoning effort ('' = the CLI's default). */
  effort: string
  extraArgs: string[]
  /** Where the CLI runs: the agent's persistent, empty workspace folder, or `folder`. */
  cwd: string
  /** A folder the user chose for the panelists: the CLI may read its files, never change them. */
  folder?: string
  /** A fresh UUID, for CLIs that let us choose the session id. */
  sessionId: string
  /** Claude Code: session-only settings (JSON) that add Posterior's status line for plan usage. */
  claudeSettings?: string
}

export interface InteractiveSpec {
  /** Arguments that start the interactive CLI (ending with the prompt when promptVia is 'arg'). */
  args(ctx: InteractiveContext): string[]
  /** 'arg': the CLI takes the first message on its command line. 'type': it is typed in once the CLI is ready. */
  promptVia: 'arg' | 'type'
  /** For promptVia 'type': the screen shows the CLI is ready for input. */
  ready?(screen: string): boolean
  /**
   * The screen shows the CLI has finished its turn. For CLIs whose session file
   * doesn't mark the end of a turn: a reply is only taken while this holds.
   */
  idle?(screen: string): boolean
  /** Finds this conversation in the CLI's session files and reads its finished replies. */
  reader(ctx: InteractiveContext, since: number, env: NodeJS.ProcessEnv): ReplyReader
  /** Arguments that reopen a saved conversation. */
  resumeArgs(sessionId: string): string[]
  /** Environment variables to set unless the user's environment already sets them. */
  envDefaults?(ctx: InteractiveContext): Record<string, string> | undefined
  /** Environment variables that override the user's environment (an explicit choice in the app). */
  env?(ctx: InteractiveContext): Record<string, string> | undefined
  /**
   * The CLI's session can be found by an id we choose, so every seat of this CLI
   * can share one workspace folder. Otherwise each seat gets its own folder
   * (seats of one CLI send identical prompts, which can't tell them apart).
   */
  sharesWorkspace?: boolean
}

// ---------------------------------------------------------------------------
// helpers

/** Claude Code's tools for a seat: reading in a chosen folder, the web in research mode, or none. */
function claudeTools(ctx: { folder?: string; research: boolean; role: 'panelist' | 'admin' }): string {
  const tools: string[] = []
  if (ctx.folder && ctx.role === 'panelist') tools.push('Read', 'Glob', 'Grep')
  if (ctx.research && ctx.role === 'panelist') tools.push('WebSearch', 'WebFetch')
  return tools.join(',')
}

function lineSplitter(onLine: (line: string) => void) {
  let buffer = ''
  return {
    write(chunk: string) {
      buffer += chunk
      let index: number
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (line) onLine(line)
      }
    },
    flush() {
      const line = buffer.trim()
      buffer = ''
      if (line) onLine(line)
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseLine(line: string): any | null {
  if (!line.startsWith('{')) return null
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

/** Parse JSON from model text: plain JSON, a ```json fence, or the outermost {...}. */
export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim()
  const candidates = [trimmed]
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  if (fence) candidates.push(fence[1])
  const first = trimmed.indexOf('{')
  const last = trimmed.lastIndexOf('}')
  if (first >= 0 && last > first) candidates.push(trimmed.slice(first, last + 1))
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      // try the next candidate
    }
  }
  return undefined
}

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g

/** A token count as a CLI reports it: a number that is at least 0. */
function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** Codex reports managed-policy fallbacks as error items; they are not failures. */
function isPolicyNoise(message: string): boolean {
  return /disallowed by requirements|falling back to required value|code-mode host is disabled/i.test(message)
}

// ---------------------------------------------------------------------------
// Claude Code: `claude -p --output-format stream-json`

const claude: AgentDriver = {
  id: 'claude',
  name: 'Claude Code',
  vendor: 'Anthropic',
  bin: 'claude',
  loginHint: 'claude, then /login',
  verified: true,
  note: null,
  structuredOutput: true,
  interactive: {
    // claude [options] -- "<prompt>": the interactive UI, starting with our message.
    args(ctx) {
      const args = ['--session-id', ctx.sessionId, '--strict-mcp-config']
      const tools = claudeTools(ctx)
      if (tools) args.push(`--tools=${tools}`, `--allowedTools=${tools}`)
      else args.push('--tools=')
      if (ctx.model) args.push('--model', ctx.model)
      if (ctx.effort) args.push('--effort', ctx.effort)
      if (ctx.claudeSettings) args.push('--settings', ctx.claudeSettings)
      args.push(...ctx.extraArgs, '--', ctx.prompt)
      return args
    },
    promptVia: 'arg',
    sharesWorkspace: true,
    reader: (ctx, _since, env) => claudeReader(ctx.sessionId, env),
    resumeArgs: (sessionId) => ['--resume', sessionId]
  },
  invocation(ctx) {
    const args = [
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--no-session-persistence',
      '--strict-mcp-config'
    ]
    // The administrator was always given the web tools in research mode; keep that.
    const tools = claudeTools({ ...ctx, role: 'panelist' })
    if (tools) args.push('--tools', tools, '--allowedTools', tools, '--permission-prompts', 'none')
    else args.push('--tools', '')
    if (ctx.model) args.push('--model', ctx.model)
    if (ctx.effort) args.push('--effort', ctx.effort)
    if (ctx.schema) args.push('--json-schema', JSON.stringify(ctx.schema))
    args.push(...ctx.extraArgs)
    return { args, stdin: ctx.prompt }
  },
  parser(_ctx, sink) {
    let current = ''
    let model = ''
    const lines = lineSplitter((line) => {
      const event = parseLine(line)
      if (!event) return
      switch (event.type) {
        case 'system':
          if (event.subtype === 'init' && typeof event.model === 'string') sink.setModel((model = event.model))
          break
        case 'stream_event': {
          if (event.parent_tool_use_id) break
          const inner = event.event
          if (inner?.type === 'message_start') {
            current = ''
          } else if (inner?.type === 'content_block_delta' && inner.delta?.type === 'text_delta') {
            current += inner.delta.text ?? ''
            sink.setText(current)
          }
          break
        }
        case 'assistant': {
          if (event.parent_tool_use_id) break
          const blocks: Array<Record<string, any>> = event.message?.content ?? []
          const usesTools = blocks.some((b) => b.type === 'tool_use' && b.name !== 'StructuredOutput')
          for (const block of blocks) {
            if (block.type !== 'tool_use' || block.name === 'StructuredOutput') continue
            if (block.name === 'WebSearch') sink.activity('search', String(block.input?.query ?? ''))
            else if (block.name === 'WebFetch') sink.activity('fetch', String(block.input?.url ?? ''))
            else sink.activity('tool', String(block.name))
          }
          const text = blocks
            .filter((b) => b.type === 'text')
            .map((b) => String(b.text ?? ''))
            .join('\n')
            .trim()
          if (usesTools && text) sink.activity('note', text)
          else if (!current && text) sink.setText(text)
          break
        }
        case 'result': {
          if (typeof event.total_cost_usd === 'number') sink.setCost(event.total_cost_usd)
          // Tokens per model, each with the cost Claude Code worked out; older versions give one total.
          const perModel = claudeModelUsage(event.modelUsage)
          if (perModel.length > 0) {
            sink.setUsage(perModel)
          } else if (event.usage && typeof event.usage === 'object') {
            sink.setUsage([
              {
                model,
                input: tokenCount(event.usage.input_tokens),
                cacheRead: tokenCount(event.usage.cache_read_input_tokens),
                cacheWrite: tokenCount(event.usage.cache_creation_input_tokens),
                output: tokenCount(event.usage.output_tokens),
                ...(typeof event.total_cost_usd === 'number' && event.total_cost_usd > 0 ? { costUsd: event.total_cost_usd } : {})
              }
            ])
          }
          if (event.is_error || event.subtype !== 'success') {
            const reason = typeof event.result === 'string' && event.result ? event.result : event.subtype
            sink.fail(`Claude Code reported an error: ${reason ?? 'unknown error'}`)
          } else {
            sink.finish(typeof event.result === 'string' ? event.result : current, event.structured_output)
          }
          break
        }
      }
    })
    return {
      write: lines.write,
      close: () => lines.flush()
    }
  }
}

// ---------------------------------------------------------------------------
// Codex: `codex exec --json`

const codex: AgentDriver = {
  id: 'codex',
  name: 'Codex',
  vendor: 'OpenAI',
  bin: 'codex',
  loginHint: 'codex login',
  verified: true,
  note:
    'Research mode uses cached web search (some managed policies block live search). Codex web search may also need its code-mode host (codex-code-mode-host); without it, searches time out.',
  structuredOutput: true,
  interactive: {
    // codex [options] -- "<prompt>": the interactive UI, read-only sandbox.
    args(ctx) {
      const args = ['--sandbox', 'read-only']
      for (const feature of ['multi_agent', 'browser_use', 'apps', 'computer_use']) args.push('--disable', feature)
      // TODO: make research mode more reliable. Codex's web searches can time out
      // (e.g. without its code-mode host) and it silently answers from knowledge.
      if (ctx.research && ctx.role === 'panelist') args.push('-c', 'web_search="cached"')
      // Codex reads files through its command host, so it stays on in a folder the user chose.
      else if (ctx.folder) args.push('-c', 'web_search="disabled"')
      else args.push('--disable', 'code_mode_host', '-c', 'web_search="disabled"')
      if (ctx.model) args.push('-m', ctx.model)
      if (ctx.effort) args.push('-c', `model_reasoning_effort="${ctx.effort}"`)
      args.push(...ctx.extraArgs, '--', ctx.prompt)
      return args
    },
    promptVia: 'arg',
    reader: (ctx, since, env) => codexReader(ctx.cwd, since, ctx.prompt, env),
    resumeArgs: (sessionId) => ['resume', sessionId]
  },
  invocation(ctx) {
    const args = [
      'exec',
      '--json',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '-C',
      ctx.folder ?? ctx.cwd,
      '-o',
      path.join(ctx.cwd, 'last-message.txt'),
      // A panelist only needs to think (and maybe search): no sub-agents, browsers or computer use.
      '--disable',
      'multi_agent',
      '--disable',
      'browser_use',
      '--disable',
      'apps',
      '--disable',
      'computer_use'
    ]
    if (ctx.research) {
      args.push('-c', 'web_search="cached"')
    } else if (ctx.folder) {
      args.push('-c', 'web_search="disabled"', '--ephemeral')
    } else {
      args.push('--disable', 'code_mode_host', '-c', 'web_search="disabled"', '--ephemeral')
    }
    if (ctx.model) args.push('-m', ctx.model)
    if (ctx.effort) args.push('-c', `model_reasoning_effort="${ctx.effort}"`)
    if (ctx.schema) {
      const schemaFile = path.join(ctx.cwd, 'output-schema.json')
      fs.writeFileSync(schemaFile, JSON.stringify(ctx.schema))
      args.push('--output-schema', schemaFile)
    }
    args.push(...ctx.extraArgs, '-')
    return { args, stdin: ctx.prompt }
  },
  parser(ctx, sink) {
    let lastMessage = ''
    const used: ModelUsage = { model: ctx.model, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
    const seen = new Set<string>()
    const once = (id: unknown, fn: () => void) => {
      const key = String(id)
      if (seen.has(key)) return
      seen.add(key)
      fn()
    }
    const lines = lineSplitter((line) => {
      const event = parseLine(line)
      if (!event) return
      if (event.type === 'turn.failed') {
        sink.fail(`Codex turn failed: ${event.error?.message ?? 'unknown error'}`)
        return
      }
      if (event.type === 'error') {
        if (event.message && !isPolicyNoise(event.message)) sink.activity('error', String(event.message))
        return
      }
      if (event.type === 'turn.completed' && event.usage && typeof event.usage === 'object') {
        // The input count includes the cached tokens, and the output count the reasoning.
        const cached = tokenCount(event.usage.cached_input_tokens)
        const written = tokenCount(event.usage.cache_write_input_tokens)
        used.input += Math.max(0, tokenCount(event.usage.input_tokens) - cached - written)
        used.cacheRead += cached
        used.cacheWrite += written
        used.output += tokenCount(event.usage.output_tokens)
        const reasoning = tokenCount(event.usage.reasoning_output_tokens)
        if (reasoning) used.reasoning = (used.reasoning ?? 0) + reasoning
        sink.setUsage([{ ...used }])
        return
      }
      if (!String(event.type).startsWith('item.')) return
      const item = event.item
      if (!item) return
      const completed = event.type === 'item.completed'
      switch (item.type) {
        case 'agent_message':
          if (completed && item.text) {
            if (lastMessage) sink.activity('note', lastMessage)
            lastMessage = String(item.text)
            sink.setText(lastMessage)
          }
          break
        case 'reasoning':
          if (completed && item.text) sink.activity('note', String(item.text))
          break
        case 'web_search':
          if (item.query) once(item.id, () => sink.activity('search', String(item.query)))
          break
        case 'command_execution':
          if (item.command) once(item.id, () => sink.activity('tool', `$ ${item.command}`))
          break
        case 'mcp_tool_call':
          once(item.id, () => sink.activity('tool', `${item.server ?? 'mcp'} · ${item.tool ?? ''}`))
          break
        case 'error':
          if (completed && item.message && !isPolicyNoise(item.message)) sink.activity('error', String(item.message))
          break
      }
    })
    return {
      write: lines.write,
      close(exitCode) {
        lines.flush()
        let final = lastMessage
        try {
          const fromFile = fs.readFileSync(path.join(ctx.cwd, 'last-message.txt'), 'utf8').trim()
          if (fromFile) final = fromFile
        } catch {
          // no last-message file: keep the streamed message
        }
        if (exitCode === 0 && final) sink.finish(final, ctx.schema ? parseJsonLoose(final) : undefined)
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Plain-text CLIs (stdout is the answer). Not verified on this machine.

function textParser(ctx: InvocationContext, sink: StreamSink): OutputParser {
  let text = ''
  return {
    write(chunk) {
      text += chunk.replace(ANSI, '')
      sink.setText(text)
    },
    close(exitCode) {
      if (exitCode === 0 && text.trim()) {
        sink.finish(text.trim(), ctx.schema ? parseJsonLoose(text) : undefined)
      }
    }
  }
}

// Gemini CLI (`gemini`): used for Gemini only when Antigravity CLI (`agy`, below)
// isn't installed.
const geminiCli: AgentDriver = {
  id: 'gemini',
  name: 'Gemini',
  vendor: 'Google',
  bin: 'gemini',
  loginHint: 'gemini, then sign in or set GEMINI_API_KEY',
  verified: false,
  note: 'Unverified. Google ended personal-account sign-in to Gemini CLI on 18 June 2026, so it needs an API key or a work licence. In its terminal Gemini keeps its usual tools, so it may search the web even with web search off, and by default it asks you before running commands or editing files.',
  structuredOutput: false,
  interactive: {
    // gemini --session-id <id> --prompt-interactive=<prompt>: the interactive UI,
    // starting with our message. The "=" form keeps a prompt that starts with "-"
    // from being read as an option. Gemini keeps its usual tools: --policy would
    // replace the owner's own policy files rather than add to them.
    args(ctx) {
      const args = ['--session-id', ctx.sessionId]
      if (ctx.model) args.push('-m', ctx.model)
      args.push(...ctx.extraArgs, `--prompt-interactive=${ctx.prompt}`)
      return args
    },
    promptVia: 'arg',
    sharesWorkspace: true,
    // The session file has no end-of-turn marker (see geminiReader). While Gemini
    // works, its status line reads "(esc to cancel, 12s)".
    idle: (screen) => !/esc to cancel/i.test(screen),
    reader: (ctx, _since, env) => geminiReader(ctx.sessionId, env),
    resumeArgs: (sessionId) => ['--resume', sessionId]
  },
  invocation(ctx) {
    const args = ['-p', ctx.prompt]
    if (ctx.model) args.push('-m', ctx.model)
    args.push(...ctx.extraArgs)
    return { args, stdin: null }
  },
  parser: textParser
}

// ---------------------------------------------------------------------------
// Gemini through Antigravity CLI (`agy`), Google's agent CLI. Checked with agy
// 1.5.27. Its flags are Go-style: `--name value` or `--name=value`.

const antigravity: AgentDriver = {
  id: 'gemini',
  name: 'Gemini',
  vendor: 'Google',
  bin: 'agy',
  fallbackBin: 'gemini',
  loginHint: 'agy, then /login',
  verified: false,
  note: 'Runs through Antigravity CLI (agy). In its terminal agy keeps its usual tools, so it may search the web even with web search off, and it asks you to trust each new workspace folder.',
  structuredOutput: false,
  interactive: {
    // agy [--model m] [--effort e] --prompt-interactive=<prompt>: the interactive
    // UI, starting with our message. agy can't be given a conversation id, so each
    // seat runs in a folder of its own (see agyReader).
    args(ctx) {
      const args: string[] = []
      if (ctx.model) args.push('--model', ctx.model)
      if (ctx.effort) args.push('--effort', ctx.effort)
      args.push(...ctx.extraArgs, `--prompt-interactive=${ctx.prompt}`)
      return args
    },
    promptVia: 'arg',
    reader: (ctx, since) => agyReader(ctx.cwd, since, ctx.prompt),
    resumeArgs: (conversationId) => ['--conversation', conversationId]
  },
  invocation(ctx) {
    const args = ['--print', ctx.prompt]
    if (ctx.model) args.push('--model', ctx.model)
    if (ctx.effort) args.push('--effort', ctx.effort)
    args.push(...ctx.extraArgs)
    return { args, stdin: null }
  },
  parser: textParser
}

// ---------------------------------------------------------------------------
// Kimi Code: `kimi -p --output-format stream-json --agent-file <file>`
//
// Print mode can't take a permission flag, so instead every run gets a custom
// agent file whose `tools` allowlist is empty (knowledge mode) or only the two
// read-only web tools (research mode). No shell, no file writes, no sub-agents.
//
// stream-json (kimi-code 2.8) is one JSON object per line, OpenAI-message style:
//   {"role":"meta","type":"system.version",...}
//   {"role":"assistant","content":"...","tool_calls":[{"id","type":"function","function":{"name","arguments":"<json>"}}]}
//   {"role":"tool","tool_call_id":"...","content":"..."}
//   {"role":"meta","type":"turn.step.retrying","next_attempt":2,"max_attempts":3,"error_message":"..."}
//   {"role":"meta","type":"session.resume_hint",...}
// Assistant text is not streamed token by token: each step arrives whole. Hook
// output is also sent as an assistant message ("<Event> hook\n\n<body>").
// Failures (e.g. not signed in) go to stderr with a non-zero exit.

const KIMI_HOOK_MESSAGE = /^[A-Za-z]+ hook( blocked)?\n\n/

function kimiAgentFile(ctx: InvocationContext): string {
  if (ctx.role === 'admin') {
    return `---
name: posterior-administrator
description: Compares the answers of an expert panel in the Posterior app.
tools: []
---

You are the administrator of an expert panel. Several models answered the same question independently; you compare their answers and report exactly in the format the user's message asks for. You are not working in a codebase and you have no tools.
`
  }
  const tools = ctx.research ? '[WebSearch, FetchURL]' : '[]'
  return `---
name: posterior-panelist
description: Answers one question as a member of an expert panel in the Posterior app.
tools: ${tools}
---

You are answering a question as one member of an expert panel. Other models answer the same question independently, and an administrator compares the answers. You are not working in a codebase: answer the question directly and thoroughly, in Markdown.${
    ctx.research ? ' Use web search to check facts and cite the sources you rely on as inline Markdown links.' : ''
  }
`
}

/** Text of a Kimi/OpenAI-style message content: a string or an array of parts. */
function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((part) => (part && typeof part === 'object' && (part as any).type === 'text' ? String((part as any).text ?? '') : ''))
    .join('')
}

function toolArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw)
    } catch {
      return {}
    }
  }
  return {}
}

const kimi: AgentDriver = {
  id: 'kimi',
  name: 'Kimi',
  vendor: 'Moonshot AI',
  bin: 'kimi',
  loginHint: 'kimi login',
  verified: true,
  note: 'Kimi Code subscriptions are for interactive use, so use Kimi in terminal mode (the default). In its terminal Kimi keeps its usual tools and asks you before running anything.',
  structuredOutput: false,
  // Kimi registers every folder it runs in as a project with its own sessions.
  sharedWorkdir: true,
  interactive: {
    // Interactive Kimi takes no first message on its command line (and, in 2.8,
    // ignores --agent/--agent-file profiles), so the prompt is typed in once its
    // input box is up. Its permission mode is "manual": tools wait for approval.
    args(ctx) {
      const args: string[] = []
      if (ctx.model) args.push('-m', ctx.model)
      args.push(...ctx.extraArgs)
      return args
    },
    promptVia: 'type',
    // "No session yet" is only drawn once Kimi's input box is up: not while it is
    // asking you something first (e.g. "Trust this folder?" in a new folder).
    ready: (screen) => /No session yet/i.test(screen),
    reader: (ctx, since, env) => kimiReader(ctx.cwd, since, ctx.prompt, env),
    resumeArgs: (sessionId) => ['-S', sessionId],
    // See invocation(): "high" keeps the administrator to about a minute.
    envDefaults: (ctx) => (ctx.role === 'admin' ? { KIMI_MODEL_THINKING_EFFORT: 'high' } : undefined),
    // An effort picked in the app wins over everything.
    env: (ctx) => (ctx.effort ? { KIMI_MODEL_THINKING_EFFORT: ctx.effort } : undefined)
  },
  invocation(ctx) {
    const agentFile = path.join(ctx.cwd, `posterior-${ctx.role}.md`)
    fs.writeFileSync(agentFile, kimiAgentFile(ctx))
    const args = ['-p', ctx.prompt, '--output-format', 'stream-json', '--agent-file', agentFile]
    if (ctx.model) args.push('-m', ctx.model)
    args.push(...ctx.extraArgs)
    // At Kimi's default thinking effort ("max") the administrator took 8 minutes
    // on a three-answer panel; at "high" it took 73 s and gave the same matrix.
    // Panelists keep the default: they answer in about 20 s anyway.
    const envDefaults = ctx.role === 'admin' ? { KIMI_MODEL_THINKING_EFFORT: 'high' } : undefined
    const env = ctx.effort ? { KIMI_MODEL_THINKING_EFFORT: ctx.effort } : undefined
    return { args, stdin: null, envDefaults, env }
  },
  parser(ctx, sink) {
    let answer = ''
    let plain = '' // non-JSON stdout, in case the CLI prints plain text
    const lines = lineSplitter((line) => {
      const event = parseLine(line)
      if (!event) {
        plain += `${line.replace(ANSI, '')}\n`
        sink.setText(plain)
        return
      }
      if (event.type === 'turn.step.retrying') {
        const attempt = event.next_attempt && event.max_attempts ? ` (attempt ${event.next_attempt} of ${event.max_attempts})` : ''
        sink.activity('error', `Retrying${attempt}${event.error_message ? `: ${event.error_message}` : ''}`)
        return
      }
      if (event.type === 'error' || event.error) {
        const message = event.message ?? event.error?.message ?? event.error
        if (message) sink.activity('error', String(message))
        return
      }
      // The session's files record the tokens; the stream doesn't.
      if (event.type === 'session.resume_hint' && typeof event.session_id === 'string') sink.setSession(event.session_id)
      if (event.role !== 'assistant') return // version, resume hint, tool results, ...
      const raw = contentText(event.content)
      if (KIMI_HOOK_MESSAGE.test(raw)) {
        sink.activity('note', raw.replace(/\n\n/, ': ').trim())
        return
      }
      const text = raw.trim()
      const calls: Array<Record<string, any>> = Array.isArray(event.tool_calls) ? event.tool_calls : []
      for (const call of calls) {
        const name = String(call.function?.name ?? call.name ?? 'tool')
        const args = toolArgs(call.function?.arguments ?? call.arguments)
        if (/search/i.test(name)) sink.activity('search', String(args.query ?? args.q ?? name))
        else if (/fetch|url/i.test(name)) sink.activity('fetch', String(args.url ?? name))
        else sink.activity('tool', name)
      }
      if (calls.length > 0) {
        if (text) sink.activity('note', text)
      } else if (text) {
        answer = text
        sink.setText(answer)
      }
    })
    return {
      write: lines.write,
      close(exitCode) {
        lines.flush()
        const final = (answer || plain).trim()
        if (exitCode === 0 && final) sink.finish(final, ctx.schema ? parseJsonLoose(final) : undefined)
      }
    }
  }
}

export const DRIVERS: Record<AgentId, AgentDriver> = { claude, codex, gemini: antigravity, kimi }

/**
 * The driver for the command that was found. Gemini runs through Antigravity
 * CLI (`agy`), or through the Gemini CLI when the command found is `gemini`.
 */
export function driverFor(id: AgentId, bin: string | null): AgentDriver {
  if (id === 'gemini' && bin && path.basename(bin) === 'gemini') return geminiCli
  return DRIVERS[id]
}

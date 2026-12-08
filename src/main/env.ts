import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Variables that mark "this process is running inside a Claude Code session".
 * If the app is launched from a Claude Code terminal they would leak into the
 * `claude` children and make them behave like nested sessions, so we drop them.
 * (User configuration such as CLAUDE_CODE_USE_BEDROCK is deliberately kept.)
 */
const NESTED_SESSION_VARS = [
  'CLAUDECODE',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_SSE_PORT',
  'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_BRIDGE_SESSION_ID',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_CHILD_NOTES_DIR',
  'CLAUDE_PID',
  'CLAUDE_EFFORT'
]

let cached: Promise<NodeJS.ProcessEnv> | null = null

/**
 * Apps started from Finder/Dock get a minimal PATH (/usr/bin:/bin:...), so CLIs
 * installed with Homebrew, npm or the Claude installer are invisible. Ask the
 * user's login shell for its PATH once and merge it with common install dirs.
 */
function loginShellPath(): Promise<string | null> {
  const shell = process.env.SHELL || '/bin/zsh'
  return new Promise((resolve) => {
    execFile(
      shell,
      ['-ilc', 'printf "__CONSENSUS_PATH__%s__END__" "$PATH"'],
      { timeout: 6000, env: process.env },
      (_err, stdout) => {
        const match = /__CONSENSUS_PATH__([\s\S]*?)__END__/.exec(String(stdout ?? ''))
        resolve(match ? match[1].trim() : null)
      }
    )
  })
}

export function agentEnv(): Promise<NodeJS.ProcessEnv> {
  if (!cached) {
    cached = (async () => {
      const env: NodeJS.ProcessEnv = { ...process.env }
      for (const key of NESTED_SESSION_VARS) delete env[key]
      delete env.ELECTRON_RUN_AS_NODE
      const home = os.homedir()
      const common = [
        path.join(home, '.local/bin'),
        path.join(home, '.claude/local'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
        path.join(home, '.npm-global/bin'),
        path.join(home, '.bun/bin'),
        path.join(home, '.volta/bin'),
        path.join(home, '.cargo/bin'),
        '/usr/bin',
        '/bin',
        '/usr/sbin',
        '/sbin'
      ]
      const fromShell = (await loginShellPath())?.split(':') ?? []
      const current = env.PATH?.split(':') ?? []
      env.PATH = [...new Set([...fromShell, ...current, ...common].filter(Boolean))].join(':')
      return env
    })()
  }
  return cached
}

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

export function which(bin: string, env: NodeJS.ProcessEnv): string | null {
  if (bin.includes('/')) return isExecutable(bin) ? bin : null
  for (const dir of (env.PATH ?? '').split(':')) {
    if (!dir) continue
    const candidate = path.join(dir, bin)
    if (isExecutable(candidate)) return candidate
  }
  return null
}

export function commandVersion(file: string, env: NodeJS.ProcessEnv): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(file, ['--version'], { timeout: 8000, env }, (err, stdout, stderr) => {
      if (err && !stdout) return resolve(null)
      const line = String(stdout || stderr).trim().split('\n')[0] ?? ''
      const version = /\d+\.\d+[\w.\-+]*/.exec(line)
      resolve(version ? version[0] : line.slice(0, 40) || null)
    })
  })
}

/** Split a user-provided argument string, honouring simple single/double quotes. */
export function splitArgs(input: string): string[] {
  const out: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(input))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}

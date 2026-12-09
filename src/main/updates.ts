// Is a newer version of an agent CLI available? Asks the public npm registry for the
// package's latest version. The request carries only the package name, nothing about
// the user. agy isn't on npm, so it is never checked.

const PACKAGES: Record<string, string> = {
  claude: '@anthropic-ai/claude-code',
  codex: '@openai/codex',
  kimi: '@moonshot-ai/kimi-code',
  gemini: '@google/gemini-cli'
}

const CACHE_MS = 6 * 60 * 60 * 1000
const cache = new Map<string, { at: number; version: string | null }>()

/** The latest published version of the CLI with this command name, or null when unknown. */
export async function latestVersion(bin: string): Promise<string | null> {
  const pkg = PACKAGES[bin]
  if (!pkg) return null
  const hit = cache.get(pkg)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.version
  let version: string | null = null
  try {
    const res = await fetch(`https://registry.npmjs.org/${pkg}/latest`, { signal: AbortSignal.timeout(4000) })
    const data: unknown = res.ok ? await res.json() : null
    const v = (data as { version?: unknown } | null)?.version
    if (typeof v === 'string' && /^\d+(\.\d+)*$/.test(v)) version = v
  } catch {
    // offline or slow: no tag this time
  }
  // A failed lookup is retried after ten minutes, a good one after six hours.
  cache.set(pkg, { at: version ? Date.now() : Date.now() - CACHE_MS + 10 * 60 * 1000, version })
  return version
}

/** Whether version `a` is newer than `b`, comparing their dotted numbers ("0.175.0" > "0.174.0"). */
export function isNewer(a: string, b: string): boolean {
  const parts = (v: string) => (v.match(/^\d+(\.\d+)*/)?.[0] ?? '').split('.').map(Number)
  const x = parts(a)
  const y = parts(b)
  if (!x.length || !y.length || x.some(Number.isNaN) || y.some(Number.isNaN)) return false
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d > 0
  }
  return false
}

/** How to update, shown in the tag's tooltip. */
export function updateHint(bin: string, file: string): string {
  if (file.includes('/homebrew/') || file.includes('/Cellar/')) return `brew upgrade ${bin}`
  if (bin === 'claude') return 'claude update'
  if (bin === 'kimi') return 'kimi upgrade'
  return `npm install -g ${PACKAGES[bin] ?? bin}`
}

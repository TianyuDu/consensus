import type { ModelUsage } from './types'

/**
 * Tokens, and what they would cost.
 *
 * The agents run on subscriptions, which aren't billed per token. So the cost
 * the app shows is an estimate: the tokens each CLI recorded, at the list price
 * of the same model on its provider's API. Claude Code works that figure out
 * itself when a session closes, and its figure is used when there is one.
 *
 * Pure functions, shared by the main process and the window, so offline
 * scripts can check them.
 */

/** US dollars per million tokens. */
export interface Price {
  input: number
  output: number
  cacheRead: number
  /** Writing to the prompt cache for the provider's usual period. */
  cacheWrite: number
  /** Writing to the prompt cache for the longer period. */
  cacheWriteLong: number
}

/** When the list prices below were read from the providers' pricing pages. */
export const PRICES_AS_OF = '2026-12-09'

// Anthropic: a cache write costs 1.25 times the input price for 5 minutes, twice for an hour.
const anthropic = (input: number, output: number, cacheRead: number): Price => ({
  input,
  output,
  cacheRead,
  cacheWrite: input * 1.25,
  cacheWriteLong: input * 2
})

// OpenAI: a cache write costs 1.25 times the input price for 30 minutes, 2.5 times for 12 hours.
const openai = (input: number, cacheRead: number, output: number): Price => ({
  input,
  output,
  cacheRead,
  cacheWrite: input * 1.25,
  cacheWriteLong: input * 2.5
})

// Google caches by itself and doesn't charge for the write: those tokens are ordinary input.
const google = (input: number, output: number, cacheRead: number): Price => ({
  input,
  output,
  cacheRead,
  cacheWrite: input,
  cacheWriteLong: input
})

// Moonshot lists every figure. Its K2 models don't charge for the write.
const moonshot = (input: number, output: number, cacheRead: number, cacheWrite = input, cacheWriteLong = cacheWrite): Price => ({
  input,
  output,
  cacheRead,
  cacheWrite,
  cacheWriteLong
})

/**
 * List prices by model, standard tier. A model that isn't here gets no
 * estimate: its tokens are still shown. When a provider prices long prompts
 * higher, this is the price of the shorter ones.
 */
export const PRICES: Record<string, Price> = {
  // Anthropic: platform.claude.com/docs/en/about-claude/pricing
  'claude-fable-5-2': anthropic(8, 40, 0.2),
  'claude-mythos-5-2': anthropic(8, 40, 0.2),
  'claude-fable-5-1': anthropic(10, 50, 0.25),
  'claude-mythos-5-1': anthropic(10, 50, 0.25),
  'claude-fable-5': anthropic(10, 50, 1),
  'claude-mythos-5': anthropic(10, 50, 1),
  'claude-opus-5-5': anthropic(4, 20, 0.2),
  'claude-opus-5': anthropic(5, 25, 0.5),
  'claude-opus-4-8': anthropic(5, 25, 0.5),
  'claude-opus-4-7': anthropic(5, 25, 0.5),
  'claude-opus-4-6': anthropic(5, 25, 0.5),
  'claude-sonnet-5-5': anthropic(2, 10, 0.1),
  'claude-sonnet-5': anthropic(2, 10, 0.2),
  'claude-sonnet-4-6': anthropic(3, 15, 0.3),
  'claude-haiku-5-5': anthropic(0.1, 0.5, 0.01), // prompts up to 100K tokens
  'claude-haiku-4-5': anthropic(1, 5, 0.1),

  // OpenAI: developers.openai.com/api/docs/pricing (prompts up to 272K tokens)
  'gpt-6.2-astra': openai(8, 0.4, 40),
  'gpt-6.2-sol': openai(2, 0.1, 10),
  'gpt-6.1-sol': openai(2, 0.1, 10),
  'gpt-6.1-terra': openai(1, 0.05, 5),
  'gpt-6-astra': openai(10, 1, 50),
  'gpt-6-sol': openai(2, 0.2, 10),
  'gpt-6-luna': openai(0.1, 0.01, 0.5),
  'gpt-5.6-sol': openai(5, 0.5, 30),
  'gpt-5.6-terra': openai(2, 0.2, 12),
  'gpt-5.6-luna': openai(0.2, 0.02, 1.2),

  // Google: aistudio.google.com/docs/pricing (paid tier)
  'gemini-4-carbon': google(4, 20, 0.2),
  'gemini-4-neon': google(3, 15, 0.15),
  'gemini-4-hydrogen': google(1.5, 7.5, 0.075),
  'gemini-4-argon': google(4, 20, 0.2),

  // Moonshot: platform.kimi.ai/docs/pricing/chat. Kimi Code names them without "kimi-".
  'k3.1-pro': moonshot(2, 10, 0.2, 2, 4),
  'k3.1-pro-highspeed': moonshot(4, 20, 0.2, 4, 8),
  k3: moonshot(3, 15, 0.3, 3, 6),
  'k3-256k': moonshot(3, 15, 0.3, 3, 6), // K3 with a shorter context; K3's price doesn't depend on length
  'k2.7-code': moonshot(0.95, 4, 0.19),
  'k2.7-code-highspeed': moonshot(1.9, 8, 0.38),
  'k2.6': moonshot(0.95, 4, 0.16)
}

/**
 * What may follow a model's name without changing its price: an effort
 * ("gemini-4-carbon-high"), a date, "latest", or a tag such as "[1m]". Anything
 * else ("-mini", a newer version number) is another model.
 */
const QUALIFIERS = /^(?:-(?:none|minimal|low|medium|high|xhigh|max|latest|\d{8}|\d{4}-\d{2}-\d{2})|\[[^\]]*\]|@[\w.-]+)*$/

/** The list price of a model as a CLI names it, or null when it isn't in the table. */
export function priceOf(model: string): Price | null {
  // "kimi-code/k3.1-pro" and "kimi-k3.1-pro" are both K3.1 Pro.
  const id = model
    .trim()
    .toLowerCase()
    .replace(/^.*\//, '')
    .replace(/^kimi-/, '')
  let best: string | null = null
  for (const key of Object.keys(PRICES)) {
    if (!id.startsWith(key) || !QUALIFIERS.test(id.slice(key.length))) continue
    if (!best || key.length > best.length) best = key
  }
  return best ? PRICES[best] : null
}

/** Every token of an entry, counted once: all its input, cached or not, and all its output. */
export function tokensOf(u: ModelUsage): number {
  return u.input + u.cacheRead + u.cacheWrite + u.output
}

/** What an entry cost, in US dollars: the CLI's own figure, or the list price. null: no price is known. */
export function costOf(u: ModelUsage): number | null {
  if (typeof u.costUsd === 'number') return u.costUsd
  const price = priceOf(u.model)
  if (!price) return null
  const long = Math.min(u.cacheWriteLong ?? 0, u.cacheWrite)
  return (
    (u.input * price.input +
      u.cacheRead * price.cacheRead +
      (u.cacheWrite - long) * price.cacheWrite +
      long * price.cacheWriteLong +
      u.output * price.output) /
    1_000_000
  )
}

/**
 * Add up entries of the same model. Entries that carry the CLI's own cost stay
 * apart from those that don't, so the rest can still be priced from the table.
 * Entries without tokens are dropped.
 */
export function mergeUsage(parts: Iterable<ModelUsage>): ModelUsage[] {
  const merged = new Map<string, ModelUsage>()
  for (const part of parts) {
    if (tokensOf(part) <= 0) continue
    const priced = typeof part.costUsd === 'number'
    const key = `${priced ? '$' : ''}${part.model}`
    const sum = merged.get(key) ?? { model: part.model, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
    sum.input += part.input
    sum.cacheRead += part.cacheRead
    sum.cacheWrite += part.cacheWrite
    sum.output += part.output
    if (part.cacheWriteLong) sum.cacheWriteLong = (sum.cacheWriteLong ?? 0) + part.cacheWriteLong
    if (part.reasoning) sum.reasoning = (sum.reasoning ?? 0) + part.reasoning
    if (priced) sum.costUsd = (sum.costUsd ?? 0) + part.costUsd!
    merged.set(key, sum)
  }
  return [...merged.values()]
}

export interface UsageTotal {
  /** Every token once: all input, cached or not, plus all output. */
  tokens: number
  /** All input tokens: new ones, those read from the cache and those written to it. */
  input: number
  cacheRead: number
  cacheWrite: number
  /** All output tokens, reasoning included. */
  output: number
  reasoning: number
  /** In US dollars. null: none of the models has a known price. */
  costUsd: number | null
  /** Part of the cost is the CLI's own figure rather than the table's. */
  fromCli: boolean
  /** Models that used tokens but have no known price: the cost leaves them out. */
  unpriced: string[]
  /** The models, the one that used the most tokens first. */
  models: string[]
}

/** The totals of one conversation, or of several added together. null: no tokens were recorded. */
export function totalUsage(...lists: Array<ReadonlyArray<ModelUsage> | null | undefined>): UsageTotal | null {
  const total: UsageTotal = {
    tokens: 0,
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    reasoning: 0,
    costUsd: null,
    fromCli: false,
    unpriced: [],
    models: []
  }
  const byModel = new Map<string, number>()
  for (const part of lists.flatMap((list) => list ?? [])) {
    const tokens = tokensOf(part)
    if (tokens <= 0) continue
    total.tokens += tokens
    total.input += part.input + part.cacheRead + part.cacheWrite
    total.cacheRead += part.cacheRead
    total.cacheWrite += part.cacheWrite
    total.output += part.output
    total.reasoning += part.reasoning ?? 0
    byModel.set(part.model, (byModel.get(part.model) ?? 0) + tokens)
    const cost = costOf(part)
    if (cost === null) {
      if (!total.unpriced.includes(part.model)) total.unpriced.push(part.model)
    } else {
      total.costUsd = (total.costUsd ?? 0) + cost
      if (typeof part.costUsd === 'number') total.fromCli = true
    }
  }
  if (total.tokens <= 0) return null
  total.models = [...byModel.entries()].sort((a, b) => b[1] - a[1]).map(([model]) => model)
  return total
}

/** 842 → "842", 8,412 → "8.4k", 67,456 → "67.5k", 412,300 → "412k", 1,234,567 → "1.23M". */
export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n))
  if (n < 99_950) return `${(n / 1000).toFixed(1)}k`
  if (n < 999_500) return `${Math.round(n / 1000)}k`
  if (n < 9_995_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n < 99_950_000) return `${(n / 1_000_000).toFixed(1)}M`
  return `${Math.round(n / 1_000_000)}M`
}

/** "$0.42", "$12.30", "$1,234"; anything under half a cent is "<$0.01". */
export function formatUsd(usd: number): string {
  if (usd <= 0) return '$0.00'
  if (usd < 0.005) return '<$0.01'
  if (usd < 99.995) return `$${usd.toFixed(2)}`
  return `$${Math.round(usd).toLocaleString('en-US')}`
}

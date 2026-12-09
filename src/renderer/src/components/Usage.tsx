import type { ModelUsage } from '../../../shared/types'
import { PRICES_AS_OF, formatTokens, formatUsd, totalUsage, type UsageTotal } from '../../../shared/usage'

const whole = (n: number) => Math.round(n).toLocaleString('en-US')

const pricesRead = new Date(`${PRICES_AS_OF}T12:00:00`).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric'
})

/** "a", "a and b", "a, b and c" */
function list(names: string[]): string {
  const named = names.map((name) => name || 'an unnamed model')
  return named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : (named[0] ?? '')
}

/** Under half a cent there is nothing to round to. */
const underACent = (usd: number) => usd < 0.005

/** "≈ $0.42", or "≈ $0.42+" when some of the tokens have no known price. null: no price at all. */
export function costLabel(total: UsageTotal): string | null {
  if (total.costUsd === null) return null
  const more = total.unpriced.length > 0 ? '+' : ''
  return underACent(total.costUsd) ? `${formatUsd(total.costUsd)}${more}` : `≈ ${formatUsd(total.costUsd)}${more}`
}

/** "20.4k tokens · ≈ $0.15" */
export function usageLabel(total: UsageTotal): string {
  return [`${formatTokens(total.tokens)} tokens`, costLabel(total)].filter(Boolean).join(' · ')
}

/**
 * The tooltip: where the tokens went, and what the cost stands for.
 * `who` is an agent's name, or null for the whole panel.
 */
export function usageDetails(total: UsageTotal, who: string | null): string {
  const lines = [
    who
      ? `${who} has used ${whole(total.tokens)} tokens in this conversation.`
      : `The panel's agents have used ${whole(total.tokens)} tokens together. The administrator's are on its own header.`
  ]
  const cached = [
    total.cacheRead > 0 ? `${whole(total.cacheRead)} read from the cache` : '',
    total.cacheWrite > 0 ? `${whole(total.cacheWrite)} written to it` : ''
  ].filter(Boolean)
  lines.push(`Input: ${whole(total.input)}${cached.length > 0 ? ` (${cached.join(', ')})` : ''}`)
  lines.push(`Output: ${whole(total.output)}${total.reasoning > 0 ? ` (${whole(total.reasoning)} of it reasoning)` : ''}`)
  if (who && total.models.some(Boolean)) lines.push(`Model: ${list(total.models)}`)
  lines.push('')
  if (total.costUsd === null) {
    lines.push(`No list price is known for ${list(total.unpriced)}, so there is no cost estimate.`)
  } else {
    const amount = underACent(total.costUsd) ? 'less than a cent' : `about ${formatUsd(total.costUsd)}`
    const basis = total.fromCli && who ? `as ${who} worked it out` : `prices read on ${pricesRead}`
    const left =
      total.unpriced.length > 0
        ? `, not counting ${list(total.unpriced)}, which ${total.unpriced.length > 1 ? 'have' : 'has'} no known list price`
        : ''
    lines.push(`At API list prices these tokens would cost ${amount} (${basis})${left}.`)
    lines.push("A plan isn't billed per token, so this is an estimate, not a charge.")
  }
  return lines.join('\n')
}

/** Tokens a conversation has used and their estimated cost. Nothing while no tokens are recorded. */
export function UsageNote({ usage, who, className }: { usage: ModelUsage[] | null | undefined; who: string; className?: string }) {
  const total = totalUsage(usage)
  if (!total) return null
  const cost = costLabel(total)
  return (
    <span className={`usage ${className ?? ''}`} title={usageDetails(total, who)}>
      {formatTokens(total.tokens)} tokens
      {cost && <span className="usage-cost">{cost}</span>}
    </span>
  )
}

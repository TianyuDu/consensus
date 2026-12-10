import { CONSENSUS_LEVELS } from '../shared/consensus'
import type { AdminReport, ConsensusRating, EstimateQuantity, MatrixFactor } from '../shared/types'

/** The question each panelist receives. Only the format is fixed, never the content. */
export function panelistPrompt(question: string, research: boolean, askForRanking: boolean, inFolder = false): string {
  const guidance: string[] = []
  if (inFolder) {
    guidance.push(
      'You are running in the folder this question is about. Look at its files as needed to answer: you may list, read and search them, with read-only commands if that is how you read files. Do not change, create or delete anything, and do not run anything else.'
    )
  }
  if (askForRanking) {
    guidance.push(
      'If the question involves several factors, options or considerations, present them as a numbered list ordered from most to least important, with a short explanation for each, then add any important caveats.'
    )
  }
  // Read by the app as an 80% range (see src/shared/estimates.ts).
  guidance.push(
    'If the question asks for numbers (speeds, times, costs, sizes, probabilities), give each as a low, a most likely and a high value, so that the true value would fall below your low only about one time in ten, and above your high about one time in ten. Collect them in a table with their units and the assumptions they rest on. If you cannot estimate a number, say so instead of guessing.'
  )
  guidance.push(
    research
      ? 'You may search the web to check facts. Cite the sources you rely on as inline Markdown links.'
      : inFolder
        ? 'Do not browse the web.'
        : 'Answer from your own knowledge. Do not use tools, browse, or run commands.'
  )
  guidance.push('Do not ask clarifying questions; state any assumptions and answer directly. Write in Markdown.')
  return `${question.trim()}\n\n---\n${guidance.join('\n')}`
}

export function adminPrompt(question: string, answers: { label: string; text: string }[]): string {
  const labels = answers.map((a) => a.label)
  const labelList = labels.map((l) => `"${l}"`).join(', ')
  const blocks = answers.map((a) => `### Panelist ${a.label}\n\n${a.text.trim()}`).join('\n\n')
  // The same scale the window shows (src/shared/consensus.ts).
  const scale = CONSENSUS_LEVELS.map(
    (level) => `    - ${level.min} to ${level.max}, ${level.label.toLowerCase()}: ${level.meaning}.`
  ).join('\n')
  return `You are the ADMINISTRATOR of a panel of independent AI models. Each panelist answered the same question on its own, without seeing the others. Your job is to collect and organise their feedback faithfully. You are not a panelist: never put your own ideas into the factors.

## Question

${question.trim()}

## Panelist answers (identities hidden)

${blocks}

## What to produce

Return one JSON object with these fields:

- "factors": the distinct factors, considerations, options or recommendations the panelists raised, at the level of detail the panelists themselves ranked them.
  - Make one row per item a panelist listed or clearly emphasised. Fold sub-points, examples and "how to check it" advice into that item's description and notes; do not turn them into rows of their own.
  - Merge items from different panelists that mean the same thing even when worded differently (for example "advisor fit" and "relationship with your PI"). Keep items that differ in substance separate.
  - Within one panelist, ranks should normally be distinct. Give two factors the same rank from the same panelist only when that panelist explicitly combined them into one item that other panelists treat separately.
  - Distinct points made outside a panelist's numbered list (caveats, side remarks) also count; rank them after that panelist's list, in the order they appear.
  - This usually gives between 5 and 20 factors.
  - "name": a short label of 2 to 6 words. "description": one sentence.
  - "positions": exactly one entry for each panelist (${labelList}), each with:
    - "panelist": the label.
    - "rank": where that panelist placed this factor, 1 = most important. Use the panelist's own numbering if it gave one; otherwise infer it from order and emphasis. Use null if the panelist did not mention the factor at all. Ranks follow each panelist's own list, so two panelists can both rank different factors 1.
    - "note": at most 25 words paraphrasing what that panelist said about it, or "" when rank is null.
  - Order factors by how many panelists mention them (most first), then by average rank.
- "estimates": the numbers the question asks for, if it asks for any (speeds, times, costs, sizes, probabilities). Use [] if it asks for none or no panelist gave a number.
  - Make one entry per quantity that at least one panelist estimated, for example "Training speed on a V100S". Merge the same quantity across panelists; keep different quantities separate (for example two software backends on the same machine). Skip quantities fixed by definition, such as a baseline every panelist set to 1.
  - "name": 2 to 8 words. "unit": the unit every value of this quantity is in, such as "× RTX 3090 speed", "hours" or "USD". Give quantities that should be compared on one axis the same unit text.
  - "positions": exactly one entry for each panelist (${labelList}), each with:
    - "panelist": the label.
    - "low", "likely", "high": that panelist's lowest plausible, most likely and highest plausible value, as plain numbers in the unit above.
      - Copy the panelist's own numbers. Convert them only between units (minutes to hours) or with arithmetic on numbers that panelist gave (its two speeds into a ratio). Never bring in figures of your own.
      - A single number goes in "likely", with "low" and "high" null. A range without a most likely value leaves "likely" null. Use null for all three when the panelist gave no number for this quantity.
      - If a panelist gave one estimate for something other panelists split into several quantities, use it for each of them and say so in the note.
    - "note": at most 25 words: the assumptions the number rests on (batch size, sequence length, precision and so on), or why the panelist gave no number, if it said why. Use "" when the panelist did not address this quantity.
- "summary_markdown": a 150 to 400 word synthesis in Markdown that answers the question from the panel's combined view. Lead with the points of consensus, then points only some panelists raised, then where they disagree. For numbers, give the spread of the panelists' estimates rather than a single value. Refer to panelists as "Panelist A" and so on.
- "disagreements": places where panelists contradict each other, rank the same factor very differently, or give numbers that differ because they assumed different setups, as {"topic", "detail"}. Use [] if none.
- "unique_insights": notable points only one panelist raised, as {"panelist", "point"}. Use [] if none.
- "admin_additions": important points that NO panelist raised, from your own knowledge, kept separate so the matrix stays faithful to the panel. Use [] if none.
- "consensus": how far the panelists agree on the answer to the question, as {"reason", "score"}. Write this field last, once the rest is settled.
  - "reason": one sentence of at most 30 words on what the score rests on: the main thing the panelists agree on and the main thing they differ on, the weightier of the two first. Refer to panelists as "Panelist A" and so on.
  - "score": a whole number from 0 to 100 on this scale, where "they" are the panelists:
${scale}
  - Weigh the bottom line most: the answer a reader would take away from each panelist. When no answer has a majority behind it (an even split, or every panelist with a different answer), the score is below 20, whatever side points they share. One panelist who departs from the rest does not make a split. Then weigh the main points and their order, then any numbers. Ranges that overlap agree; numbers far apart do not.
  - Find the band whose description fits the answers before you choose the number. When two bands each fit in part, take the lower one.
  - Differences in wording, length and format do not count. A point only one panelist raised counts only as far as it changes the answer.
  - Rate the panelists' answers as they stand: not your own view of the question, and not whether the answers are right.
  - Use null for "score" when only one panelist answered, and say so in "reason".

Do not use any tools. Output only the JSON object.`
}

const str = { type: 'string' } as const
const numberOrNull = { type: ['number', 'null'] } as const

export const ADMIN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary_markdown', 'factors', 'estimates', 'disagreements', 'unique_insights', 'admin_additions', 'consensus'],
  properties: {
    summary_markdown: str,
    factors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'description', 'positions'],
        properties: {
          name: str,
          description: str,
          positions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['panelist', 'rank', 'note'],
              properties: {
                panelist: str,
                rank: { type: ['integer', 'null'] },
                note: str
              }
            }
          }
        }
      }
    },
    estimates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'unit', 'positions'],
        properties: {
          name: str,
          unit: str,
          positions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['panelist', 'low', 'likely', 'high', 'note'],
              properties: {
                panelist: str,
                low: numberOrNull,
                likely: numberOrNull,
                high: numberOrNull,
                note: str
              }
            }
          }
        }
      }
    },
    disagreements: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'detail'],
        properties: { topic: str, detail: str }
      }
    },
    unique_insights: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['panelist', 'point'],
        properties: { panelist: str, point: str }
      }
    },
    admin_additions: { type: 'array', items: str },
    // Last, and the reason before the score: the rating follows from what was just written.
    consensus: {
      type: 'object',
      additionalProperties: false,
      required: ['reason', 'score'],
      properties: {
        reason: str,
        score: { type: ['integer', 'null'] }
      }
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value)
}

function rankOf(value: unknown): number | null {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : value
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.round(n) : null
}

function cleanLabel(value: unknown): string {
  return text(value).replace(/^panelist\s+/i, '').toUpperCase()
}

/** A number, or the first number in a string ("~1,200", "0.75×"); null otherwise. */
function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const match = value
    .replace(/\u2212/g, '-') // the minus sign
    .replace(/[,\s_]/g, '')
    .match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i)
  const n = match ? Number(match[0]) : NaN
  return Number.isFinite(n) ? n : null
}

/** One position per panelist for each quantity; quantities nobody gave a number for are dropped. */
function normalizeEstimates(raw: unknown, panelists: string[]): EstimateQuantity[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((e: Loose) => e && text(e.name))
    .map((e: Loose) => {
      const given = new Map<string, Loose>()
      for (const p of Array.isArray(e.positions) ? e.positions : []) given.set(cleanLabel(p?.panelist), p)
      return {
        name: text(e.name),
        unit: text(e.unit),
        positions: panelists.map((label) => {
          const p = given.get(label)
          return { panelist: label, low: numberOf(p?.low), likely: numberOf(p?.likely), high: numberOf(p?.high), note: text(p?.note) }
        })
      }
    })
    .filter((e: EstimateQuantity) => e.positions.some((p) => p.low !== null || p.likely !== null || p.high !== null))
}

/**
 * The administrator's rating of how far the panelists agree: a whole number from
 * 0 to 100. No score when it gave none, or when it had a single answer to rate.
 */
function normalizeConsensus(raw: unknown, panelists: string[]): ConsensusRating {
  const fields = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Loose) : null
  // A bare number ("72", "72/100") is taken as the score.
  let score = panelists.length < 2 ? null : numberOf(fields ? fields.score : raw)
  // "0.72": rated from 0 to 1 instead.
  if (score !== null && score > 0 && score < 1) score *= 100
  return {
    score: score === null ? null : Math.round(Math.min(100, Math.max(0, score))),
    reason: fields ? text(fields.reason ?? fields.rationale) : ''
  }
}

/**
 * Validate and repair the administrator's JSON: every factor gets exactly one
 * position per panelist (missing ones become "not mentioned"), and factors are
 * sorted by coverage, then by average rank. Estimates get one position per
 * panelist as well, and the consensus score is brought within 0 to 100.
 */
export function normalizeReport(raw: unknown, panelists: string[]): AdminReport | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Loose
  if (!Array.isArray(data.factors) && typeof data.summary_markdown !== 'string' && !Array.isArray(data.estimates)) return null

  const factors: MatrixFactor[] = (Array.isArray(data.factors) ? data.factors : [])
    .filter((f: Loose) => f && text(f.name))
    .map((f: Loose) => {
      const given = new Map<string, Loose>()
      for (const p of Array.isArray(f.positions) ? f.positions : []) given.set(cleanLabel(p?.panelist), p)
      return {
        name: text(f.name),
        description: text(f.description),
        positions: panelists.map((label) => {
          const p = given.get(label)
          const rank = rankOf(p?.rank)
          return { panelist: label, rank, note: rank === null ? '' : text(p?.note) }
        })
      }
    })

  const coverage = (f: MatrixFactor) => f.positions.filter((p) => p.rank !== null).length
  const avgRank = (f: MatrixFactor) => {
    const ranks = f.positions.map((p) => p.rank).filter((r): r is number => r !== null)
    return ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : Infinity
  }
  factors.sort((a, b) => coverage(b) - coverage(a) || avgRank(a) - avgRank(b))

  return {
    summary_markdown: text(data.summary_markdown),
    factors,
    estimates: normalizeEstimates(data.estimates, panelists),
    consensus: normalizeConsensus(data.consensus, panelists),
    disagreements: (Array.isArray(data.disagreements) ? data.disagreements : [])
      .map((d: Loose) => ({ topic: text(d?.topic), detail: text(d?.detail) }))
      .filter((d: { topic: string; detail: string }) => d.topic || d.detail),
    unique_insights: (Array.isArray(data.unique_insights) ? data.unique_insights : [])
      .map((u: Loose) => ({ panelist: cleanLabel(u?.panelist), point: text(u?.point) }))
      .filter((u: { point: string }) => u.point),
    admin_additions: (Array.isArray(data.admin_additions) ? data.admin_additions : [])
      .map((a: unknown) => text(a))
      .filter(Boolean)
  }
}

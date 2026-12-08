import type { AdminReport, MatrixFactor } from '../shared/types'

/** The question each panelist receives. Only the format is fixed, never the content. */
export function panelistPrompt(question: string, research: boolean, askForRanking: boolean): string {
  const guidance: string[] = []
  if (askForRanking) {
    guidance.push(
      'If the question involves several factors, options or considerations, present them as a numbered list ordered from most to least important, with a short explanation for each, then add any important caveats.'
    )
  }
  guidance.push(
    research
      ? 'You may search the web to check facts. Cite the sources you rely on as inline Markdown links.'
      : 'Answer from your own knowledge. Do not use tools, browse, or run commands.'
  )
  guidance.push('Do not ask clarifying questions; state any assumptions and answer directly. Write in Markdown.')
  return `${question.trim()}\n\n---\n${guidance.join('\n')}`
}

export function adminPrompt(question: string, answers: { label: string; text: string }[]): string {
  const labels = answers.map((a) => a.label)
  const labelList = labels.map((l) => `"${l}"`).join(', ')
  const blocks = answers.map((a) => `### Panelist ${a.label}\n\n${a.text.trim()}`).join('\n\n')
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
- "summary_markdown": a 150 to 400 word synthesis in Markdown that answers the question from the panel's combined view. Lead with the points of consensus, then points only some panelists raised, then where they disagree. Refer to panelists as "Panelist A" and so on.
- "disagreements": places where panelists contradict each other or rank the same factor very differently, as {"topic", "detail"}. Use [] if none.
- "unique_insights": notable points only one panelist raised, as {"panelist", "point"}. Use [] if none.
- "admin_additions": important points that NO panelist raised, from your own knowledge, kept separate so the matrix stays faithful to the panel. Use [] if none.

Do not use any tools. Output only the JSON object.`
}

const str = { type: 'string' } as const

export const ADMIN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary_markdown', 'factors', 'disagreements', 'unique_insights', 'admin_additions'],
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
    admin_additions: { type: 'array', items: str }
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

/**
 * Validate and repair the administrator's JSON: every factor gets exactly one
 * position per panelist (missing ones become "not mentioned"), and factors are
 * sorted by coverage, then by average rank.
 */
export function normalizeReport(raw: unknown, panelists: string[]): AdminReport | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Loose
  if (!Array.isArray(data.factors) && typeof data.summary_markdown !== 'string') return null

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

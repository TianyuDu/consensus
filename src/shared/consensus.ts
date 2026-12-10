// The consensus score (#53): how far the panelists agree. The administrator
// rates it on the scale below, which its prompt and the window both read from
// here. Beside the rating, the app shows counts it takes from the matrix and the
// estimates itself, with no model call, so the rating can be checked against
// them. Pure functions, so they can be checked offline in plain Node.

import { poolRanges, rangeOf, type Range } from './estimates'
import type { AdminReport } from './types'

export interface ConsensusLevel {
  /** The band runs from `min` to `max`, both included. */
  min: number
  max: number
  /** "Broad consensus" */
  label: string
  /** What a score in this band says about the panelists' answers. */
  meaning: string
}

/** The scale, from the most agreement to the least. */
export const CONSENSUS_LEVELS: ConsensusLevel[] = [
  {
    min: 80,
    max: 100,
    label: 'Strong consensus',
    meaning: 'the same answer and the same main points; they differ in wording, detail or minor extras'
  },
  {
    min: 60,
    max: 79,
    label: 'Broad consensus',
    meaning: 'the same answer overall and most of the main points; they differ in emphasis, in the order of importance or on secondary points'
  },
  {
    min: 40,
    max: 59,
    label: 'Partial consensus',
    meaning: 'agreement on part of the answer; they differ on points that matter, or a minority departs from the others on the main answer'
  },
  {
    min: 20,
    max: 39,
    label: 'Weak consensus',
    meaning: 'different answers to most of the question; only some points are shared'
  },
  {
    min: 0,
    max: 19,
    label: 'No consensus',
    meaning: 'no answer has a majority behind it; they split evenly on the main answer, or each gives a different one'
  }
]

/** The band a score falls in. */
export function consensusLevel(score: number): ConsensusLevel {
  return CONSENSUS_LEVELS.find((level) => score >= level.min) ?? CONSENSUS_LEVELS[CONSENSUS_LEVELS.length - 1]
}

/** What the matrix and the estimates themselves say about agreement. */
export interface PanelFacts {
  /** Panelists the report compares. */
  panelists: number
  /** Rows of the matrix, how many of them every panelist raised, and how many only one did. */
  factors: number
  byAll: number
  byOne: number
  /**
   * The factor the most panelists put first, and how many of the `of` panelists
   * that ranked anything did. null: fewer than two panelists ranked a factor.
   */
  first: { name: string; count: number; of: number } | null
  /** Quantities at least two panelists gave a number for, and how many of those have a value inside every range. */
  quantities: number
  overlapping: number
}

export function panelFacts(report: Pick<AdminReport, 'factors' | 'estimates'>, panelists: string[]): PanelFacts {
  const labels = new Set(panelists)
  const facts: PanelFacts = { panelists: labels.size, factors: 0, byAll: 0, byOne: 0, first: null, quantities: 0, overlapping: 0 }
  if (labels.size < 2) return facts

  // A panelist's first factor is the one it ranked best. It can have several:
  // the administrator gives two factors the same rank when the panelist combined them.
  const best = new Map<string, number>()
  const rows = report.factors.map((factor) => ({
    name: factor.name,
    ranked: factor.positions.filter((p): p is typeof p & { rank: number } => p.rank !== null && labels.has(p.panelist))
  }))
  for (const row of rows) {
    for (const p of row.ranked) best.set(p.panelist, Math.min(best.get(p.panelist) ?? Infinity, p.rank))
  }

  for (const row of rows) {
    facts.factors++
    if (row.ranked.length >= labels.size) facts.byAll++
    else if (row.ranked.length === 1) facts.byOne++
    if (best.size < 2) continue
    const count = row.ranked.filter((p) => p.rank === best.get(p.panelist)).length
    // Factors are sorted by coverage, then by average rank, so the earlier row wins a tie.
    if (count > (facts.first?.count ?? 0)) facts.first = { name: row.name, count, of: best.size }
  }

  for (const quantity of report.estimates ?? []) {
    const ranges = quantity.positions
      .filter((p) => labels.has(p.panelist))
      .map(rangeOf)
      .filter((r): r is Range => r !== null)
    if (ranges.length < 2) continue
    facts.quantities++
    if (poolRanges(ranges)?.overlap) facts.overlapping++
  }
  return facts
}

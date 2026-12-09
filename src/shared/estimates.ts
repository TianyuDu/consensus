// Numeric estimates (#25): each panelist's low / most likely / high value for a
// quantity is read as an 80% range, and the app pools them itself, with no model
// call. Pure functions, so they can be checked offline in plain Node.

import type { EstimatePosition, EstimateQuantity } from './types'

/** 10% of a normal distribution lies above this z: the panelists give 80% ranges. */
const Z80 = 1.2815515655446004

/** A panelist's estimate in order (low ≤ likely ≤ high). */
export interface Range {
  low: number
  high: number
  /** null when the panelist gave a range without a most likely value. */
  likely: number | null
}

/**
 * A panelist's estimate, put in order and completed: a single number becomes a
 * point and a missing bound falls back to the values given. null = no estimate.
 */
export function rangeOf(p: Pick<EstimatePosition, 'low' | 'likely' | 'high'>): Range | null {
  const values = [p.low, p.likely, p.high].filter((v): v is number => v !== null && Number.isFinite(v))
  if (values.length === 0) return null
  const likely = p.likely !== null && Number.isFinite(p.likely) ? p.likely : null
  let low = p.low !== null && Number.isFinite(p.low) ? p.low : Math.min(...values)
  let high = p.high !== null && Number.isFinite(p.high) ? p.high : Math.max(...values)
  if (low > high) [low, high] = [high, low]
  return { low: Math.min(low, likely ?? low), high: Math.max(high, likely ?? high), likely }
}

export interface Pool {
  /** Estimates pooled. */
  count: number
  /** Median and 10th to 90th percentile of the equal-weight mix of the panelists' ranges. */
  median: number
  low: number
  high: number
  /** The values inside every panelist's range; null when there are none, or only one estimate. */
  overlap: [number, number] | null
  /** Lowest low to highest high. */
  span: [number, number]
  /** Pooled on a log scale, because every value is positive. */
  log: boolean
}

/**
 * Pool the panelists' ranges as a linear opinion pool: an equal-weight mix in
 * which each panelist's low, likely and high are its 10th, 50th and 90th
 * percentiles (a normal curve on each side of the likely value, so the shape
 * can be lopsided). Speeds, times and costs grow by multiples, so a quantity
 * whose values are all positive is pooled on a log scale.
 */
export function poolRanges(ranges: Range[]): Pool | null {
  if (ranges.length === 0) return null
  const log = ranges.every((r) => r.low > 0)
  const to = (x: number) => (log ? Math.log(x) : x)
  const from = (y: number) => (log ? Math.exp(y) : y)

  const parts = ranges.map((r) => {
    const low = to(r.low)
    const high = to(r.high)
    // No likely value: the middle of the range (on a log scale, the geometric mean).
    const mid = r.likely === null ? (low + high) / 2 : to(r.likely)
    return { low, high, mid, left: (mid - low) / Z80, right: (high - mid) / Z80 }
  })
  const cdf = (y: number) => parts.reduce((sum, p) => sum + partCdf(p, y), 0) / parts.length
  const bottom = Math.min(...parts.map((p) => p.low))
  const top = Math.max(...parts.map((p) => p.high))
  // Every percentile from the 10th to the 90th lies between the lowest low and the highest high.
  const quantile = (q: number) => {
    let a = bottom
    let b = top
    if (cdf(a) >= q) return a
    for (let i = 0; i < 100; i++) {
      const m = (a + b) / 2
      if (cdf(m) >= q) b = m
      else a = m
    }
    return b
  }

  const lows = ranges.map((r) => r.low)
  const highs = ranges.map((r) => r.high)
  const overlapLow = Math.max(...lows)
  const overlapHigh = Math.min(...highs)
  return {
    count: ranges.length,
    median: from(quantile(0.5)),
    low: from(quantile(0.1)),
    high: from(quantile(0.9)),
    overlap: ranges.length > 1 && overlapLow <= overlapHigh ? [overlapLow, overlapHigh] : null,
    span: [Math.min(...lows), Math.max(...highs)],
    log
  }
}

function partCdf(p: { mid: number; left: number; right: number }, y: number): number {
  if (y < p.mid) return p.left > 0 ? normalCdf((y - p.mid) / p.left) : 0
  return p.right > 0 ? normalCdf((y - p.mid) / p.right) : 1
}

function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2))
}

/** Abramowitz and Stegun 7.1.26 (error below 1.5e-7). */
function erf(x: number): number {
  const ax = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * ax)
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax)
  return x < 0 ? -y : y
}

/** The panel's estimates of one quantity, pooled (null: nobody gave a number). */
export function poolQuantity(quantity: EstimateQuantity): Pool | null {
  return poolRanges(quantity.positions.map(rangeOf).filter((r): r is Range => r !== null))
}

// ------------------------------------------------------------------ drawing

export interface Axis {
  min: number
  max: number
  log: boolean
  ticks: number[]
}

/** Values spanning ten times or more (all positive) get a log axis. */
const LOG_RATIO = 10

/** An axis with round ticks covering every value. */
export function axisFor(values: number[]): Axis {
  const finite = values.filter((v) => Number.isFinite(v))
  if (finite.length === 0) return { min: 0, max: 1, log: false, ticks: [0, 0.5, 1] }
  let lo = Math.min(...finite)
  let hi = Math.max(...finite)

  if (lo > 0 && hi / lo >= LOG_RATIO) {
    const min = lo / 1.25
    const max = hi * 1.25
    const first = Math.floor(Math.log10(min))
    const last = Math.ceil(Math.log10(max))
    const steps = last - first <= 3 ? [1, 2, 5] : [1]
    const ticks: number[] = []
    for (let k = first; k <= last; k++) {
      for (const s of steps) {
        const t = round(s * 10 ** k)
        if (t >= min && t <= max) ticks.push(t)
      }
    }
    return { min, max, log: true, ticks }
  }

  // A zero baseline when the values come close to it; otherwise a small margin.
  if (lo >= 0 && lo <= 0.35 * hi) lo = 0
  else if (lo === hi) {
    const pad = Math.abs(lo) * 0.5 || 1
    lo = lo >= 0 ? Math.max(0, lo - pad) : lo - pad
    hi += pad
  } else {
    const pad = (hi - lo) * 0.04
    lo = lo >= 0 ? Math.max(0, lo - pad) : lo - pad
    hi += pad
  }
  const step = niceStep((hi - lo) / 5)
  const min = round(Math.floor(lo / step) * step)
  const max = round(Math.ceil(hi / step) * step)
  const ticks: number[] = []
  for (let i = 0; min + i * step <= max + step / 2; i++) ticks.push(round(min + i * step))
  return { min, max, log: false, ticks }
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw))
  const f = raw / power
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * power
}

function round(x: number): number {
  return Number(x.toPrecision(12))
}

/** Where a value falls on the axis, from 0 to 100 (%). */
export function axisPosition(axis: Axis, value: number): number {
  const t = (v: number) => (axis.log ? Math.log(v) : v)
  const span = t(axis.max) - t(axis.min)
  if (!(span > 0) || (axis.log && value <= 0)) return 0
  return Math.min(100, Math.max(0, (100 * (t(value) - t(axis.min))) / span))
}

const formats = new Map<string, Intl.NumberFormat>()
function format(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(options)
  let f = formats.get(key)
  if (!f) formats.set(key, (f = new Intl.NumberFormat(undefined, options)))
  return f
}

/** Three significant digits, or whole numbers from 1,000 up. */
export function formatValue(value: number): string {
  return format(Math.abs(value) >= 1000 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }).format(value)
}

/**
 * Pooled numbers carry no more digits than their spread supports: two
 * significant digits, or more only where needed to tell the median and the
 * ends of the 80% range apart.
 */
export function pooledFormat(pool: Pool): (value: number) => string {
  if (pool.low === pool.high) return formatValue
  for (let digits = 2; digits <= 4; digits++) {
    const f = format({ maximumSignificantDigits: digits })
    const apart = (a: number, b: number) => a === b || f.format(a) !== f.format(b)
    if (f.format(pool.low) !== f.format(pool.high) && apart(pool.low, pool.median) && apart(pool.median, pool.high)) {
      return (value) => f.format(value)
    }
  }
  return formatValue
}

/** "0.65 (0.55–0.75)", "0.55–0.75" without a likely value, or "0.65" for a single number. */
export function rangeText(r: Range): string {
  if (r.low === r.high) return formatValue(r.likely ?? r.low)
  const span = `${formatValue(r.low)}–${formatValue(r.high)}`
  return r.likely === null ? span : `${formatValue(r.likely)} (${span})`
}

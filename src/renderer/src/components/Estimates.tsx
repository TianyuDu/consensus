import { useMemo, useState, type CSSProperties } from 'react'
import { Check, Copy } from 'lucide-react'
import type { EstimatePosition, EstimateQuantity, Run } from '../../../shared/types'
import {
  axisFor,
  axisPosition,
  formatValue,
  pooledFormat,
  poolQuantity,
  rangeOf,
  rangeText,
  type Axis,
  type Pool,
  type Range
} from '../../../shared/estimates'
import { matrixColumns, type Column } from './Matrix'

interface Row {
  quantity: EstimateQuantity
  pool: Pool | null
}

/** Quantities in the same unit share one axis. */
interface Group {
  unit: string
  rows: Row[]
  axis: Axis
}

function groupsOf(estimates: EstimateQuantity[]): Group[] {
  const byUnit = new Map<string, { unit: string; rows: Row[] }>()
  for (const quantity of estimates) {
    const key = quantity.unit.trim().toLowerCase().replace(/\s+/g, ' ')
    let group = byUnit.get(key)
    if (!group) byUnit.set(key, (group = { unit: quantity.unit.trim(), rows: [] }))
    group.rows.push({ quantity, pool: poolQuantity(quantity) })
  }
  return [...byUnit.values()].map((group) => ({
    ...group,
    axis: axisFor(
      group.rows.flatMap(({ quantity }) =>
        quantity.positions.flatMap((p) => {
          const r = rangeOf(p)
          return r ? [r.low, r.high] : []
        })
      )
    )
  }))
}

const positionOf = (quantity: EstimateQuantity, column: Column): EstimatePosition | undefined =>
  quantity.positions.find((p) => p.panelist === column.label)

/** A panelist gave no number but said why ("no number"), or did not address the quantity at all ("—"). */
function cellText(position: EstimatePosition | undefined): string {
  const range = position ? rangeOf(position) : null
  if (range) return rangeText(range)
  return position?.note ? 'no number' : '—'
}

const spanText = ([low, high]: [number, number], f: (v: number) => string = formatValue) =>
  low === high ? f(low) : `${f(low)}–${f(high)}`

/** "0.71 (0.59–0.91)": the pooled median and 80% range. */
function poolText(pool: Pool): string {
  const f = pooledFormat(pool)
  return `${f(pool.median)} (${spanText([pool.low, pool.high], f)})`
}

/** Width of a group's value column: its longest value, so large numbers aren't cut off. */
function valueWidth(rows: Row[]): string {
  let chars = 9
  for (const { quantity, pool } of rows) {
    for (const p of quantity.positions) chars = Math.max(chars, [...cellText(p)].length)
    if (pool && pool.count > 1) chars = Math.max(chars, [...poolText(pool)].length)
  }
  return `${Math.min(chars + 1, 30)}ch`
}

function summaryOf(row: Row, columns: Column[]): string {
  const { quantity, pool } = row
  if (!pool) return ''
  const declined = columns.filter((c) => {
    const p = positionOf(quantity, c)
    return p && !rangeOf(p) && p.note
  }).length
  const parts: string[] = []
  if (pool.count === 1) {
    const only = columns.find((c) => {
      const p = positionOf(quantity, c)
      return p && rangeOf(p)
    })
    parts.push(`Only ${only ? only.info.full : 'one model'} gave a number`)
  } else {
    const f = pooledFormat(pool)
    parts.push(`Pooled ${f(pool.median)}, 80% range ${spanText([pool.low, pool.high], f)}`)
    parts.push(pool.overlap ? `every range includes ${spanText(pool.overlap)}` : 'no value is inside every range')
  }
  if (declined) parts.push(`${declined} gave no number`)
  return parts.join(' · ')
}

function toMarkdown(estimates: EstimateQuantity[], columns: Column[]): string {
  const cell = (s: string) => s.replace(/\|/g, '/')
  const header = ['Quantity', ...columns.map((c) => c.info.full), 'Pooled (80% range)', 'Inside every range']
  const lines = [`| ${header.map(cell).join(' | ')} |`, `|${header.map(() => '---').join('|')}|`]
  for (const quantity of estimates) {
    const pool = poolQuantity(quantity)
    const name = quantity.unit ? `${quantity.name} (${quantity.unit})` : quantity.name
    const cells = columns.map((c) => cellText(positionOf(quantity, c)))
    const pooled = pool && pool.count > 1 ? poolText(pool) : '—'
    const overlap = pool?.overlap ? spanText(pool.overlap) : pool && pool.count > 1 ? 'none' : '—'
    lines.push(`| ${[name, ...cells, pooled, overlap].map(cell).join(' | ')} |`)
  }
  return lines.join('\n')
}

/** A bar for the range and a dot for the most likely value, placed on the axis. */
function Marks({ range, axis }: { range: Range; axis: Axis }) {
  const low = axisPosition(axis, range.low)
  const high = axisPosition(axis, range.high)
  const dot = range.likely ?? (range.low === range.high ? range.low : null)
  return (
    <>
      {range.high > range.low && <span className="est-bar" style={{ left: `${low}%`, width: `${high - low}%` }} />}
      {dot !== null && <span className="est-dot" style={{ left: `${axisPosition(axis, dot)}%` }} />}
    </>
  )
}

function Quantity({ row, axis, columns, unit, showNotes }: { row: Row; axis: Axis; columns: Column[]; unit: string; showNotes: boolean }) {
  const { quantity, pool } = row
  const unitSuffix = unit ? ` ${unit}` : ''
  const overlapLeft = pool?.overlap ? axisPosition(axis, pool.overlap[0]) : 0
  const overlapRight = pool?.overlap ? axisPosition(axis, pool.overlap[1]) : 0
  return (
    <div className="est-quantity">
      <div className="est-qhead">
        <span className="est-qname">{quantity.name}</span>
        <span className="est-qsum">{summaryOf(row, columns)}</span>
      </div>
      <div className="est-rows">
        <div className="est-overlay" aria-hidden>
          {axis.ticks.map((t) => (
            <span key={t} className="est-gridline" style={{ left: `${axisPosition(axis, t)}%` }} />
          ))}
          {pool?.overlap && (
            <span className="est-overlap" style={{ left: `${overlapLeft}%`, width: `${overlapRight - overlapLeft}%` }} />
          )}
        </div>
        {columns.map((c) => {
          const position = positionOf(quantity, c)
          const range = position ? rangeOf(position) : null
          const note = position?.note ?? ''
          const name = c.info.full
          const title = range
            ? `${name}: ${rangeText(range)}${unitSuffix}${note ? `. ${note}` : ''}`
            : note
              ? `${name} gave no number: ${note}`
              : `${name} did not address this`
          return (
            <div key={c.label} className={`est-row ${range ? '' : 'empty'}`} title={title} style={{ '--c': c.info.color } as CSSProperties}>
              <span className="est-label">
                <span className="agent-dot" style={{ background: c.info.color }} />
                <span className="est-name">{c.info.name}</span>
                {c.info.detail && <span className="est-detail">{c.info.detail}</span>}
              </span>
              <span className="est-track">{range && <Marks range={range} axis={axis} />}</span>
              <span className="est-value">{cellText(position)}</span>
              {showNotes && note && <span className="est-note">{note}</span>}
            </div>
          )
        })}
        {pool && pool.count > 1 && (
          <div
            className="est-row pooled"
            title={`Pooled: ${poolText(pool)}${unitSuffix}, the median and 80% range of an equal-weight mix of the ${pool.count} models' ranges${pool.log ? ' (on a log scale)' : ''}.`}
          >
            <span className="est-label">
              <span className="est-swatch" />
              <span className="est-name">Pooled</span>
            </span>
            <span className="est-track">
              <Marks range={{ low: pool.low, high: pool.high, likely: pool.median }} axis={axis} />
            </span>
            <span className="est-value">{poolText(pool)}</span>
          </div>
        )}
      </div>
    </div>
  )
}

function AxisLabels({ axis }: { axis: Axis }) {
  return (
    <div className="est-axis" aria-hidden>
      <span />
      <span className="est-axis-track">
        {axis.ticks.map((t) => {
          const left = axisPosition(axis, t)
          const align = left < 3 ? 'start' : left > 97 ? 'end' : 'middle'
          return (
            <span key={t} className={`est-tick ${align}`} style={{ left: `${left}%` }}>
              {formatValue(t)}
            </span>
          )
        })}
      </span>
      <span />
    </div>
  )
}

export function Estimates({ estimates, run, panelists }: { estimates: EstimateQuantity[]; run: Run; panelists: string[] }) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [showNotes, setShowNotes] = useState(false)
  const [copied, setCopied] = useState(false)
  const columns = useMemo(() => matrixColumns(run, panelists), [run, panelists])
  const groups = useMemo(() => groupsOf(estimates), [estimates])

  const copy = async () => {
    await navigator.clipboard.writeText(toMarkdown(estimates, columns))
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="est-wrap">
      <div className="matrix-toolbar">
        <span className="legend">
          <span className="est-key" aria-hidden>
            <span className="est-key-bar" />
            <span className="est-key-dot" />
          </span>
          80% range and most likely value
          {columns.length > 1 && (
            <>
              <span className="legend-sep" />
              <span className="est-key-overlap" aria-hidden /> inside every model&apos;s range
            </>
          )}
        </span>
        <span className="spacer" />
        <div className="segmented compact">
          <button className={view === 'chart' ? 'on' : ''} onClick={() => setView('chart')}>
            Chart
          </button>
          <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>
            Table
          </button>
        </div>
        {view === 'chart' && (
          <label className="check-inline">
            <input type="checkbox" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} />
            Show assumptions
          </label>
        )}
        <button className="btn ghost small" onClick={() => void copy()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy as Markdown'}
        </button>
      </div>

      {view === 'chart' ? (
        <div className="est-chart">
          {groups.map((group, g) => (
            <div key={g} className="est-group" style={{ '--est-value': valueWidth(group.rows) } as CSSProperties}>
              <div className="est-unit">
                {group.unit || 'No unit given'}
                {group.axis.log && <span className="est-scale">log scale</span>}
              </div>
              {group.rows.map((row, i) => (
                <Quantity key={i} row={row} axis={group.axis} columns={columns} unit={group.unit} showNotes={showNotes} />
              ))}
              <AxisLabels axis={group.axis} />
            </div>
          ))}
        </div>
      ) : (
        <div className="matrix-scroll">
          <table className="matrix est-table">
            <thead>
              <tr>
                <th className="factor-col">Quantity</th>
                {columns.map((c) => (
                  <th key={c.label} className="agent-col">
                    <span className="col-head">
                      <span className="agent-dot" style={{ background: c.info.color }} />
                      {c.info.name}
                      {c.info.detail && <span className="col-detail">{c.info.detail}</span>}
                    </span>
                  </th>
                ))}
                <th className="num-col">Pooled (80% range)</th>
                <th className="num-col">Inside every range</th>
              </tr>
            </thead>
            <tbody>
              {estimates.map((quantity, i) => {
                const pool = poolQuantity(quantity)
                return (
                  <tr key={i}>
                    <td className="factor-col">
                      <div className="factor-name">{quantity.name}</div>
                      {quantity.unit && <div className="factor-desc">{quantity.unit}</div>}
                    </td>
                    {columns.map((c) => {
                      const position = positionOf(quantity, c)
                      return (
                        <td key={c.label} className="agent-col">
                          <span className="mono">{cellText(position)}</span>
                          {position?.note && <div className="cell-note">{position.note}</div>}
                        </td>
                      )
                    })}
                    <td className="num-col mono">{pool && pool.count > 1 ? poolText(pool) : '—'}</td>
                    <td className="num-col mono">{pool?.overlap ? spanText(pool.overlap) : pool && pool.count > 1 ? 'none' : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="est-foot">
        Each bar is a model&apos;s 80% range for the number, and the dot its most likely value. The pooled row mixes the ranges
        with equal weight. The models learned from overlapping data, so the spread shows how far they disagree, not how likely
        each value is.
      </p>
    </div>
  )
}

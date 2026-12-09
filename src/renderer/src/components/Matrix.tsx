import { Fragment, useMemo, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { AdminReport, MatrixFactor, Run } from '../../../shared/types'
import { seatInfo, type SeatInfo } from '../lib'

export interface Column {
  label: string
  seatId: string
  info: SeatInfo
}

function rankClass(rank: number): string {
  if (rank === 1) return 'r1'
  if (rank <= 3) return 'r2'
  if (rank <= 6) return 'r3'
  return 'r4'
}

function stats(factor: MatrixFactor) {
  const ranks = factor.positions.map((p) => p.rank).filter((r): r is number => r !== null)
  return {
    covered: ranks.length,
    avg: ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null
  }
}

type Tier = 'all' | 'some' | 'one'

/** Factors arrive sorted by coverage, so the table reads in three parts: raised by all, by some, by one. */
function tierOf(covered: number, total: number): Tier | null {
  if (total < 2) return null
  if (covered >= total) return 'all'
  return covered <= 1 ? 'one' : 'some'
}

function tierLabel(tier: Tier, total: number): string {
  if (tier === 'all') return total === 2 ? 'Raised by both models' : `Raised by all ${total} models`
  return tier === 'one' ? 'Raised by one model' : 'Raised by some models'
}

function tierCount(factors: MatrixFactor[], tier: Tier, total: number): string {
  const n = factors.filter((f) => tierOf(stats(f).covered, total) === tier).length
  return `${n} factor${n === 1 ? '' : 's'}`
}

/** Columns in panel order (not label order), limited to panelists the administrator saw. */
export function matrixColumns(run: Run, panelists: string[]): Column[] {
  const bySeat = new Map<string, string>()
  for (const [label, seatId] of Object.entries(run.labels)) bySeat.set(seatId, label)
  return run.panel
    .map((seatId) => ({ seatId, label: bySeat.get(seatId) ?? '', info: seatInfo(run, seatId) }))
    .filter((c) => c.label && panelists.includes(c.label))
}

function toMarkdown(report: AdminReport, columns: Column[]): string {
  const header = ['Factor', ...columns.map((c) => c.info.full), 'Coverage']
  const lines = [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`]
  for (const factor of report.factors) {
    const cells = columns.map((c) => {
      const rank = factor.positions.find((p) => p.panelist === c.label)?.rank
      return rank == null ? '—' : `#${rank}`
    })
    const { covered } = stats(factor)
    lines.push(`| ${factor.name.replace(/\|/g, '/')} | ${cells.join(' | ')} | ${covered}/${columns.length} |`)
  }
  return lines.join('\n')
}

export function Matrix({ report, run, panelists }: { report: AdminReport; run: Run; panelists: string[] }) {
  const [showNotes, setShowNotes] = useState(false)
  const [copied, setCopied] = useState(false)
  const columns = useMemo(() => matrixColumns(run, panelists), [run, panelists])

  if (report.factors.length === 0) {
    return <p className="muted">The administrator did not find distinct factors to compare for this question.</p>
  }

  const copy = async () => {
    await navigator.clipboard.writeText(toMarkdown(report, columns))
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="matrix-wrap">
      <div className="matrix-toolbar">
        <span className="legend">
          <span className="rank-pill r1">1</span> the rank each model gave the factor
          <span className="legend-sep" />
          <span className="rank-missing">—</span> not mentioned
        </span>
        <span className="spacer" />
        <label className="check-inline">
          <input type="checkbox" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} />
          Show notes
        </label>
        <button className="btn ghost small" onClick={() => void copy()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy as Markdown'}
        </button>
      </div>

      <div className="matrix-scroll">
        <table className="matrix">
          <thead>
            <tr>
              <th className="factor-col">Factor</th>
              {columns.map((c) => (
                <th key={c.label} className="agent-col">
                  <span className="col-head">
                    <span className="agent-dot" style={{ background: c.info.color }} />
                    {c.info.name}
                    {c.info.detail && <span className="col-detail">{c.info.detail}</span>}
                  </span>
                </th>
              ))}
              <th className="num-col">Coverage</th>
              <th className="num-col">Avg rank</th>
            </tr>
          </thead>
          <tbody>
            {report.factors.map((factor, i) => {
              const { covered, avg } = stats(factor)
              const tier = tierOf(covered, columns.length)
              const previous = i > 0 ? tierOf(stats(report.factors[i - 1]).covered, columns.length) : null
              return (
                <Fragment key={`${factor.name}-${i}`}>
                  {tier && tier !== previous && (
                    <tr className="tier">
                      <th colSpan={columns.length + 3} scope="rowgroup">
                        {tierLabel(tier, columns.length)}
                        <span className="tier-count">{tierCount(report.factors, tier, columns.length)}</span>
                      </th>
                    </tr>
                  )}
                <tr>
                  <td className="factor-col">
                    <div className="factor-name">{factor.name}</div>
                    {factor.description && <div className="factor-desc">{factor.description}</div>}
                  </td>
                  {columns.map((c) => {
                    const position = factor.positions.find((p) => p.panelist === c.label)
                    const name = c.info.full
                    const rank = position?.rank ?? null
                    return (
                      <td
                        key={c.label}
                        className="agent-col"
                        title={rank === null ? `${name} did not mention this` : position?.note || undefined}
                      >
                        {rank === null ? (
                          <span className="rank-missing">—</span>
                        ) : (
                          <span className={`rank-pill ${rankClass(rank)}`}>{rank}</span>
                        )}
                        {showNotes && position?.note && <div className="cell-note">{position.note}</div>}
                      </td>
                    )
                  })}
                  <td className="num-col">
                    <span className="coverage">
                      <span className="coverage-dots">
                        {columns.map((_, k) => (
                          <span key={k} className={k < covered ? 'on' : ''} />
                        ))}
                      </span>
                      {covered}/{columns.length}
                    </span>
                  </td>
                  <td className="num-col mono">{avg === null ? '—' : avg.toFixed(1)}</td>
                </tr>
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

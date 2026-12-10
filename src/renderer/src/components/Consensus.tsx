import { useMemo } from 'react'
import { CONSENSUS_LEVELS, consensusLevel, panelFacts, type ConsensusLevel, type PanelFacts } from '../../../shared/consensus'
import type { AdminReport } from '../../../shared/types'

interface Fact {
  label: string
  /** "5 of 17" */
  value: string
  /** Shown under the label: the factor the count is about. */
  note?: string
}

/** What the app counts in the matrix and the estimates, one row each. */
function factRows(facts: PanelFacts): Fact[] {
  const rows: Fact[] = []
  const every = facts.panelists === 2 ? 'both models' : `all ${facts.panelists} models`
  if (facts.factors > 0) {
    rows.push({ label: `Factors raised by ${every}`, value: `${facts.byAll} of ${facts.factors}` })
    rows.push({ label: 'Factors raised by only one model', value: `${facts.byOne} of ${facts.factors}` })
  }
  if (facts.first) {
    const { name, count, of } = facts.first
    // A model whose answer gave the matrix no ranked factor cannot have a first one.
    const who = of < facts.panelists ? 'Models with a ranking' : 'Models'
    rows.push(
      count > 1
        ? { label: `${who} that put the same factor first`, value: `${count} of ${of}`, note: name }
        : { label: `${who} that put the same factor first`, value: `none of ${of}` }
    )
  }
  if (facts.quantities > 0) {
    rows.push({ label: 'Quantities with a value inside every range', value: `${facts.overlapping} of ${facts.quantities}` })
  }
  return rows
}

/** "In the matrix and the estimates": where the counts come from. */
function countedIn(facts: PanelFacts): string {
  const sources = [facts.factors > 0 && 'the matrix', facts.quantities > 0 && 'the estimates'].filter(Boolean)
  return `In ${sources.join(' and ')}`
}

const bandText = (level: ConsensusLevel) => `${level.min}–${level.max} · ${level.label}: ${level.meaning}.`

/** The five bands, lowest first; the score's band and those below it are inked. */
function Meter({ level }: { level: ConsensusLevel | null }) {
  const bands = [...CONSENSUS_LEVELS].reverse()
  return (
    <span className="consensus-meter" aria-hidden>
      {bands.map((band) => (
        <span key={band.min} className={level && band.min <= level.min ? 'on' : ''} title={bandText(band)} />
      ))}
    </span>
  )
}

interface Props {
  report: AdminReport
  /** Panelist labels the administrator was given. */
  panelists: string[]
  /** The administrator's reason, with the panelists' labels already replaced by model names. */
  reason: string
}

/**
 * The report's opening line: how far the models agree. The score and its reason
 * are the administrator's; the counts beside them are the app's own.
 */
export function Consensus({ report, panelists, reason }: Props) {
  const facts = useMemo(() => panelFacts(report, panelists), [report, panelists])
  const rows = useMemo(() => factRows(facts), [facts])

  if (panelists.length < 2) {
    return (
      <section className="consensus alone" aria-label="Consensus score">
        <div className="consensus-rating">
          <div className="consensus-kicker">Consensus score</div>
          <p className="consensus-none">Only one model answered, so there is no agreement to measure.</p>
        </div>
      </section>
    )
  }

  const score = report.consensus?.score ?? null
  const level = score === null ? null : consensusLevel(score)
  return (
    <section className={`consensus ${rows.length ? '' : 'alone'}`} aria-label="Consensus score">
      <div className="consensus-rating">
        <div className="consensus-kicker">
          Consensus score <span className="consensus-by">rated by the administrator</span>
        </div>
        {level ? (
          <div className="consensus-verdict" title={`${score} out of 100. ${bandText(level)}`}>
            <span className="consensus-figure">
              <span className="consensus-score">{score}</span>
              <span className="consensus-out">/100</span>
            </span>
            <span className="consensus-level">
              {level.label}
              <Meter level={level} />
            </span>
          </div>
        ) : (
          <div className="consensus-verdict">
            <span className="consensus-level">
              Not rated
              <Meter level={null} />
            </span>
          </div>
        )}
        {level && reason && <p className="consensus-reason">{reason}</p>}
        {!level && (
          <p className="consensus-none">
            {report.consensus
              ? 'The administrator gave no score. Run it again to get one.'
              : 'This report was written before the administrator rated consensus. Run it again to get a score.'}
          </p>
        )}
        {level && (
          <p className="consensus-foot">
            The score is the administrator&apos;s judgement on a fixed scale. Two administrators can read the same answers
            differently, so compare scores from the same one. Agreement is not proof, because the models learned from
            overlapping data.
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <div className="consensus-facts">
          <div className="consensus-kicker" title="The app counts these itself, with no model call, so you can check the score against them">
            {countedIn(facts)} <span className="consensus-by">counted by the app</span>
          </div>
          <dl>
            {rows.map((row) => (
              <div key={row.label} className="consensus-fact">
                <dt>
                  {row.label}
                  {row.note && <span className="consensus-fact-note">{row.note}</span>}
                </dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}

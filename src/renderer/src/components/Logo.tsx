import type { CSSProperties } from 'react'

/** A curve of glass adds its light to what is under it. */
const LIGHT: CSSProperties = { mixBlendMode: 'screen' }

const BASE = 742

/** A bell curve on the icon's 1024 grid, standing on the baseline. `closed` makes it a shape to fill. */
function bell(mean: number, sigma: number, height: number, closed = true): string {
  const points: string[] = []
  for (let x = 96; x <= 928; x += 8) {
    const y = BASE - height * Math.exp(-((x - mean) ** 2) / (2 * sigma ** 2))
    points.push(`${x} ${Math.round(y * 10) / 10}`)
  }
  return `M${points.join(' L')}${closed ? ` L928 ${BASE} L96 ${BASE} Z` : ''}`
}

/** The agents' answers: colour, mean, spread, height. The same numbers as in build/icon.svg. */
const ANSWERS: Array<[string, number, number, number]> = [
  ['#d97757', 356, 118, 250],
  ['#8b5cf6', 470, 128, 232],
  ['#4c8df6', 566, 122, 244],
  ['#10a37f', 668, 116, 252]
]
const ANSWER_SHAPES = ANSWERS.map(([colour, mean, sigma, height]) => ({ colour, d: bell(mean, sigma, height) }))
const ANSWER_EDGES = ANSWERS.map(([, mean, sigma, height]) => bell(mean, sigma, height, false))
const POSTERIOR = bell(512, 50, 468)
/** On a small mark the posterior is drawn a little wider, so it can still be read. */
const POSTERIOR_SMALL = bell(512, 62, 468)

/**
 * The app mark, as on the icon (build/icon.svg): on a tile of ink, each agent's answer is a wide curve
 * of glass in its colour, and one narrow white curve rises where they overlap.
 */
export function Logo({ size = 28 }: { size?: number }) {
  const small = size < 40
  // A hairline at any size: about half a pixel on screen.
  const hairline = (824 / size) * 0.6
  return (
    <svg width={size} height={size} viewBox="100 100 824 824" aria-hidden="true">
      <defs>
        <linearGradient id="logo-ink" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#303037" />
          <stop offset="0.5" stopColor="#18181c" />
          <stop offset="1" stopColor="#0b0b0d" />
        </linearGradient>
        <linearGradient id="logo-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.4" />
          <stop offset="0.35" stopColor="#ffffff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.14" />
        </linearGradient>
        <clipPath id="logo-tile">
          <rect x="100" y="100" width="824" height="824" rx="186" />
        </clipPath>
      </defs>
      {/* Kept to itself, so the curves' light mixes with the tile and not with the page behind the mark. */}
      <g clipPath="url(#logo-tile)" style={{ isolation: 'isolate' }}>
        <rect x="100" y="100" width="824" height="824" fill="url(#logo-ink)" />
        {ANSWER_SHAPES.map((answer) => (
          <path key={answer.colour} d={answer.d} fill={answer.colour} opacity="0.86" style={LIGHT} />
        ))}
        {!small && (
          <g fill="none" stroke="#ffffff" strokeOpacity="0.32" strokeWidth={hairline}>
            {ANSWER_EDGES.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
        )}
        <path d={small ? POSTERIOR_SMALL : POSTERIOR} fill="#ffffff" />
        <rect x="96" y={BASE} width="832" height={small ? 14 : 5} fill="#ffffff" opacity="0.5" />
        <rect x="100" y="100" width="824" height="824" rx="186" fill="none" stroke="url(#logo-rim)" strokeWidth={hairline * 2} />
      </g>
    </svg>
  )
}

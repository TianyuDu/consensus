import type { CSSProperties } from 'react'

/** A lens adds its light to what is under it. */
const LIGHT: CSSProperties = { mixBlendMode: 'screen' }

/**
 * The app mark, as on the icon (build/icon.svg): four lenses of glass in the agents' colours on a
 * tile of ink. Their light adds up where they overlap, and it is white where all four meet.
 */
export function Logo({ size = 28 }: { size?: number }) {
  // On a small mark the check is drawn larger and heavier, so it can still be read.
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
        <linearGradient id="logo-lens-rim" x1="0.15" y1="0.1" x2="0.85" y2="0.9">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.05" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.35" />
        </linearGradient>
        <radialGradient id="logo-core" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <clipPath id="logo-tile">
          <rect x="100" y="100" width="824" height="824" rx="186" />
        </clipPath>
      </defs>
      {/* Kept to itself, so the lenses' light mixes with the tile and not with the page behind the mark. */}
      <g clipPath="url(#logo-tile)" style={{ isolation: 'isolate' }}>
        <rect x="100" y="100" width="824" height="824" fill="url(#logo-ink)" />
        <circle cx="402" cy="402" r="212" fill="#d97757" opacity="0.94" style={LIGHT} />
        <circle cx="622" cy="402" r="212" fill="#4c8df6" opacity="0.94" style={LIGHT} />
        <circle cx="402" cy="622" r="212" fill="#8b5cf6" opacity="0.94" style={LIGHT} />
        <circle cx="622" cy="622" r="212" fill="#10a37f" opacity="0.94" style={LIGHT} />
        <g fill="none" stroke="url(#logo-lens-rim)" strokeWidth={hairline}>
          <circle cx="402" cy="402" r="210" />
          <circle cx="622" cy="402" r="210" />
          <circle cx="402" cy="622" r="210" />
          <circle cx="622" cy="622" r="210" />
        </g>
        <circle cx="512" cy="512" r="120" fill="url(#logo-core)" style={LIGHT} />
        <path
          d="M459 518 l37 37 l69 -76"
          transform={small ? 'translate(512 517) scale(1.3) translate(-512 -517)' : undefined}
          stroke="#1c1c1e"
          strokeWidth={small ? 30 : 26}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="100" y="100" width="824" height="824" rx="186" fill="none" stroke="url(#logo-rim)" strokeWidth={hairline * 2} />
      </g>
    </svg>
  )
}

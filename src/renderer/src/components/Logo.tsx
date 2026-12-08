/** The app mark: four panelists connected to the administrator in the middle. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="100 100 824 824" aria-hidden="true">
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#34367a" />
          <stop offset="1" stopColor="#16173a" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="190" fill="url(#logo-bg)" />
      <g stroke="#ffffff" strokeOpacity="0.3" strokeWidth="16" strokeLinecap="round">
        <line x1="512" y1="512" x2="310" y2="310" />
        <line x1="512" y1="512" x2="714" y2="310" />
        <line x1="512" y1="512" x2="310" y2="714" />
        <line x1="512" y1="512" x2="714" y2="714" />
      </g>
      <circle cx="310" cy="310" r="78" fill="#d97757" />
      <circle cx="714" cy="310" r="78" fill="#10a37f" />
      <circle cx="310" cy="714" r="78" fill="#4c8df6" />
      <circle cx="714" cy="714" r="78" fill="#8b5cf6" />
      <circle cx="512" cy="512" r="104" fill="#ffffff" />
      <path
        d="M462 516 l34 34 l66 -72"
        stroke="#26285e"
        strokeWidth="26"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

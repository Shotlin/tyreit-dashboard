/* The customer app's mark: the letters with our 3D tyre as the dot of the i. The tyre never stands still.
   Client change 1 asks for a "speedway" logo: upload it in Settings and it replaces this one everywhere. */
import { useId } from 'react'
import { LOGO_PATHS } from './logoPaths'
import { useDb } from '../data'

export function Logo({ height = 30, ink = 'var(--maroon)' }: { height?: number; ink?: string }) {
  const custom = useDb().settings.logo, glow = useId()
  if (custom) return <img src={custom} alt="Tyre It" style={{ height, maxWidth: height * 4, objectFit: 'contain' }} />
  return (
    <svg className="logo" height={height} width={(height * 1632) / 636} viewBox="292 58 1632 636" role="img" aria-label="Tyre It">
      {LOGO_PATHS.map((d, i) => <path key={i} d={d} fill={ink} fillRule="evenodd" transform={i > 3 ? 'translate(40 0)' : undefined} />)}
      {/* On dark backgrounds a soft glow keeps the black rubber apart from them. */}
      {ink.includes('butter') && (
        <>
          <radialGradient id={glow}><stop offset=".55" stopColor={ink} stopOpacity=".55" /><stop offset="1" stopColor={ink} stopOpacity="0" /></radialGradient>
          <circle cx="1554" cy="160" r="229" fill={`url(#${glow})`} />
        </>
      )}
      {/* One 256 px frame of the 6 x 2 sheet at a time; it stands a little above the letters. */}
      <svg x="1378" y="-16" width="352" height="352" viewBox="0 0 256 256">
        <image className="roll" href="/logo-tyre.webp" width="1536" height="512" />
      </svg>
    </svg>
  )
}

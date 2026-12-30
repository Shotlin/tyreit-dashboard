/* The customer app's mark. The tyre on the i never stands still.
   Client change 1 asks for a "speedway" logo: upload it in Settings and it replaces this one everywhere. */
import { LOGO_PATHS } from './logoPaths'
import { useDb } from '../data'

const tyre = (() => {
  const n = 26, s = (Math.PI * 2) / n, r = 134
  const at = (a: number, d: number) => `${(Math.cos(a) * d).toFixed(1)} ${(Math.sin(a) * d).toFixed(1)}`
  let d = ''
  for (let i = 0; i < n; i++) {
    const a = i * s
    d += `${i ? 'L' : 'M'}${at(a, r)}` + [at(a + s * 0.35, r + 0.6), at(a + s * 0.7, r), at(a + s * 0.78, r - 11), at(a + s * 0.92, r - 11)].map(p => 'L' + p).join('')
  }
  return `${d}ZM62 0A62 62 0 1 0 -62 0A62 62 0 1 0 62 0Z`
})()

export function Logo({ height = 30, ink = 'var(--maroon)', dot = 'var(--red)' }: { height?: number; ink?: string; dot?: string }) {
  const custom = useDb().settings.logo
  if (custom) return <img src={custom} alt="Tyre It" style={{ height, maxWidth: height * 4, objectFit: 'contain' }} />
  return (
    <svg className="logo" height={height} width={(height * 1632) / 636} viewBox="292 58 1632 636" role="img" aria-label="Tyre It">
      {LOGO_PATHS.map((d, i) => <path key={i} d={d} fill={ink} fillRule="evenodd" transform={i > 3 ? 'translate(40 0)' : undefined} />)}
      <g transform="translate(1554 202)">
        <g className="spin">
          <path d={tyre} fill={dot} fillRule="evenodd" />
          <circle r="98" fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="7" />
        </g>
      </g>
    </svg>
  )
}

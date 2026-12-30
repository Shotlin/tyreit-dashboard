/* One-series charts: a single brand hue, thin marks, hover detail, and the values also available as text. */
import { useState } from 'react'

export type Point = { label: string; value: number }

const nice = (max: number) => {
  if (max <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p
}

export function Columns({ data, format, label, height = 180 }: { data: Point[]; format: (v: number) => string; label: string; height?: number }) {
  const [hot, setHot] = useState<number | null>(null)
  const top = nice(Math.max(...data.map(d => d.value), 0))
  const last = data.length - 1
  return (
    <figure className="columns" aria-label={label}>
      <div className="plot" style={{ height }} onMouseLeave={() => setHot(null)}>
        {[1, 0.5].map(g => <span key={g} className="grid" style={{ bottom: `${g * 100}%` }}><em>{format(top * g)}</em></span>)}
        <div className="bars">
          {data.map((d, i) => (
            <button type="button" key={d.label} className={hot === i ? 'hot' : ''} aria-label={`${d.label}: ${format(d.value)}`} onMouseEnter={() => setHot(i)} onFocus={() => setHot(i)} onBlur={() => setHot(null)}>
              <i style={{ height: `${(d.value / top) * 100}%` }} />
              {hot === i && <span className="tip" style={i > last / 2 ? { right: 0 } : { left: 0 }}><b>{format(d.value)}</b>{d.label}</span>}
            </button>
          ))}
        </div>
      </div>
      <figcaption><span>{data[0]?.label}</span><span>{data[Math.floor(last / 2)]?.label}</span><span>{data[last]?.label}</span></figcaption>
    </figure>
  )
}

export function HBars({ data, format, onPick }: { data: (Point & { hint?: string; key?: string })[]; format: (v: number) => string; onPick?: (key: string) => void }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <ul className="hbars">
      {data.map(d => (
        <li key={d.label} title={d.hint} className={onPick ? 'click' : ''} onClick={() => onPick?.(d.key ?? d.label)}>
          <span>{d.label}</span>
          <div><i style={{ width: `${(d.value / max) * 100}%` }} /></div>
          <b>{format(d.value)}</b>
        </li>
      ))}
    </ul>
  )
}

export const Meter = ({ value, target, lowerIsBetter }: { value: number; target: number; lowerIsBetter?: boolean }) => {
  const good = lowerIsBetter ? value <= target : value >= target
  const max = lowerIsBetter ? Math.max(target * 2, value) : 100
  return <div className={`meter ${good ? 'good' : 'bad'}`}><i style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /><s style={{ left: `${Math.min(100, (target / max) * 100)}%` }} /></div>
}

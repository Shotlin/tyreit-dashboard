import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Bookmark, Download, Search, X } from 'lucide-react'
import { exportCsv, type Cell } from '../lib/format'
import { Button, Empty, ask, toast } from './kit'

export type Column<R> = { key: string; label: string; value: (r: R) => Cell; render?: (r: R) => ReactNode; num?: boolean; hide?: 'sm' | 'md'; noExport?: boolean }
export type Filter<R> = { key: string; label: string; options: [string, string][]; get: (r: R) => string | string[] }
type View = { name: string; q: string; f: Record<string, string>; sort: [string, 1 | -1] | null }

const read = (k: string): View[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]') } catch { return [] } }

export function DataTable<R>({ id, rows, columns, rowKey, onRow, filters = [], bulk, exportName, noExport, toolbar, empty = 'Nothing here', pageSize = 25, sort: initial }: {
  id: string; rows: R[]; columns: Column<R>[]; rowKey: (r: R) => string; onRow?: (r: R) => void; filters?: Filter<R>[]
  bulk?: (ids: string[], clear: () => void) => ReactNode; exportName?: string; noExport?: boolean; toolbar?: ReactNode; empty?: string; pageSize?: number; sort?: [string, 1 | -1]
}) {
  const [params] = useSearchParams()
  const fromUrl = () => Object.fromEntries(filters.map(f => [f.key, params.get(f.key) ?? '']).filter(([, v]) => v))
  const [q, setQ] = useState(params.get('q') ?? '')
  const [f, setF] = useState<Record<string, string>>(fromUrl)
  const [sort, setSort] = useState<[string, 1 | -1] | null>(initial ?? null)
  const [page, setPage] = useState(0)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const key = `tyreit.views.${id}`
  const [views, setViews] = useState<View[]>(() => read(key))

  const qs = params.toString()
  useEffect(() => { if (qs) { setQ(params.get('q') ?? ''); setF(fromUrl()) } }, [qs])

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    let out = rows.filter(r => {
      if (words.length) { const hay = columns.map(c => c.value(r)).join(' ').toLowerCase(); if (!words.every(w => hay.includes(w))) return false }
      return filters.every(x => { const want = f[x.key]; if (!want) return true; const have = x.get(r); return Array.isArray(have) ? have.includes(want) : have === want })
    })
    const col = sort && columns.find(c => c.key === sort[0])
    if (col && sort) out = [...out].sort((a, b) => { const x = col.value(a), y = col.value(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * sort[1] })
    return out
  }, [rows, columns, filters, q, f, sort])

  const pages = Math.max(1, Math.ceil(shown.length / pageSize)), at = Math.min(page, pages - 1)
  const slice = shown.slice(at * pageSize, (at + 1) * pageSize)
  const ids = shown.map(rowKey)
  const chosen = ids.filter(i => sel.has(i))
  const all = chosen.length > 0 && chosen.length === ids.length
  const active = q || Object.values(f).some(Boolean)

  const save = async () => {
    const name = await ask({ title: 'Save this view', confirm: 'Save view', reason: 'Name for this view' })
    if (!name) return
    const next = [...views.filter(v => v.name !== name), { name, q, f, sort }]
    setViews(next); localStorage.setItem(key, JSON.stringify(next)); toast('View saved')
  }
  const drop = (name: string) => { const next = views.filter(v => v.name !== name); setViews(next); localStorage.setItem(key, JSON.stringify(next)) }
  const csv = () => {
    const cols = columns.filter(c => !c.noExport), list = chosen.length ? shown.filter(r => sel.has(rowKey(r))) : shown
    exportCsv(exportName ?? id, cols.map(c => c.label), list.map(r => cols.map(c => c.value(r))))
    toast(`${list.length} rows exported`)
  }

  return (
    <div className="table-wrap">
      <div className="table-tools">
        <label className="search"><Search size={15} /><input type="search" value={q} placeholder="Search this list" aria-label="Search this list" onChange={e => { setQ(e.target.value); setPage(0) }} /></label>
        {filters.map(x => (
          <select key={x.key} aria-label={x.label} value={f[x.key] ?? ''} className={f[x.key] ? 'on' : ''} onChange={e => { setF({ ...f, [x.key]: e.target.value }); setPage(0) }}>
            <option value="">{x.label}: all</option>
            {x.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
        {active && <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => { setQ(''); setF({}) }}>Clear</Button>}
        <span className="grow" />
        {toolbar}
        <Button size="sm" variant="ghost" icon={<Bookmark size={14} />} onClick={save}>Save view</Button>
        {!noExport && <Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={csv} disabled={!shown.length}>CSV</Button>}
      </div>
      {views.length > 0 && <div className="chips">{views.map(v => <span key={v.name} className="chip"><button type="button" onClick={() => { setQ(v.q); setF(v.f); setSort(v.sort); setPage(0) }}>{v.name}</button><button type="button" aria-label={`Delete view ${v.name}`} onClick={() => drop(v.name)}><X size={12} /></button></span>)}</div>}
      {bulk && chosen.length > 0 && <div className="bulk"><strong>{chosen.length} selected</strong>{bulk(chosen, () => setSel(new Set()))}<Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Clear selection</Button></div>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {bulk && <th className="check"><input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSel(all ? new Set() : new Set(ids))} /></th>}
              {columns.map(c => (
                <th key={c.key} className={`${c.num ? 'num' : ''} ${c.hide ? 'hide-' + c.hide : ''}`} aria-sort={sort?.[0] === c.key ? (sort[1] === 1 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" onClick={() => setSort(sort?.[0] === c.key ? [c.key, -sort[1] as 1 | -1] : [c.key, c.num ? -1 : 1])}>{c.label}{sort?.[0] === c.key && (sort[1] === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map(r => {
              const k = rowKey(r)
              return (
                <tr key={k} className={`${onRow ? 'click' : ''} ${sel.has(k) ? 'sel' : ''}`} tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(r)} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && onRow?.(r)}>
                  {bulk && <td className="check" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label="Select row" checked={sel.has(k)} onChange={() => { const n = new Set(sel); n.has(k) ? n.delete(k) : n.add(k); setSel(n) }} /></td>}
                  {columns.map(c => <td key={c.key} data-label={c.label} className={`${c.num ? 'num' : ''} ${c.hide ? 'hide-' + c.hide : ''}`}>{c.render ? c.render(r) : c.value(r)}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
        {!shown.length && <Empty title={empty} hint={active ? 'Try clearing the search or filters.' : undefined} />}
      </div>
      <div className="table-foot">
        <span>{shown.length} of {rows.length}</span>
        {pages > 1 && <span className="row"><Button size="sm" variant="ghost" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</Button><span>Page {at + 1} of {pages}</span><Button size="sm" variant="ghost" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button></span>}
      </div>
    </div>
  )
}

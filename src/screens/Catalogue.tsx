import { useMemo, useState } from 'react'
import { Download, ImageOff, Plus, Upload } from 'lucide-react'
import { api, useDb, useMe } from '../data'
import { CSV_COLUMNS, SEGMENT_NAME, SEGMENTS, validateImport, type ImportRow } from '../data/rules'
import type { Product } from '../data/types'
import { cap, dateTime, exportCsv, inr } from '../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, PageHeader, Switch, Tabs, ask, run } from '../ui/kit'
import { DataTable } from '../ui/table'
import { productName, useLookups } from './common'

export default function Catalogue() {
  const l = useLookups(), { db } = l
  const [tab, setTab] = useState<'all' | 'retread' | 'imports'>('all')
  const [edit, setEdit] = useState<Product | null>(null), [importing, setImporting] = useState(false)
  const rows = useMemo(() => db.products.filter(p => tab !== 'retread' || p.condition !== 'new'), [db, tab])
  const off = (['retread', 'refurbished'] as const).filter(c => !db.settings.conditionsEnabled.includes(c))
  const toggle = async (ids: string[], active: boolean, clear?: () => void) => {
    const r = active ? '' : await ask({ title: `Deactivate ${ids.length} product${ids.length > 1 ? 's' : ''}`, confirm: 'Deactivate', danger: true, reason: 'Reason' })
    if (r === null) return
    if (await run(api.setProductsActive(ids, active, r), active ? 'Activated' : 'Deactivated')) clear?.()
  }
  const blank = (): Product => ({ id: 'P-new-' + Date.now(), sku: '', brandId: db.brands[0].id, name: '', pattern: '', kind: 'tyre', segment: 'passenger_car', size: '', load: '', speed: '', construction: 'Radial', tubeless: true, season: 'All season', condition: 'new', mrp: 0, warrantyMonths: 60, active: false, hasImages: false, compliance: false, fitment: [] })
  return (
    <>
      <PageHeader title="Catalogue" sub="One product master for every tyre and tube, from bikes to off-road."
        actions={<><Button icon={<Upload size={15} />} onClick={() => setImporting(true)}>Import CSV</Button><Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit(blank())}>Add product</Button></>} />
      <Tabs tabs={[['all', 'All products'], ['retread', 'Retread and refurbished'], ['imports', 'Imports', db.imports.filter(i => i.status === 'staged').length]]} value={tab} onChange={setTab} />
      {tab === 'retread' && <Note tone={off.length ? 'warn' : undefined}>{off.length ? `Switched off in Settings: ${off.join(' and ')}. Those listings are hidden everywhere.` : 'Customers can order these like new tyres, always with the condition shown. Each listing goes live only when you switch it on.'}</Note>}
      {tab === 'imports' ? <Imports /> : (
        <Card flush>
          <DataTable id="catalogue" rows={rows} rowKey={p => p.id} onRow={setEdit} exportName="tyreit-catalogue"
            filters={[
              { key: 'brand', label: 'Brand', options: db.brands.map(b => [b.id, b.name]), get: p => p.brandId },
              { key: 'segment', label: 'Segment', options: SEGMENTS.map(s => [s, SEGMENT_NAME[s]]), get: p => p.segment },
              { key: 'kind', label: 'Kind', options: [['tyre', 'Tyre'], ['tube', 'Tube']], get: p => p.kind },
              { key: 'state', label: 'State', options: [['on', 'Live'], ['off', 'Off']], get: p => (p.active ? 'on' : 'off') },
              { key: 'gap', label: 'Missing', options: api.sample ? [['images', 'Photos'], ['compliance', 'Compliance']] : [['images', 'Photos']], get: p => [...(p.hasImages ? [] : ['images']), ...(p.compliance ? [] : ['compliance'])] },
            ]}
            bulk={(ids, clear) => <><Button size="sm" onClick={() => toggle(ids, true, clear)}>Activate</Button><Button size="sm" variant="danger" onClick={() => toggle(ids, false, clear)}>Deactivate</Button></>}
            columns={[
              { key: 'product', label: 'Product', value: p => `${productName(p, l)} ${p.sku}`, render: p => <><strong>{productName(p, l)}</strong><span className="sub">{p.sku}</span></> },
              { key: 'segment', label: 'Segment', value: p => SEGMENT_NAME[p.segment], render: p => <>{SEGMENT_NAME[p.segment]}<span className="sub">{cap(p.kind)}{p.condition !== 'new' && ` · ${cap(p.condition)}`}</span></>, hide: 'sm' },
              { key: 'spec', label: 'Load / speed', value: p => [p.load, p.speed].join(' ').trim() || '—', hide: 'md' },
              { key: 'mrp', label: 'M.R.P.', num: true, value: p => p.mrp / 100, render: p => inr(p.mrp) },
              { key: 'checks', label: 'Checks', value: p => [p.hasImages ? '' : 'No photos', p.compliance ? '' : 'No compliance'].filter(Boolean).join(', ') || 'Complete', render: p => <span className="row wrap">{!p.hasImages && <Badge tone="warn" icon={<ImageOff size={11} />}>Photos</Badge>}{!p.compliance && <Badge tone="bad">Compliance</Badge>}{p.hasImages && p.compliance && <span className="muted">Complete</span>}</span>, hide: 'md' },
              { key: 'live', label: 'Live', value: p => (p.active ? 'Yes' : p.inactiveReason ?? 'No'), render: p => <><Switch label={`${p.sku} live`} on={p.active} onChange={v => toggle([p.id], v)} />{!p.active && p.inactiveReason && <span className="sub">{p.inactiveReason}</span>}</> },
            ]} />
        </Card>
      )}
      {edit && <Editor p={edit} onClose={() => setEdit(null)} />}
      {importing && <Import onClose={() => setImporting(false)} onDone={() => { setImporting(false); setTab('imports') }} />}
    </>
  )
}

function Editor({ p, onClose }: { p: Product; onClose: () => void }) {
  const db = useDb()
  const [v, setV] = useState(p)
  const set = (patch: Partial<Product>) => setV(x => ({ ...x, ...patch }))
  const text = (k: 'sku' | 'name' | 'pattern' | 'size' | 'load' | 'speed' | 'season', label: string, hint?: string) => <Field label={label} hint={hint}><input value={v[k]} onChange={e => set({ [k]: e.target.value })} /></Field>
  const isNew = !db.products.some(x => x.id === p.id)
  return (
    <Modal title={isNew ? 'Add product' : p.sku} side onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" onClick={async () => (await run(api.saveProduct({ ...v, sku: v.sku.trim() }), 'Product saved')) && onClose()}>Save product</Button></>}>
      <div className="form">
        <Field label="Brand"><select value={v.brandId} onChange={e => set({ brandId: e.target.value })}>{db.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        {api.sample || isNew ? text('sku', 'SKU') : <Field label="SKU" hint="Cannot be changed."><input value={v.sku} disabled /></Field>}
        {text('name', 'Product name')}
        {text('pattern', 'Pattern')}
        <Field label="Kind"><select value={v.kind} onChange={e => set({ kind: e.target.value as Product['kind'] })}><option value="tyre">Tyre</option><option value="tube">Tube</option></select></Field>
        <Field label="Segment"><select value={v.segment} onChange={e => set({ segment: e.target.value as Product['segment'] })}>{SEGMENTS.map(s => <option key={s} value={s}>{SEGMENT_NAME[s]}</option>)}</select></Field>
        {text('size', 'Size', 'As on the sidewall, for example 185/65 R15')}
        <Field label="Construction"><select value={v.construction} onChange={e => set({ construction: e.target.value as Product['construction'] })}><option>Radial</option><option>Bias</option></select></Field>
        {text('load', 'Load index')}
        {text('speed', 'Speed rating')}
        {text('season', 'Season or use')}
        <Field label="Condition" hint="Retread and refurbished need release approval."><select value={v.condition} onChange={e => set({ condition: e.target.value as Product['condition'], active: e.target.value === 'new' && v.active })}><option value="new">New</option><option value="retread">Retread</option><option value="refurbished">Refurbished</option></select></Field>
        <Field label="M.R.P. (₹)"><input type="number" min={0} value={v.mrp ? v.mrp / 100 : ''} onChange={e => set({ mrp: Math.round(+e.target.value * 100) })} /></Field>
        <Field label="Warranty (months)"><input type="number" min={0} value={v.warrantyMonths} onChange={e => set({ warrantyMonths: +e.target.value })} /></Field>
        {api.sample && <><Field label="Fits (verified vehicles)" hint="Comma separated. Staff still verify before mounting." wide><input value={v.fitment.join(', ')} onChange={e => set({ fitment: e.target.value.split(',').map(s => s.replace(/^\s+/, '')) })} /></Field>
        <label className="row"><input type="checkbox" checked={v.tubeless} onChange={e => set({ tubeless: e.target.checked })} />Tubeless</label>
        <label className="row"><input type="checkbox" checked={v.compliance} onChange={e => set({ compliance: e.target.checked })} />Compliance evidence on file</label>
        <label className="row wide"><input type="checkbox" checked={v.hasImages} onChange={e => set({ hasImages: e.target.checked })} />Product photos uploaded</label></>}
        {!api.sample && <label className="row"><input type="checkbox" checked={v.tubeless} onChange={e => set({ tubeless: e.target.checked })} />Tubeless</label>}
      </div>
      <Note>Never suggest a tyre from rim size alone: load, speed and construction must match too.</Note>
    </Modal>
  )
}

function Import({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const db = useDb()
  const [file, setFile] = useState(''), [result, setResult] = useState<{ rows: ImportRow[]; missing: string[] } | null>(null)
  const good = result?.rows.filter(r => r.product).map(r => r.product!) ?? []
  const bad = result?.rows.filter(r => !r.product) ?? []
  const template = () => exportCsv('tyreit-catalogue-template', CSV_COLUMNS, [['NEW-18565R15', 'MRF', 'ZLX Comfort', 'Comfort', 'tyre', 'passenger_car', '185/65 R15 NEW', '88', 'H', 5600, 60, 'new']])
  return (
    <Modal title="Import products from CSV" wide onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button variant="primary" disabled={!good.length} onClick={async () => (await run(api.stageImport(file, good, bad.length), 'Staged for approval')) && onDone()}>Stage {good.length || ''} for approval</Button></>}>
      <div className="row wrap"><Button size="sm" icon={<Download size={14} />} onClick={template}>Download template</Button><span className="muted small">Columns: {CSV_COLUMNS.join(', ')}</span></div>
      <Field label="CSV file"><input type="file" accept=".csv,text/csv" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 2_000_000) return void run(Promise.reject(new Error('Keep the file under 2 MB.'))); setFile(f.name); setResult(validateImport(await f.text(), db)) }} /></Field>
      {result?.missing.length ? <Note tone="bad">Missing columns: {result.missing.join(', ')}</Note> : null}
      {result && !result.missing.length && (
        <>
          <div className="row wrap"><Badge tone="good">{good.length} ready</Badge><Badge tone={bad.length ? 'bad' : 'neutral'}>{bad.length} rejected</Badge><Badge tone={bad.some(r => r.duplicate) ? 'warn' : 'neutral'}>{bad.filter(r => r.duplicate).length} duplicates</Badge></div>
          <div className="table-scroll"><table><thead><tr><th>Line</th><th>SKU</th><th>Name</th><th>Result</th></tr></thead><tbody>
            {[...bad, ...result.rows.filter(r => r.product)].slice(0, 30).map(r => <tr key={r.line}><td>{r.line}</td><td>{r.raw.sku}</td><td>{r.raw.name} {r.raw.size}</td><td>{r.product ? <Badge tone="good">Ready</Badge> : <span style={{ color: 'var(--red-deep)' }}>{r.errors.join('. ')}</span>}</td></tr>)}
          </tbody></table></div>
        </>
      )}
    </Modal>
  )
}

function Imports() {
  const db = useDb(), me = useMe()!
  const publish = api.sample || me.role === 'owner'
  if (!db.imports.length) return <Card><Empty title="No imports yet" hint="Import CSV stages rows for approval. Nothing goes live until you activate it." /></Card>
  return (
    <Card flush><div className="table-scroll"><table>
      <thead><tr><th>File</th><th>Staged by</th><th className="num">Rows</th><th className="num">Rejected</th><th>State</th><th /></tr></thead>
      <tbody>{db.imports.map(b => (
        <tr key={b.id}><td><strong>{b.file}</strong><span className="sub">{dateTime(b.at)}</span></td><td>{b.by || '—'}</td><td className="num">{b.rows ?? b.products.length}</td><td className="num">{b.errors}</td>
          <td><Badge tone={b.status === 'approved' ? 'good' : b.status === 'staged' ? 'warn' : 'neutral'}>{cap(b.status)}</Badge></td>
          <td className="num"><span className="row" style={{ justifyContent: 'flex-end' }}>
            {publish && b.status === 'staged' && <><Button size="sm" variant="primary" onClick={() => run(api.approveImport(b.id), 'Added to the catalogue')}>Approve</Button><Button size="sm" onClick={() => run(api.rejectImport(b.id), 'Import rejected')}>Reject</Button></>}
            {publish && b.status === 'approved' && <Button size="sm" variant="danger" onClick={async () => { const r = await ask({ title: 'Roll back this import', confirm: 'Roll back', danger: true, reason: 'Reason' }); if (r) run(api.rollbackImport(b.id, r), 'Rolled back') }}>Roll back</Button>}
          </span></td></tr>
      ))}</tbody>
    </table></div></Card>
  )
}

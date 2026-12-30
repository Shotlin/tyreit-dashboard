import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Upload } from 'lucide-react'
import { api } from '../data'
import { deliveryFee, nearestPartner, parseCsv, pickupAllowed } from '../data/rules'
import type { Driver, Locality, Task } from '../data/types'
import { cap, date, dateTime, dayInput, dayStart, exportCsv, inr, when } from '../lib/format'
import { Badge, Button, Card, Field, Modal, Note, PageHeader, Stat, Switch, Tabs, run, toast, type Tone } from '../ui/kit'
import { DataTable } from '../ui/table'
import { useLookups } from './common'

export const TASK_TONE: Record<Task['status'], Tone> = { open: 'warn', assigned: 'info', collected: 'info', in_transit: 'info', received: 'info', completed: 'good', failed: 'bad' }

export default function Logistics() {
  const l = useLookups(), { db } = l
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') ?? 'tasks') as 'tasks' | 'drivers' | 'areas'
  const [evidence, setEvidence] = useState<Task | null>(null)
  const rows = useMemo(() => [...db.tasks].sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || a.scheduledAt - b.scheduledAt), [db])
  const assign = async (ids: string[], driverId: string, clear: () => void) => { if (await run(api.assignTasks(ids, driverId), 'Driver assigned')) clear() }
  return (
    <>
      <PageHeader title="Logistics" sub={`Pickup and drop is ${inr(db.settings.pickup.fee)}, within ${db.settings.pickup.radiusKm} km of a service partner.`} />
      <div className="stats">
        <Stat label="Without a driver" value={db.tasks.filter(t => t.status === 'open').length} tone={db.tasks.some(t => t.status === 'open') ? 'warn' : undefined} />
        <Stat label="Under way" value={db.tasks.filter(t => ['assigned', 'collected', 'in_transit', 'received'].includes(t.status)).length} />
        <Stat label="Failed" value={db.tasks.filter(t => t.status === 'failed').length} tone={db.tasks.some(t => t.status === 'failed') ? 'bad' : undefined} />
        <Stat label="Drivers ready" value={`${db.drivers.filter(d => d.available && d.licenceUntil > Date.now() && d.insuredUntil > Date.now()).length} of ${db.drivers.length}`} />
      </div>
      <Tabs tabs={[['tasks', 'Tasks'], ['drivers', 'Drivers'], ['areas', 'Areas and map']]} value={tab} onChange={v => setParams({ tab: v })} />
      {tab === 'tasks' && (
        <Card flush>
          <DataTable id="tasks" rows={rows} rowKey={t => t.id} onRow={setEvidence} exportName="tyreit-tasks" empty="No tasks"
            filters={[
              { key: 'status', label: 'Status', options: Object.keys(TASK_TONE).map(s => [s, cap(s)]), get: t => t.status },
              { key: 'type', label: 'Kind', options: ['tyre_transfer', 'tyre_delivery', 'vehicle_pickup', 'vehicle_return'].map(s => [s, cap(s)]), get: t => t.type },
              { key: 'driver', label: 'Driver', options: db.drivers.map(d => [d.id, d.name]), get: t => t.driverId ?? '' },
            ]}
            bulk={(ids, clear) => (
              <select aria-label="Assign driver" value="" style={{ width: 'auto' }} onChange={e => e.target.value && assign(ids, e.target.value, clear)}>
                <option value="">Assign driver…</option>
                {db.drivers.map(d => <option key={d.id} value={d.id}>{[d.name, d.vehicle].filter(Boolean).join(' · ')}</option>)}
              </select>
            )}
            columns={[
              { key: 'order', label: 'Order', value: t => t.orderNo, render: t => <Link className="link" onClick={e => e.stopPropagation()} to={`/orders/${t.orderId}`}>{t.orderNo}</Link> },
              { key: 'type', label: 'Task', value: t => cap(t.type) },
              { key: 'where', label: 'Where', value: t => (api.sample ? `${l.localities.get(t.localityId)?.name} ${t.km} km` : `${t.from} to ${t.to}`), render: t => (api.sample ? <>{l.localities.get(t.localityId)?.name}<span className="sub">{t.km} km from partner</span></> : <>{t.from}<span className="sub">to {t.to}</span></>), hide: 'sm' },
              { key: 'at', label: 'Due', value: t => t.scheduledAt, render: t => when(t.scheduledAt), hide: 'sm' },
              { key: 'driver', label: 'Driver', value: t => l.drivers.get(t.driverId ?? '')?.name ?? 'Unassigned', render: t => (['open', 'assigned', 'failed'].includes(t.status) ? (
                <select aria-label="Driver" value={t.driverId ?? ''} style={{ width: 'auto' }} onClick={e => e.stopPropagation()} onChange={e => e.target.value && run(api.assignTasks([t.id], e.target.value), 'Driver assigned')}>
                  <option value="">Choose…</option>
                  {db.drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              ) : l.drivers.get(t.driverId ?? '')?.name) },
              { key: 'status', label: 'Status', value: t => cap(t.status), render: t => <><Badge tone={TASK_TONE[t.status]}>{cap(t.status)}</Badge>{t.failReason && <span className="sub">{t.failReason}</span>}</> },
            ]} />
        </Card>
      )}
      {tab === 'drivers' && <Drivers />}
      {tab === 'areas' && <Areas />}
      {evidence && <Evidence id={evidence.id} onClose={() => setEvidence(null)} />}
    </>
  )
}

function Evidence({ id, onClose }: { id: string; onClose: () => void }) {
  const { db } = useLookups(), t = db.tasks.find(x => x.id === id)!
  return (
    <Modal title={`${t.orderNo}: ${cap(t.type)}`} onClose={onClose}>
      <p><Badge tone={TASK_TONE[t.status]}>{cap(t.status)}</Badge> {t.contact.name} · {t.contact.phone}<span className="sub">{t.from} → {t.to}</span></p>
      {t.notes && <Note>{t.notes}</Note>}
      {t.custody ? (
        <div className="stack">
          <strong>Vehicle handover record</strong>
          <p>{t.custody.photos} photos · odometer {t.custody.odometer.toLocaleString('en-IN')} km · fuel {t.custody.fuel}{t.custody.keys !== undefined && ` · ${t.custody.keys} key${t.custody.keys === 1 ? '' : 's'}`}<span className="sub">Damage noted: {t.custody.damage || 'none'}</span></p>
          <Badge tone={t.custody.acknowledged ? 'good' : 'bad'}>{t.custody.acknowledged ? 'Customer acknowledged' : 'Not acknowledged'}</Badge>
        </div>
      ) : <Note>{t.type.startsWith('vehicle') ? 'The driver records photos, odometer, fuel, keys and damage, and the customer acknowledges, before the vehicle moves.' : api.sample || t.type === 'tyre_delivery' ? 'This task is closed with the customer’s one-time code.' : 'The driver closes this when the tyres reach the service partner.'}</Note>}
      <p className="muted small">The one-time code is sent to the customer and is not shown to drivers.</p>
    </Modal>
  )
}

function Drivers() {
  const { db } = useLookups()
  const [edit, setEdit] = useState<Driver | null>(null)
  const soon = Date.now() + 30 * 86400000
  const papers = (d: Driver) => d.licenceUntil > Date.now() && d.insuredUntil > Date.now()
  const badge = (t: number) => (!t ? <Badge tone="warn">Not recorded</Badge> : t < Date.now() ? <Badge tone="bad">Expired {date(t)}</Badge> : t < soon ? <Badge tone="warn">Ends {date(t)}</Badge> : <span>{new Date(t).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>)
  return (
    <Card flush><div className="table-scroll"><table>
      <thead><tr><th>Driver</th><th>Vehicle</th><th>Licence until</th><th>Insurance until</th><th className="num">Open tasks</th><th>Can take work</th><th /></tr></thead>
      <tbody>{db.drivers.map(d => (
        <tr key={d.id}><td><strong>{d.name}</strong><span className="sub">{[d.phone, d.licenceNo].filter(Boolean).join(' · ')}</span></td><td>{d.vehicle || '—'}{d.vehicleNo && <span className="sub">{d.vehicleNo}</span>}</td><td>{badge(d.licenceUntil)}</td><td>{badge(d.insuredUntil)}</td>
          <td className="num">{db.tasks.filter(t => t.driverId === d.id && t.status !== 'completed').length}</td>
          <td>{d.available && papers(d) ? <Badge tone="good">Yes</Badge> : d.available && !api.sample ? <Badge tone="warn">Tyres only</Badge> : <Badge tone="bad">No</Badge>}</td>
          <td className="num"><Button size="sm" onClick={() => setEdit(d)}>Papers</Button></td></tr>
      ))}</tbody>
    </table></div>
    {edit && <Papers d={edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function Papers({ d, onClose }: { d: Driver; onClose: () => void }) {
  const [v, setV] = useState(d)
  const set = (patch: Partial<Driver>) => setV(x => ({ ...x, ...patch }))
  const day = (label: string, value: number, onChange: (n: number) => void) => <Field label={label}><input type="date" value={value ? dayInput(value) : ''} onChange={e => onChange(e.target.value ? dayStart(e.target.value) : 0)} /></Field>
  return (
    <Modal title={`${d.name}: papers and vehicle`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" onClick={async () => (await run(api.saveDriver(v), 'Saved')) && onClose()}>Save</Button></>}>
      <div className="form">
        <Field label="Licence number"><input value={v.licenceNo} onChange={e => set({ licenceNo: e.target.value })} /></Field>
        {day('Licence until', v.licenceUntil, licenceUntil => set({ licenceUntil }))}
        <Field label="Insurance reference"><input value={v.insuranceRef ?? ''} onChange={e => set({ insuranceRef: e.target.value })} /></Field>
        {day('Insurance until', v.insuredUntil, insuredUntil => set({ insuredUntil }))}
        <Field label="Vehicle"><input value={v.vehicle} onChange={e => set({ vehicle: e.target.value })} placeholder="Pickup van" /></Field>
        <Field label="Vehicle number"><input value={v.vehicleNo ?? ''} onChange={e => set({ vehicleNo: e.target.value })} /></Field>
        <label className="row wide"><input type="checkbox" checked={v.available} onChange={e => set({ available: e.target.checked })} />Taking work</label>
      </div>
      <Note>Picking up or returning a customer’s vehicle needs a licence and insurance that are still valid.</Note>
    </Modal>
  )
}

function ServiceMap() {
  const { db } = useLookups()
  const partners = db.partners.filter(p => p.status === 'active')
  const pts = [...db.localities, ...partners]
  if (!pts.length) return <Note>Add localities to see the service area.</Note>
  const lat = pts.map(p => p.lat), lng = pts.map(p => p.lng)
  const pad = 0.035
  const box = { s: Math.min(...lat) - pad, n: Math.max(...lat) + pad, w: Math.min(...lng) - pad, e: Math.max(...lng) + pad }
  const W = 640, kx = Math.cos((25.4 * Math.PI) / 180), H = (W * (box.n - box.s)) / ((box.e - box.w) * kx)
  const x = (v: number) => ((v - box.w) / (box.e - box.w)) * W, y = (v: number) => ((box.n - v) / (box.n - box.s)) * H
  const km = H / ((box.n - box.s) * 111)
  return (
    <>
      <svg className="map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Service partners with their ${db.settings.pickup.radiusKm} km pickup circles and the localities served`}>
        {partners.map(p => <circle key={p.id} cx={x(p.lng)} cy={y(p.lat)} r={db.settings.pickup.radiusKm * km} fill="#e0301e" fillOpacity=".045" stroke="#e0301e" strokeOpacity=".35" strokeDasharray="4 4" />)}
        {db.localities.map(a => {
          const ok = pickupAllowed(a, db.partners, db.settings).ok
          return <g key={a.id}><circle cx={x(a.lng)} cy={y(a.lat)} r="4" fill={!a.served ? '#fff' : ok ? '#13794a' : '#8a5300'} stroke={!a.served ? '#7a5c59' : '#fff'} strokeWidth="1.5"><title>{a.name} {a.pin}: {!a.served ? 'switched off' : ok ? 'pickup available' : 'no pickup'}</title></circle>{(a.lng > 78.63 || a.lng < 78.51 || a.lat < 25.41) && <text x={x(a.lng) + 7} y={y(a.lat) + 3}>{a.name}</text>}</g>
        })}
        {partners.map(p => <rect key={p.id} x={x(p.lng) - 5} y={y(p.lat) - 5} width="10" height="10" rx="3" fill="#4b0d16" stroke="#fff" strokeWidth="1.5"><title>{p.name}</title></rect>)}
      </svg>
      <div className="legend"><span><i style={{ background: '#4b0d16', borderRadius: 3 }} />Service partner</span><span><i style={{ background: '#13794a' }} />Pickup available</span><span><i style={{ background: '#8a5300' }} />Outside pickup radius</span><span><i style={{ border: '1.5px solid #7a5c59' }} />Switched off</span><span>{api.sample ? 'Sample positions' : 'Saved coordinates'}, not a street map.</span></div>
    </>
  )
}

function Areas() {
  const l = useLookups(), { db } = l
  const [edit, setEdit] = useState<Locality | null>(null), [q, setQ] = useState('12')
  const rows = useMemo(() => db.localities.map(a => ({ a, n: nearestPartner(a, db.partners), pick: pickupAllowed(a, db.partners, db.settings) })), [db])
  const importFile = async (f: File | undefined) => {
    if (!f) return
    const [head, ...body] = parseCsv(await f.text())
    const at = (k: string) => head?.map(h => h.trim().toLowerCase()).indexOf(k) ?? -1
    if (['name', 'pin', 'lat', 'lng'].some(k => at(k) < 0)) return toast('The file needs columns: name, pin, lat, lng.', true)
    const list = body.map((r, i): Locality => ({ id: `l-imp-${Date.now()}-${i}`, name: r[at('name')]?.trim() ?? '', pin: r[at('pin')]?.trim() ?? '', lat: +r[at('lat')], lng: +r[at('lng')], served: true }))
    const good = list.filter(x => x.name && /^\d{6}$/.test(x.pin) && x.lat > 6 && x.lat < 38 && x.lng > 68 && x.lng < 98)
    if (good.length < list.length) toast(`${list.length - good.length} rows were skipped as incomplete or outside India.`, true)
    run(api.importLocalities(good), 'Localities imported')
  }
  return (
    <div className="two">
      <Card title="Service area" sub={`${db.settings.pickup.radiusKm} km circle around each active partner`}>
        <ServiceMap />
        <div style={{ marginTop: 14 }}>
          <Field label="Delivery price check: distance in km" hint={`Minimum ${inr(db.settings.delivery.minPerTyre)} a tyre, then by distance slab.`}><input type="number" min={0} value={q} onChange={e => setQ(e.target.value)} /></Field>
          <p style={{ marginTop: 6 }}>{[1, 2, 4].map(n => { const fee = deliveryFee(n, +q, db.settings); return <span key={n} className="chip" style={{ marginRight: 6 }}>{n} tyre{n > 1 ? 's' : ''}: {fee == null ? 'not served' : inr(fee)}</span> })}</p>
        </div>
      </Card>
      <Card flush title="Localities" sub={`${db.localities.filter(a => a.served).length} of ${db.localities.length} served`}
        actions={<>
          <label className="btn sm"><Upload size={14} />Import CSV<input type="file" accept=".csv" hidden onChange={e => { importFile(e.target.files?.[0]); e.target.value = '' }} /></label>
          <Button size="sm" variant="ghost" onClick={() => exportCsv('tyreit-localities', ['name', 'pin', 'lat', 'lng'], db.localities.map(a => [a.name, a.pin, a.lat, a.lng]))}>Export</Button>
          <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setEdit({ id: 'l-' + Date.now(), name: '', pin: '284', lat: 25.4484, lng: 78.5685, served: true })}>Add</Button>
        </>}>
        <DataTable id="localities" rows={rows} rowKey={r => r.a.id} onRow={r => setEdit(r.a)} pageSize={12} noExport
          filters={[{ key: 'pickup', label: 'Pickup', options: [['yes', 'Available'], ['no', 'Not available']], get: r => (r.pick.ok ? 'yes' : 'no') }]}
          bulk={(ids, clear) => <><Button size="sm" onClick={async () => (await run(api.setLocalitiesServed(ids, true), 'Switched on')) && clear()}>Serve</Button><Button size="sm" variant="danger" onClick={async () => (await run(api.setLocalitiesServed(ids, false), 'Switched off')) && clear()}>Stop serving</Button></>}
          columns={[
            { key: 'name', label: 'Locality', value: r => `${r.a.name} ${r.a.pin}`, render: r => <><strong>{r.a.name}</strong><span className="sub">{r.a.pin}</span></> },
            { key: 'km', label: 'Nearest partner', num: true, value: r => r.n?.km ?? 999, render: r => (r.n ? `${r.n.km.toFixed(1)} km` : '—') },
            { key: 'pickup', label: 'Pickup', value: r => (r.pick.ok ? 'Yes' : 'No'), render: r => <Badge tone={r.pick.ok ? 'good' : 'neutral'}>{r.pick.ok ? 'Yes' : 'No'}</Badge> },
            { key: 'served', label: 'Served', value: r => (r.a.served ? 'Yes' : 'No'), render: r => <Switch label={`Serve ${r.a.name}`} on={r.a.served} onChange={v => run(api.setLocalitiesServed([r.a.id], v), 'Saved')} /> },
          ]} />
      </Card>
      {edit && (
        <Modal title="Locality" onClose={() => setEdit(null)} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Keep as is</Button><Button variant="primary" onClick={async () => (await run(api.saveLocality(edit), 'Locality saved')) && setEdit(null)}>Save locality</Button></>}>
          <div className="form">
            <Field label="Name"><input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="PIN code"><input value={edit.pin} maxLength={6} onChange={e => setEdit({ ...edit, pin: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Latitude"><input type="number" step="0.0001" value={edit.lat} onChange={e => setEdit({ ...edit, lat: +e.target.value })} /></Field>
            <Field label="Longitude"><input type="number" step="0.0001" value={edit.lng} onChange={e => setEdit({ ...edit, lng: +e.target.value })} /></Field>
            <label className="row wide"><input type="checkbox" checked={edit.served} onChange={e => setEdit({ ...edit, served: e.target.checked })} />We serve this area</label>
          </div>
          {api.sample && <p className="muted small">Last checked {dateTime(db.seededAt)} against sample partner positions.</p>}
        </Modal>
      )}
    </div>
  )
}

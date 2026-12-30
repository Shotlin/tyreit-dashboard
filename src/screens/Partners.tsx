import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Lock, Phone, Plus } from 'lucide-react'
import { api, useMe } from '../data'
import type { NewPartner } from '../data/api'
import { can } from '../data/roles'
import { distanceKm, isOpen } from '../data/rules'
import type { Brand, KycKey, Partner } from '../data/types'
import { cap, date, inr } from '../lib/format'
import { Badge, Button, Card, Empty, Facts, Field, Modal, Note, PageHeader, Stat, Switch, Tabs, ask, run, type Tone } from '../ui/kit'
import { DataTable } from '../ui/table'
import { useLookups } from './common'

export const KYC: [KycKey, string, string][] = [
  ['entity', 'Legal business record', 'Registered name, address and owner'],
  ['gst', 'GSTIN', 'If applicable'],
  ['dealership', 'Authorised dealership evidence', 'Right to sell the brand'],
  ['paymentKyc', 'Payment KYC', 'With the payment provider, for split settlement'],
  ['pickupLocation', 'Pickup location', 'Address and map point checked'],
]
const STATUS: Record<Partner['status'], [string, Tone]> = { active: ['Active', 'good'], pending_review: ['Under review', 'warn'], suspended: ['Suspended', 'neutral'], rejected: ['Rejected', 'bad'] }
/** A score as text, or a dash when it is not measured (sample data uses 0, the server -1). */
const score = (n: number, unit: string) => ((api.sample ? n > 0 : n >= 0) ? `${n}${unit}` : '—')
export const PartnerBadge = ({ p }: { p: Partner }) => <Badge tone={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge>

export default function Partners() {
  const l = useLookups(), { db } = l, me = useMe()!, go = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') ?? 'all') as 'all' | 'brands' | 'backup'
  const [adding, setAdding] = useState(params.get('new') === '1')
  const rows = useMemo(() => db.partners.filter(p => tab !== 'backup' || p.role === 'backup'), [db, tab])
  return (
    <>
      <PageHeader title="Service partners" sub="Customers only ever see “Service partner” and a contact number. Business names are for staff."
        actions={can(me.role, 'partners.manage') && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Onboard a partner</Button>} />
      <div className="stats">
        <Stat label="Active" value={db.partners.filter(p => p.status === 'active').length} />
        <Stat label="Waiting for approval" value={db.partners.filter(p => p.status === 'pending_review').length} tone={db.partners.some(p => p.status === 'pending_review') ? 'warn' : undefined} />
        <Stat label="Backup sources" value={db.partners.filter(p => p.role === 'backup').length} hint="Staff only, never shown publicly" />
        <Stat label="Brands without a partner" value={db.brands.filter(b => !b.primaryPartnerId).length} />
      </div>
      <Tabs tabs={[['all', 'All partners'], ['brands', 'Brand assignment'], ['backup', 'Backup directory']]} value={tab} onChange={v => setParams({ tab: v })} />
      {tab === 'brands' ? <Brands /> : (
        <Card flush>
          <DataTable id="partners" rows={rows} rowKey={p => p.id} onRow={p => go(`/partners/${p.id}`)} exportName="tyreit-partners"
            filters={[
              { key: 'status', label: 'State', options: Object.entries(STATUS).map(([k, v]) => [k, v[0]]), get: p => p.status },
              { key: 'brand', label: 'Brand', options: db.brands.map(b => [b.id, b.name]), get: p => p.brandIds },
            ]}
            columns={[
              { key: 'name', label: 'Business', value: p => `${p.name} ${p.contactName}`, render: p => <><strong>{p.name}</strong><span className="sub">{p.contactName} · {l.localities.get(p.localityId)?.name}</span></> },
              { key: 'phone', label: 'Contact', value: p => p.phone, hide: 'sm' },
              { key: 'brands', label: 'Brands', value: p => p.brandIds.map(b => l.brands.get(b)?.name).join(', '), hide: 'md' },
              { key: 'role', label: 'Role', value: p => cap(p.role), hide: 'sm' },
              { key: 'accept', label: 'Accepts', num: true, value: p => p.score.acceptance, render: p => score(p.score.acceptance, '%') },
              { key: 'confirm', label: 'Confirms in', num: true, value: p => p.score.confirmMins, render: p => score(p.score.confirmMins, ' min'), hide: 'md' },
              { key: 'ontime', label: 'On time', num: true, value: p => p.score.onTime, render: p => score(p.score.onTime, '%'), hide: 'md' },
              { key: 'status', label: 'State', value: p => STATUS[p.status][0], render: p => <PartnerBadge p={p} /> },
            ]} />
        </Card>
      )}
      {adding && <Onboard onClose={() => setAdding(false)} />}
    </>
  )
}

function Brands() {
  const l = useLookups(), { db } = l, me = useMe()!
  const [edit, setEdit] = useState<Brand | null>(null)
  return (
    <div className="stack">
      <Note>One primary partner per brand in each territory. A change shows the open orders it touches; those orders keep their original seller and price.</Note>
      <Card flush>
        <div className="table-scroll"><table>
          <thead><tr><th>Brand</th><th>Primary partner</th><th className="hide-sm">Territory</th><th className="hide-md">Since</th><th>Open orders</th><th>Auto-route</th><th /></tr></thead>
          <tbody>{[...db.brands].sort((a, b) => a.rank - b.rank).map(b => {
            const open = db.orders.filter(o => isOpen(o) && o.lines.some(x => l.products.get(x.productId)?.brandId === b.id)).length
            return (
              <tr key={b.id}>
                <td><strong>{b.name}</strong>{b.locked && <span className="sub row"><Lock size={11} />Locked</span>}{!b.active && <span className="sub">Name to confirm</span>}</td>
                <td>{b.primaryPartnerId ? <Link className="link" to={`/partners/${b.primaryPartnerId}`}>{l.partners.get(b.primaryPartnerId)?.name}</Link> : <Badge tone="warn">None</Badge>}</td>
                <td className="hide-sm">{b.territory}</td>
                <td className="hide-md">{b.primaryPartnerId ? date(b.effectiveFrom) : '—'}</td>
                <td><Link className="link" to={`/orders?brand=${b.id}`}>{open}</Link></td>
                <td><Switch label={`Automatic routing for ${b.name}`} on={b.autoRoute && !!b.primaryPartnerId} disabled={!b.primaryPartnerId || !can(me.role, 'orders.act')} onChange={async v => { const r = await ask({ title: `${v ? 'Resume' : 'Pause'} automatic routing for ${b.name}`, confirm: v ? 'Resume' : 'Pause', reason: 'Reason' }); if (r) run(api.setAutoRoute(b.id, v, r), 'Saved') }} /></td>
                <td className="num">{can(me.role, 'brands.assign') && <Button size="sm" onClick={() => setEdit(b)}>Change</Button>}</td>
              </tr>
            )
          })}</tbody>
        </table></div>
      </Card>
      <Card title="Assignment history">
        <ul className="timeline">{db.brands.flatMap(b => b.history.map(h => ({ ...h, brand: b.name }))).sort((a, b) => b.at - a.at).map((h, i) => <li key={i}>{h.brand} → {l.partners.get(h.partnerId ?? '')?.name ?? 'none'}<small>{[date(h.at), h.by, h.note].filter(Boolean).join(' · ')}</small></li>)}</ul>
      </Card>
      {edit && <Assign brand={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function Assign({ brand, onClose }: { brand: Brand; onClose: () => void }) {
  const l = useLookups(), { db } = l
  const options = db.partners.filter(p => p.status === 'active' && (!api.sample || p.brandIds.includes(brand.id)) && p.id !== brand.primaryPartnerId)
  const [picked, setTo] = useState(''), [reason, setReason] = useState('')
  const to = options.some(x => x.id === picked) ? picked : options[0]?.id ?? ''
  const affected = db.orders.filter(o => isOpen(o) && o.lines.some(x => l.products.get(x.productId)?.brandId === brand.id))
  return (
    <Modal title={`Primary partner for ${brand.name}`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!to || reason.trim().length < 3} onClick={async () => (await run(api.assignBrand(brand.id, to, reason), 'Primary partner changed')) && onClose()}>Change partner</Button></>}>
      {brand.locked && <Note tone="warn">This brand is locked to protect its orders. Changing it affects the {brand.name} business directly.</Note>}
      {options.length ? (
        <>
          <Field label="New primary partner"><select value={to} onChange={e => setTo(e.target.value)}>{options.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Reason"><textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} /></Field>
        </>
      ) : <Empty title={api.sample ? `No other active partner carries ${brand.name}` : 'No other active partner'} hint="Onboard and approve one first." />}
      <div>
        <strong>{affected.length} open order{affected.length === 1 ? '' : 's'} keep their current seller and price.</strong>
        <div className="row wrap" style={{ marginTop: 6 }}>{affected.slice(0, 12).map(o => <Link key={o.id} className="chip" to={`/orders/${o.id}`}>{o.no}</Link>)}</div>
      </div>
    </Modal>
  )
}

const BLANK: NewPartner = { name: '', gstin: '', contactName: '', phone: '+91 ', address: '', localityId: '', lat: 25.4484, lng: 78.5685, brandIds: [], role: 'primary', commissionPct: 8, settlementDays: 2, slaMinutes: 20, accountRef: '', warrantyNote: '', kyc: { entity: false, gst: false, dealership: false, paymentKyc: false, pickupLocation: false } }
const STEPS = ['Business', 'Location', 'Brands', 'Terms', 'Checks', 'Review']

function Onboard({ onClose }: { onClose: () => void }) {
  const l = useLookups(), { db } = l, go = useNavigate()
  const [step, setStep] = useState(0), [p, setP] = useState<NewPartner>(() => { const x = db.localities[0]; return x ? { ...BLANK, localityId: x.id, lat: x.lat, lng: x.lng } : BLANK })
  const set = (patch: Partial<NewPartner>) => setP(x => ({ ...x, ...patch }))
  const problem = [
    !p.name.trim() || !p.contactName.trim() ? 'Business name and contact person are required.' : !/^\+?[\d ]{10,16}$/.test(p.phone.trim()) ? 'Enter the contact number customers will see.' : '',
    !p.address.trim() ? 'Enter the address.' : '',
    api.sample && !p.brandIds.length ? 'Choose at least one brand.' : '',
    !(p.commissionPct >= 0 && p.commissionPct < 100 && p.settlementDays >= 0 && p.slaMinutes > 0) ? 'Check the commercial terms.' : '',
    '', '',
  ][step]
  const nearest = db.partners.filter(x => x.status === 'active').map(x => ({ x, km: distanceKm(x, p) })).sort((a, b) => a.km - b.km)[0]
  const finish = async () => {
    try { const id = await api.createPartner(p); await run(Promise.resolve(), 'Partner added. Approve them once every check is done.'); onClose(); go(`/partners/${id}`) }
    catch (e) { run(Promise.reject(e)) }
  }
  return (
    <Modal title="Onboard a service partner" side wide onClose={onClose}
      footer={<><span className="grow muted small">{problem}</span>{step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button>}{step < 5 ? <Button variant="primary" disabled={!!problem} onClick={() => setStep(step + 1)}>Continue</Button> : <Button variant="primary" onClick={finish}>Submit for approval</Button>}</>}>
      <ol className="row wrap" style={{ listStyle: 'none', padding: 0, margin: 0 }}>{STEPS.map((s, i) => <li key={s}><Badge tone={i === step ? 'brand' : i < step ? 'good' : 'neutral'} icon={i < step ? <Check size={11} /> : undefined}>{i + 1}. {s}</Badge></li>)}</ol>
      {step === 0 && (
        <div className="form">
          <Field label="Legal business name" hint="Staff only. Never shown to customers." wide><input autoFocus value={p.name} onChange={e => set({ name: e.target.value })} /></Field>
          <Field label="GSTIN"><input value={p.gstin} onChange={e => set({ gstin: e.target.value.toUpperCase() })} /></Field>
          <Field label="Contact person"><input value={p.contactName} onChange={e => set({ contactName: e.target.value })} /></Field>
          <Field label="Contact number" hint="Shown to customers as the service partner’s number."><input value={p.phone} onChange={e => set({ phone: e.target.value })} /></Field>
          {api.sample && <Field label="Use as"><select value={p.role} onChange={e => set({ role: e.target.value as Partner['role'] })}><option value="primary">Primary supplier</option><option value="backup">Backup source</option></select></Field>}
        </div>
      )}
      {step === 1 && (
        <div className="form">
          <Field label="Address" wide><input autoFocus value={p.address} onChange={e => set({ address: e.target.value })} /></Field>
          <Field label="Locality"><select value={p.localityId} onChange={e => { const x = l.localities.get(e.target.value)!; set({ localityId: x.id, lat: x.lat, lng: x.lng }) }}>{db.localities.map(x => <option key={x.id} value={x.id}>{x.name} {x.pin}</option>)}</select></Field>
          <Field label="Latitude"><input type="number" step="0.0001" value={p.lat} onChange={e => set({ lat: +e.target.value })} /></Field>
          <Field label="Longitude"><input type="number" step="0.0001" value={p.lng} onChange={e => set({ lng: +e.target.value })} /></Field>
          <div className="wide"><Note>Vehicle pickup is offered within {db.settings.pickup.radiusKm} km of this point. {nearest && `Nearest current partner: ${nearest.x.name}, ${nearest.km.toFixed(1)} km.`}</Note></div>
        </div>
      )}
      {step === 2 && !api.sample && <Note>Brands are given to a partner after approval, on the Brand assignment tab. A partner who holds no brand is a backup source.</Note>}
      {step === 2 && api.sample && <div>{db.brands.map(b => <label key={b.id} className="check-row"><input type="checkbox" checked={p.brandIds.includes(b.id)} onChange={e => set({ brandIds: e.target.checked ? [...p.brandIds, b.id] : p.brandIds.filter(x => x !== b.id) })} />{b.name}<span className="muted small">{b.primaryPartnerId ? `Primary now: ${l.partners.get(b.primaryPartnerId)?.name}` : 'No primary partner'}</span></label>)}</div>}
      {step === 3 && (
        <div className="form">
          <Field label="Commission agreed (%)"><input autoFocus type="number" min={0} value={p.commissionPct} onChange={e => set({ commissionPct: +e.target.value })} /></Field>
          <Field label="Settlement after (days)"><input type="number" min={0} value={p.settlementDays} onChange={e => set({ settlementDays: +e.target.value })} /></Field>
          <Field label="Must confirm within (minutes)"><input type="number" min={1} value={p.slaMinutes} onChange={e => set({ slaMinutes: +e.target.value })} /></Field>
          <Field label="Settlement account reference" hint="The provider’s linked-account id. Never a bank account number."><input value={p.accountRef} onChange={e => set({ accountRef: e.target.value })} /></Field>
          {api.sample && <Field label="Warranty information" wide><textarea rows={3} value={p.warrantyNote} onChange={e => set({ warrantyNote: e.target.value })} /></Field>}
        </div>
      )}
      {step === 4 && <div>{KYC.map(([k, label, hint]) => <label key={k} className="check-row"><input type="checkbox" checked={p.kyc[k]} onChange={e => set({ kyc: { ...p.kyc, [k]: e.target.checked } })} /><span>{label}<span className="sub">{hint}</span></span></label>)}<p className="muted small" style={{ paddingTop: 8 }}>Unticked checks can be completed later. The partner stays inactive until all are done.</p></div>}
      {step === 5 && <Facts items={[['Business', p.name], ['Contact', `${p.contactName}, ${p.phone}`], ['Address', p.address], ...(api.sample ? [['Brands', p.brandIds.map(b => l.brands.get(b)?.name).join(', ')], ['Role', cap(p.role)]] as [string, string][] : []), ['Commission', `${p.commissionPct}%`], ['Settlement', `${p.settlementDays} days`], ['Checks done', `${Object.values(p.kyc).filter(Boolean).length} of ${KYC.length}`], ['Customer sees', `Service partner · ${p.phone}`]]} />}
    </Modal>
  )
}

export function PartnerDetail() {
  const l = useLookups(), { db } = l, me = useMe()!
  const p = l.partners.get(useParams().id ?? '')
  const [terms, setTerms] = useState(false)
  if (!p) return <Card><Empty title="Partner not found" /></Card>
  const approve = can(me.role, 'partners.approve'), manage = can(me.role, 'partners.manage')
  const offers = db.offers.filter(o => o.partnerId === p.id)
  const orders = db.orders.filter(o => o.subOrders.some(s => s.partnerId === p.id))
  const owed = db.settlements.filter(s => s.partnerId === p.id && s.status !== 'paid').reduce((t, s) => t + s.amount, 0)
  const missing = KYC.filter(([k]) => !p.kyc[k]).length
  const status = async (s: Partner['status'], title: string) => { const r = await ask({ title, confirm: title, danger: s !== 'active', reason: 'Reason' }); if (r) run(api.setPartnerStatus(p.id, s, r), 'Saved') }
  return (
    <>
      <Link className="row muted" to="/partners"><ArrowLeft size={15} />Service partners</Link>
      <PageHeader title={p.name} sub={<span className="row wrap"><PartnerBadge p={p} /><Badge>{cap(p.role)}</Badge><span>{p.contactName} · {p.address}</span></span>}
        actions={<>
          <a className="btn" href={`tel:${p.phone.replaceAll(' ', '')}`}><Phone size={15} />Call</a>
          {approve && p.status === 'pending_review' && <>{api.sample && <Button variant="danger" onClick={() => status('rejected', 'Reject')}>Reject</Button>}<Button variant="primary" disabled={missing > 0} title={missing ? `${missing} checks open` : ''} onClick={() => run(api.approvePartner(p.id), `${p.name} is active`)}>Approve partner</Button></>}
          {approve && p.status === 'active' && <Button variant="danger" onClick={() => status('suspended', 'Suspend partner')}>Suspend partner</Button>}
          {approve && p.status === 'suspended' && <Button variant="primary" onClick={() => status('active', 'Reactivate')}>Reactivate</Button>}
        </>} />
      {p.status === 'pending_review' && missing > 0 && <Note tone="warn">{missing} verification check{missing > 1 ? 's are' : ' is'} still open. The partner receives no orders until approved.</Note>}
      <div className="stats">
        <Stat label="Listings" value={offers.length} hint={`${offers.filter(o => o.qty === 0).length} out of stock`} to={`/stock?partner=${p.id}`} />
        <Stat label="Orders" value={orders.length} hint={`${orders.filter(isOpen).length} open`} to={`/orders?partner=${p.id}`} />
        <Stat label="Payable, not yet paid" value={inr(owed)} />
        <Stat label="Accepts orders" value={score(p.score.acceptance, '%')} />
        <Stat label="Confirms in" value={score(p.score.confirmMins, ' min')} hint={`Limit ${p.slaMinutes} min`} />
        {api.sample
          ? <Stat label="On time / accurate stock" value={p.score.onTime > 0 ? `${p.score.onTime}% / ${p.score.stockAccuracy}%` : '—'} hint={p.score.onTime > 0 ? `${p.score.returnRate}% returns` : undefined} />
          : <Stat label="Ready on time" value={score(p.score.onTime, '%')} />}
      </div>
      <div className="two">
        <Card title="Verification">
          {KYC.map(([k, label, hint]) => <div key={k} className="check-row"><span className="grow">{label}<span className="sub">{hint}</span></span><Switch label={label} on={p.kyc[k]} disabled={!manage} onChange={v => run(api.setKyc(p.id, k, v), v ? `${label} verified` : `${label} marked open`)} /></div>)}
        </Card>
        <Card title="Terms and account" actions={approve && <Button size="sm" onClick={() => setTerms(true)}>Edit terms</Button>}>
          <Facts items={[['Commission', api.sample ? `${p.commissionPct}%` : p.terms || '—'], ['Settlement', `${p.settlementDays} days after order`], ['Confirm within', `${p.slaMinutes} min`], ['Account reference', p.accountRef || '—'], ['GSTIN', p.gstin || '—'], ['Brands', p.brandIds.map(b => l.brands.get(b)?.name).join(', ') || '—'], ...(api.sample ? [['Warranty', p.warrantyNote || '—']] as [string, string][] : []), ['Joined', date(p.joinedAt)], ['Customers see', `Service partner · ${p.phone}`]]} />
        </Card>
      </div>
      {terms && <Terms p={p} onClose={() => setTerms(false)} />}
    </>
  )
}

function Terms({ p, onClose }: { p: Partner; onClose: () => void }) {
  const [v, setV] = useState({ commissionPct: p.commissionPct, terms: p.terms ?? '', settlementDays: p.settlementDays, slaMinutes: p.slaMinutes, phone: p.phone, accountRef: p.accountRef })
  const [reason, setReason] = useState('')
  return (
    <Modal title="Edit terms" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={reason.trim().length < 3} onClick={async () => (await run(api.updatePartner(p.id, v, reason), 'Terms saved')) && onClose()}>Save terms</Button></>}>
      <div className="form">
        {api.sample
          ? <Field label="Commission (%)"><input type="number" value={v.commissionPct} onChange={e => setV({ ...v, commissionPct: +e.target.value })} /></Field>
          : <Field label="Commission terms" wide><input value={v.terms} onChange={e => setV({ ...v, terms: e.target.value })} placeholder="8% on tyres" /></Field>}
        <Field label="Settlement days"><input type="number" value={v.settlementDays} onChange={e => setV({ ...v, settlementDays: +e.target.value })} /></Field>
        <Field label="Confirm within (min)"><input type="number" value={v.slaMinutes} onChange={e => setV({ ...v, slaMinutes: +e.target.value })} /></Field>
        <Field label="Public contact number"><input value={v.phone} onChange={e => setV({ ...v, phone: e.target.value })} /></Field>
        <Field label="Account reference" wide><input value={v.accountRef} onChange={e => setV({ ...v, accountRef: e.target.value })} /></Field>
        <Field label="Reason" wide><input value={reason} onChange={e => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

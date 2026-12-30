import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import type { Job, JobStatus, Service } from '../data/types'
import { cap, date, dayInput, inr, isToday, time } from '../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, PageHeader, Stat, Switch, Tabs, run, type Tone } from '../ui/kit'
import { DAY, productName, useLookups } from './common'

export const JOB_TONE: Record<JobStatus, Tone> = { scheduled: 'neutral', checked_in: 'info', in_progress: 'info', awaiting_approval: 'warn', completed: 'good', refused: 'bad', no_show: 'bad', cancelled: 'neutral' }
const DONE: JobStatus[] = ['completed', 'refused', 'no_show', 'cancelled']
export const isDone = (j: Job) => DONE.includes(j.status)
export const BAYS = [1, 2, 3, 4]
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18]

export default function Workshop() {
  const l = useLookups(), { db } = l
  const [tab, setTab] = useState<'bays' | 'cards' | 'services'>('bays')
  const [day, setDay] = useState(() => new Date().setHours(0, 0, 0, 0))
  const [open, setOpen] = useState<string | null>(null), [booking, setBooking] = useState(false)
  const jobs = db.jobs.filter(j => j.start >= day && j.start < day + DAY).sort((a, b) => a.start - b.start)
  const today = db.jobs.filter(j => isToday(j.start))
  const attach = db.jobs.filter(j => j.status === 'completed')
  // Bay 0 is a booking with no bay yet; it gets its own column.
  const lanes = jobs.some(j => !BAYS.includes(j.bay)) ? [...BAYS, 0] : BAYS
  const tech = (j: Job) => j.technicianName ?? l.staff.get(j.techId)?.name ?? 'Not assigned'
  return (
    <>
      <PageHeader title="Workshop" sub="Bays, job cards and services. Extra work starts only after the customer approves it."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setBooking(true)}>Book appointment</Button>} />
      <div className="stats">
        <Stat label="Booked today" value={today.length} />
        <Stat label="In the bay now" value={today.filter(j => ['checked_in', 'in_progress', 'awaiting_approval'].includes(j.status)).length} />
        <Stat label="Waiting for approval" value={db.jobs.filter(j => j.status === 'awaiting_approval').length} tone={db.jobs.some(j => j.status === 'awaiting_approval') ? 'warn' : undefined} />
        <Stat label="Jobs with paid extras" value={`${attach.length ? Math.round((attach.filter(j => j.services.some(s => !s.free && s.approved)).length / attach.length) * 100) : 0}%`} hint="Of signed-off jobs" />
        <Stat label="Free fitting given" value={db.jobs.reduce((t, j) => t + j.services.filter(s => s.free).reduce((a, s) => a + s.qty, 0), 0)} hint="Tyres" />
      </div>
      <Tabs tabs={[['bays', 'Bay schedule'], ['cards', 'Job cards'], ['services', 'Services and prices']]} value={tab} onChange={setTab} />
      {tab !== 'services' && (
        <div className="row wrap">
          <Button size="sm" icon={<ChevronLeft size={14} />} onClick={() => setDay(day - DAY)}>Previous day</Button>
          <strong>{isToday(day) ? 'Today' : date(day)}</strong>
          <Button size="sm" onClick={() => setDay(day + DAY)}>Next day<ChevronRight size={14} /></Button>
          {!isToday(day) && <Button size="sm" variant="ghost" onClick={() => setDay(new Date().setHours(0, 0, 0, 0))}>Back to today</Button>}
        </div>
      )}
      {tab === 'bays' && (
        <Card>
          <div className="bays"><div className="bay-grid" style={lanes.length > 4 ? { gridTemplateColumns: `56px repeat(${lanes.length}, minmax(150px, 1fr))` } : undefined}>
            <b />{lanes.map(b => <b key={b}>{b ? `Bay ${b}` : 'No bay yet'}</b>)}
            {HOURS.map(h => [<b key={h}>{h > 12 ? h - 12 : h} {h < 12 ? 'AM' : 'PM'}</b>, ...lanes.map(b => (
              <div className="slot" key={`${h}-${b}`}>
                {jobs.filter(j => (BAYS.includes(j.bay) ? j.bay : 0) === b && Math.min(18, Math.max(9, new Date(j.start).getHours())) === h).map(j => (
                  <button type="button" key={j.id} className={j.status} onClick={() => setOpen(j.id)}><strong>{time(j.start)}</strong> {j.vehicle.reg}<span className="sub">{cap(j.status)}</span></button>
                ))}
              </div>
            ))])}
          </div></div>
        </Card>
      )}
      {tab === 'cards' && (
        <Card flush>
          <div className="table-scroll"><table>
            <thead><tr><th>Time</th><th>Vehicle</th><th className="hide-sm">Customer</th><th className="hide-sm">Technician</th><th className="num">Bill</th><th>State</th></tr></thead>
            <tbody>{jobs.map(j => (
              <tr key={j.id} className="click" tabIndex={0} onClick={() => setOpen(j.id)} onKeyDown={e => e.key === 'Enter' && setOpen(j.id)}>
                <td><strong>{time(j.start)}</strong><span className="sub">{j.bay ? `Bay ${j.bay}` : 'No bay yet'}</span></td><td>{j.vehicle.model || j.vehicle.reg}{j.vehicle.model && <span className="sub">{j.vehicle.reg}</span>}</td>
                <td className="hide-sm">{j.customer.name}</td><td className="hide-sm">{tech(j)}</td>
                <td className="num">{inr(jobBill(j))}</td><td><Badge tone={JOB_TONE[j.status]}>{cap(j.status)}</Badge></td>
              </tr>
            ))}</tbody>
          </table></div>
          {!jobs.length && <Empty title="No jobs on this day" />}
        </Card>
      )}
      {tab === 'services' && <Services />}
      {open && <JobCard id={open} onClose={() => setOpen(null)} />}
      {booking && <Book day={day} onClose={() => setBooking(false)} />}
    </>
  )
}

export const jobBill = (j: Job) => j.services.filter(s => s.approved && !s.free).reduce((t, s) => t + s.price * s.qty, 0)

export function JobCard({ id, onClose }: { id: string; onClose: () => void }) {
  const l = useLookups(), { db } = l, me = useMe()!
  const j = db.jobs.find(x => x.id === id)!
  const o = j.orderId ? l.orders.get(j.orderId) : undefined
  const [check, setCheck] = useState(j.preCheck)
  const closed = isDone(j)
  // On the server only the office books, cancels and adds work; the customer approves it in their app.
  const office = api.sample || me.role === 'owner' || me.role === 'ops'
  const toSign = api.sample ? ['in_progress', 'awaiting_approval'].includes(j.status) : j.status === 'in_progress' || (j.status === 'completed' && !j.signedOff)
  const nameOf = (s: Job['services'][number]) => s.name ?? l.services.get(s.serviceId)?.name ?? 'Service'
  const addable = db.services.filter(s => s.active && !j.services.some(x => x.serviceId === s.id || x.name === s.name))
  const tech = j.technicianName ?? l.staff.get(j.techId)?.name ?? 'Not assigned'
  const move = (status: JobStatus) => run(api.updateJob(j.id, { status, preCheck: check }), `Job ${cap(status).toLowerCase()}`)
  return (
    <Modal title={`Job card: ${j.vehicle.reg}`} side onClose={onClose}
      footer={(!closed || toSign) && <>
        {j.status === 'scheduled' && <>{office && <Button variant="ghost" onClick={() => move('no_show')}>Did not arrive</Button>}<Button variant="primary" onClick={() => move('checked_in')}>Vehicle arrived</Button></>}
        {!closed && j.status !== 'scheduled' && <Button variant="danger" onClick={() => move('refused')} disabled={check.trim().length < 3} title="Write why in the pre-check first">Refuse fitment</Button>}
        {j.status === 'checked_in' && <Button variant="primary" onClick={() => move('in_progress')}>Start work</Button>}
        {toSign && <Button variant="primary" onClick={() => run(api.signOffJob(j.id), 'Signed off')}>Sign off</Button>}
      </>}>
      <p className="row wrap"><Badge tone={JOB_TONE[j.status]}>{cap(j.status)}</Badge><span>{j.bay ? `Bay ${j.bay}` : 'No bay yet'} · {time(j.start)} · {j.minutes} min · {tech}</span></p>
      <p><strong>{j.vehicle.model ? `${j.vehicle.model}${j.vehicle.year ? ` (${j.vehicle.year})` : ''}` : j.vehicle.reg}</strong><span className="sub">{[j.customer.name, j.customer.phone, j.vehicle.odometer ? `odometer ${j.vehicle.odometer.toLocaleString('en-IN')} km` : ''].filter(Boolean).join(' · ')}</span></p>
      {!closed && office && (
        <div className="form">
          <Field label="Bay"><select value={BAYS.includes(j.bay) ? j.bay : 0} onChange={e => +e.target.value && run(api.updateJob(j.id, { bay: +e.target.value }), 'Bay set')}><option value={0}>No bay yet</option>{BAYS.map(b => <option key={b} value={b}>Bay {b}</option>)}</select></Field>
          <Field label="Technician"><select value={j.techId} onChange={e => e.target.value && run(api.updateJob(j.id, { techId: e.target.value }), 'Technician assigned')}><option value="">Not assigned</option>{db.staff.filter(s => s.role === 'workshop' && s.active).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        </div>
      )}
      {o && <Note>For order {can(me.role, 'orders.view') ? <Link className="link" to={`/orders/${o.id}`}>{o.no}</Link> : o.no}: {o.lines.map(x => `${x.qty} × ${productName(l.products.get(x.productId), l)}`).join(', ')}</Note>}
      <label className="check-row"><input type="checkbox" checked={j.fitmentChecked} disabled={closed} onChange={e => run(api.updateJob(j.id, { fitmentChecked: e.target.checked }))} /><span>Fitment verified<span className="sub">Size, load index, speed rating and construction match the vehicle</span></span></label>
      <Field label="Pre-check notes"><textarea rows={3} disabled={closed} value={check} onChange={e => setCheck(e.target.value)} onBlur={() => check !== j.preCheck && run(api.updateJob(j.id, { preCheck: check }))} placeholder="Tread, sidewall, rim, valve, anything damaged" /></Field>
      <div>
        <strong>Work and bill</strong>
        {j.services.map((s, i) => (
          <div key={s.serviceId} className="check-row">
            <span className="grow">{nameOf(s)} × {s.qty}<span className="sub">{s.free ? (api.sample ? 'Free on the first order' : 'Free') : inr(s.price * s.qty)}</span></span>
            {s.approved === null ? (api.sample ? <><Button size="sm" variant="primary" onClick={() => run(api.decideJobService(j.id, i, true), 'Approval recorded')}>Customer approves</Button><Button size="sm" onClick={() => run(api.decideJobService(j.id, i, false), 'Recorded as declined')}>Declines</Button></> : <Badge tone="warn">Customer approves in their app</Badge>) : <Badge tone={s.approved ? 'good' : 'neutral'}>{s.approved ? 'Approved' : 'Declined'}</Badge>}
          </div>
        ))}
        {!closed && office && addable.length > 0 && (
          <select aria-label="Propose extra work" value="" style={{ marginTop: 8 }} onChange={e => { const s = addable.find(x => x.id === e.target.value); if (s) run(api.addJobService(j.id, s.id, s.per === 'tyre' ? j.services[0]?.qty ?? 1 : 1), 'Waiting for the customer’s approval') }}>
            <option value="">Propose extra work…</option>
            {addable.map(s => <option key={s.id} value={s.id}>{s.name} · {inr(s.price)} per {s.per}</option>)}
          </select>
        )}
        <p style={{ marginTop: 8 }}>Customer pays <strong>{inr(jobBill(j))}</strong> <span className="muted small">before tax</span></p>
      </div>
    </Modal>
  )
}

function Book({ day, onClose }: { day: number; onClose: () => void }) {
  const l = useLookups(), { db } = l
  const techs = db.staff.filter(s => s.role === 'workshop' && s.active)
  const open = db.orders.filter(o => !['cancelled', 'expired', 'completed', 'refunded'].includes(o.status) && !db.jobs.some(j => j.orderId === o.id && j.status !== 'cancelled' && j.status !== 'no_show'))
  const centres = db.partners.filter(p => p.status === 'active')
  const [kind, setKind] = useState<'order' | 'walkIn'>(open.length ? 'order' : 'walkIn')
  const [cid, setC] = useState(db.customers[0]?.id ?? ''), [orderNo, setOrderNo] = useState(open[0]?.no ?? '')
  const [walkIn, setWalkIn] = useState({ name: '', phone: '', vehicle: '' })
  const [partnerId, setPartner] = useState(open[0]?.subOrders[0]?.partnerId ?? centres[0]?.id ?? '')
  const [date, setDate] = useState(dayInput(Math.max(day, Date.now()))), [slots, setSlots] = useState<string[]>([]), [slot, setSlot] = useState('')
  const [bay, setBay] = useState(1), [tech, setTech] = useState(api.sample ? techs[0]?.id ?? '' : ''), [qty, setQty] = useState(2)
  useEffect(() => {
    let live = true
    api.slots(date).then(list => { if (live) { setSlots(list); setSlot(x => (list.includes(x) ? x : list[0] ?? '')) } })
    return () => { live = false }
  }, [date])
  const c = l.customers.get(cid)
  const who = api.sample ? !!cid && !!tech : !!partnerId && (kind === 'order' ? !!orderNo : !!(walkIn.name.trim() && walkIn.phone.trim() && walkIn.vehicle.trim()))
  const save = async () => {
    const whom = api.sample ? { customerId: cid } : { partnerId, ...(kind === 'order' ? { orderNo } : { walkIn }) }
    if (await run(api.createJob({ ...whom, date, slot, bay, techId: tech, tyres: qty }), 'Appointment booked')) onClose()
  }
  const pickOrder = (no: string) => {
    setOrderNo(no)
    const p = open.find(o => o.no === no)?.subOrders[0]?.partnerId
    if (p) setPartner(p)
  }
  return (
    <Modal title="Book an appointment" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!who || !slot} onClick={save}>Book</Button></>}>
      <div className="form">
        {api.sample
          ? <Field label="Customer" wide><select value={cid} onChange={e => setC(e.target.value)}>{db.customers.map(x => <option key={x.id} value={x.id}>{x.name} · {x.phone} · {x.vehicles[0]?.reg}</option>)}</select></Field>
          : <>
            <Field label="Who is coming" wide><select value={kind} onChange={e => setKind(e.target.value as 'order' | 'walkIn')}><option value="order">A customer with an order</option><option value="walkIn">A walk-in customer</option></select></Field>
            {kind === 'order'
              ? <Field label="Order" wide><select value={orderNo} onChange={e => pickOrder(e.target.value)}><option value="">Choose an order…</option>{open.map(o => <option key={o.id} value={o.no}>{o.no} · {l.customers.get(o.customerId)?.name}</option>)}</select></Field>
              : <>
                <Field label="Name"><input value={walkIn.name} onChange={e => setWalkIn({ ...walkIn, name: e.target.value })} /></Field>
                <Field label="Phone"><input inputMode="tel" value={walkIn.phone} onChange={e => setWalkIn({ ...walkIn, phone: e.target.value })} /></Field>
                <Field label="Vehicle" hint="Model and number plate" wide><input value={walkIn.vehicle} onChange={e => setWalkIn({ ...walkIn, vehicle: e.target.value })} /></Field>
              </>}
            <Field label="Service centre" wide><select value={partnerId} onChange={e => setPartner(e.target.value)}>{centres.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          </>}
        <Field label="Date"><input type="date" min={dayInput(Date.now())} value={date} onChange={e => e.target.value && setDate(e.target.value)} /></Field>
        <Field label="Time"><select value={slot} onChange={e => setSlot(e.target.value)}>{slots.map(t => <option key={t} value={t}>{t}</option>)}</select></Field>
        <Field label="Bay"><select value={bay} onChange={e => setBay(+e.target.value)}>{BAYS.map(b => <option key={b} value={b}>Bay {b}</option>)}</select></Field>
        <Field label="Technician"><select value={tech} onChange={e => setTech(e.target.value)}>{!api.sample && <option value="">Assign later</option>}{techs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        {api.sample && <Field label="Tyres to fit"><input type="number" min={1} max={12} value={qty} onChange={e => setQty(+e.target.value)} /></Field>}
      </div>
      {api.sample && c && <Note>{c.firstOfferUsed ? 'This customer has used the first-order free fitting. Fitting is charged.' : 'First order: fitting labour is free for all these tyres.'}</Note>}
    </Modal>
  )
}

function Services() {
  const l = useLookups(), { db } = l, me = useMe()!
  const [edit, setEdit] = useState<Service | null>(null)
  const owner = me.role === 'owner'
  return (
    <>
      <Note>Fitting labour is free on every tyre of a customer’s first qualifying order, once. Free fitting does not include balancing, alignment, pickup or delivery.</Note>
      <Card flush actions={undefined}><div className="table-scroll"><table>
        <thead><tr><th>Service</th><th>Charged per</th><th className="num">Normal</th><th className="num">Price</th>{api.sample && <th className="num hide-sm">Minutes</th>}<th>Offered</th></tr></thead>
        <tbody>{db.services.map(s => (
          <tr key={s.id} className={owner ? 'click' : ''} tabIndex={owner ? 0 : undefined} onClick={() => owner && setEdit(s)} onKeyDown={e => e.key === 'Enter' && owner && setEdit(s)}>
            <td><strong>{s.name}</strong></td><td>{cap(s.per)}</td><td className="num strike">{s.was > s.price ? inr(s.was) : ''}</td><td className="num">{inr(s.price)}</td>{api.sample && <td className="num hide-sm">{s.minutes}</td>}
            <td><Switch label={`Offer ${s.name}`} on={s.active} disabled={!owner} onChange={v => run(api.saveService({ ...s, active: v }), 'Saved')} /></td>
          </tr>
        ))}</tbody>
      </table></div></Card>
      {owner && <Button icon={<Plus size={15} />} onClick={() => setEdit({ id: 's-' + Date.now(), name: '', price: 0, was: 0, per: 'tyre', minutes: 10, active: true })}>Add service</Button>}
      {edit && (
        <Modal title={edit.name || 'New service'} onClose={() => setEdit(null)} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Keep as is</Button><Button variant="primary" onClick={async () => (await run(api.saveService(edit), 'Service saved')) && setEdit(null)}>Save service</Button></>}>
          <div className="form">
            <Field label="Name" wide><input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Price (₹)"><input type="number" min={0} value={edit.price / 100} onChange={e => setEdit({ ...edit, price: Math.round(+e.target.value * 100) })} /></Field>
            <Field label="Normal price (₹)"><input type="number" min={0} value={edit.was / 100} onChange={e => setEdit({ ...edit, was: Math.round(+e.target.value * 100) })} /></Field>
            <Field label="Charged per"><select value={edit.per} onChange={e => setEdit({ ...edit, per: e.target.value as Service['per'] })}><option value="tyre">Tyre</option><option value="vehicle">Vehicle</option></select></Field>
            {api.sample && <Field label="Minutes"><input type="number" min={1} value={edit.minutes} onChange={e => setEdit({ ...edit, minutes: +e.target.value })} /></Field>}
          </div>
        </Modal>
      )}
    </>
  )
}

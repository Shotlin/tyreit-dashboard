import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import type { Job, JobStatus, Service } from '../data/types'
import { cap, date, dayInput, inr, isToday, time } from '../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, PageHeader, Stat, Switch, Tabs, run, type Tone } from '../ui/kit'
import { DAY, productName, useLookups } from './common'

export const JOB_TONE: Record<JobStatus, Tone> = { scheduled: 'neutral', checked_in: 'info', in_progress: 'info', awaiting_approval: 'warn', completed: 'good', refused: 'bad', no_show: 'bad' }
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
          <div className="bays"><div className="bay-grid">
            <b />{BAYS.map(b => <b key={b}>Bay {b}</b>)}
            {HOURS.map(h => [<b key={h}>{h > 12 ? h - 12 : h} {h < 12 ? 'AM' : 'PM'}</b>, ...BAYS.map(b => (
              <div className="slot" key={`${h}-${b}`}>
                {jobs.filter(j => j.bay === b && Math.min(18, Math.max(9, new Date(j.start).getHours())) === h).map(j => (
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
                <td><strong>{time(j.start)}</strong><span className="sub">Bay {j.bay}</span></td><td>{j.vehicle.model}<span className="sub">{j.vehicle.reg}</span></td>
                <td className="hide-sm">{l.customers.get(j.customerId)?.name}</td><td className="hide-sm">{l.staff.get(j.techId)?.name}</td>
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
  const c = l.customers.get(j.customerId)!, o = j.orderId ? l.orders.get(j.orderId) : undefined
  const [check, setCheck] = useState(j.preCheck)
  const closed = ['completed', 'refused', 'no_show'].includes(j.status)
  const addable = db.services.filter(s => s.active && !j.services.some(x => x.serviceId === s.id))
  const move = (status: JobStatus) => run(api.updateJob(j.id, { status, preCheck: check }), `Job ${cap(status).toLowerCase()}`)
  return (
    <Modal title={`Job card: ${j.vehicle.reg}`} side onClose={onClose}
      footer={!closed && <>
        {j.status === 'scheduled' && <><Button variant="ghost" onClick={() => move('no_show')}>Did not arrive</Button><Button variant="primary" onClick={() => move('checked_in')}>Vehicle arrived</Button></>}
        {j.status !== 'scheduled' && <Button variant="danger" onClick={() => move('refused')} disabled={check.trim().length < 3} title="Write why in the pre-check first">Refuse fitment</Button>}
        {j.status === 'checked_in' && <Button variant="primary" onClick={() => move('in_progress')}>Start work</Button>}
        {['in_progress', 'awaiting_approval'].includes(j.status) && <Button variant="primary" onClick={() => run(api.signOffJob(j.id), 'Signed off')}>Sign off</Button>}
      </>}>
      <p className="row wrap"><Badge tone={JOB_TONE[j.status]}>{cap(j.status)}</Badge><span>Bay {j.bay} · {time(j.start)} · {j.minutes} min · {l.staff.get(j.techId)?.name}</span></p>
      <p><strong>{j.vehicle.model} ({j.vehicle.year})</strong><span className="sub">{c.name} · {c.phone} · odometer {j.vehicle.odometer.toLocaleString('en-IN')} km</span></p>
      {o && <Note>For order {can(me.role, 'orders.view') ? <Link className="link" to={`/orders/${o.id}`}>{o.no}</Link> : o.no}: {o.lines.map(x => `${x.qty} × ${productName(l.products.get(x.productId), l)}`).join(', ')}</Note>}
      <label className="check-row"><input type="checkbox" checked={j.fitmentChecked} disabled={closed} onChange={e => run(api.updateJob(j.id, { fitmentChecked: e.target.checked }))} /><span>Fitment verified<span className="sub">Size, load index, speed rating and construction match the vehicle</span></span></label>
      <Field label="Pre-check notes"><textarea rows={3} disabled={closed} value={check} onChange={e => setCheck(e.target.value)} onBlur={() => check !== j.preCheck && run(api.updateJob(j.id, { preCheck: check }))} placeholder="Tread, sidewall, rim, valve, anything damaged" /></Field>
      <div>
        <strong>Work and bill</strong>
        {j.services.map((s, i) => (
          <div key={s.serviceId} className="check-row">
            <span className="grow">{l.services.get(s.serviceId)?.name} × {s.qty}<span className="sub">{s.free ? 'Free on the first order' : inr(s.price * s.qty)}</span></span>
            {s.approved === null ? <><Button size="sm" variant="primary" onClick={() => run(api.decideJobService(j.id, i, true), 'Approval recorded')}>Customer approves</Button><Button size="sm" onClick={() => run(api.decideJobService(j.id, i, false), 'Recorded as declined')}>Declines</Button></> : <Badge tone={s.approved ? 'good' : 'neutral'}>{s.approved ? 'Approved' : 'Declined'}</Badge>}
          </div>
        ))}
        {!closed && addable.length > 0 && (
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
  const [cid, setC] = useState(db.customers[0].id), [bay, setBay] = useState(1), [tech, setTech] = useState(techs[0]?.id ?? ''), [when, setWhen] = useState(`${dayInput(day)}T11:00`), [qty, setQty] = useState(2)
  const c = l.customers.get(cid)!, fit = l.services.get('fitting')!
  const save = async () => {
    const v = c.vehicles[0]
    if (await run(api.createJob({ customerId: cid, bay, techId: tech, start: new Date(when).getTime(), minutes: 45, vehicle: { ...v, odometer: 0 }, services: [{ serviceId: fit.id, qty, price: fit.price, free: !c.firstOfferUsed, approved: true }] }), 'Appointment booked')) onClose()
  }
  return (
    <Modal title="Book an appointment" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!tech || !when} onClick={save}>Book</Button></>}>
      <div className="form">
        <Field label="Customer" wide><select value={cid} onChange={e => setC(e.target.value)}>{db.customers.map(x => <option key={x.id} value={x.id}>{x.name} · {x.phone} · {x.vehicles[0]?.reg}</option>)}</select></Field>
        <Field label="Date and time"><input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></Field>
        <Field label="Bay"><select value={bay} onChange={e => setBay(+e.target.value)}>{BAYS.map(b => <option key={b} value={b}>Bay {b}</option>)}</select></Field>
        <Field label="Technician"><select value={tech} onChange={e => setTech(e.target.value)}>{techs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Tyres to fit"><input type="number" min={1} max={12} value={qty} onChange={e => setQty(+e.target.value)} /></Field>
      </div>
      <Note>{c.firstOfferUsed ? 'This customer has used the first-order free fitting. Fitting is charged.' : 'First order: fitting labour is free for all these tyres.'}</Note>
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
        <thead><tr><th>Service</th><th>Charged per</th><th className="num">Normal</th><th className="num">Price</th><th className="num hide-sm">Minutes</th><th>Offered</th></tr></thead>
        <tbody>{db.services.map(s => (
          <tr key={s.id} className={owner ? 'click' : ''} tabIndex={owner ? 0 : undefined} onClick={() => owner && setEdit(s)} onKeyDown={e => e.key === 'Enter' && owner && setEdit(s)}>
            <td><strong>{s.name}</strong></td><td>{cap(s.per)}</td><td className="num strike">{s.was > s.price ? inr(s.was) : ''}</td><td className="num">{inr(s.price)}</td><td className="num hide-sm">{s.minutes}</td>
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
            <Field label="Minutes"><input type="number" min={1} value={edit.minutes} onChange={e => setEdit({ ...edit, minutes: +e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}

import { useState } from 'react'
import { Camera, Check, Navigation, Phone } from 'lucide-react'
import { api, useMe } from '../../data'
import type { Custody, Task } from '../../data/types'
import { cap, when } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, ask, run } from '../../ui/kit'
import { TASK_TONE } from '../Logistics'
import { productName, useLookups } from '../common'
import { FieldShell } from './FieldShell'

export default function Driver() {
  const l = useLookups(), { db } = l, me = useMe()!
  const own = db.drivers.find(d => d.staffId === me.id)
  const [who, setWho] = useState(own?.id ?? db.drivers[0].id)
  const [show, setShow] = useState<'open' | 'done'>('open')
  const mine = db.tasks.filter(t => t.driverId === (own?.id ?? who) && (show === 'done' ? t.status === 'completed' : t.status !== 'completed')).sort((a, b) => a.scheduledAt - b.scheduledAt)
  return (
    <FieldShell title="My tasks">
      {!own && <Field label="Looking at the screen of"><select value={who} onChange={e => setWho(e.target.value)}>{db.drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
      <div className="big-actions">
        <Button variant={show === 'open' ? 'primary' : 'soft'} onClick={() => setShow('open')}>To do</Button>
        <Button variant={show === 'done' ? 'primary' : 'soft'} onClick={() => setShow('done')}>Done</Button>
      </div>
      {mine.map(t => <Job key={t.id} t={t} />)}
      {!mine.length && <Card><Empty title={show === 'open' ? 'No tasks right now' : 'Nothing finished yet'} /></Card>}
    </FieldShell>
  )
}

function Job({ t }: { t: Task }) {
  const l = useLookups(), o = l.orders.get(t.orderId)!, c = l.customers.get(o.customerId)!, partner = l.partners.get(o.subOrders[0].partnerId)!
  const [custody, setCustody] = useState(false), [code, setCode] = useState(false), [checked, setChecked] = useState(false)
  const vehicle = t.type === 'vehicle_pickup' || t.type === 'vehicle_return'
  const at = o.location ?? l.localities.get(o.localityId)!
  const fromPartner = t.status === 'assigned' && !vehicle
  const where = fromPartner || t.type === 'tyre_transfer' ? partner : at
  const set = (s: Task['status'], msg: string) => run(api.updateTask(t.id, s), msg)
  const failed = async () => { const r = await ask({ title: 'Could not finish this task', confirm: 'Report it', danger: true, reason: 'What happened' }); if (r) run(api.updateTask(t.id, 'failed', { failReason: r }), 'Reported to the office') }
  return (
    <Card>
      <div className="job">
        <div className="row"><strong className="grow">{cap(t.type)} · {o.no}</strong><Badge tone={TASK_TONE[t.status]}>{cap(t.status)}</Badge></div>
        <div>{c.name}<span className="sub">{o.address} · due {when(t.scheduledAt)}</span></div>
        <div className="small">{o.lines.map(x => `${x.qty} × ${productName(l.products.get(x.productId), l)}`).join(', ')}<span className="sub">From {partner.name}</span></div>
        {t.status !== 'completed' && (
          <>
            <div className="big-actions">
              <a className="btn" href={`tel:${c.phone.replaceAll(' ', '')}`}><Phone size={16} />Customer</a>
              <a className="btn" href={`tel:${partner.phone.replaceAll(' ', '')}`}><Phone size={16} />Partner</a>
              <a className="btn" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${where.lat},${where.lng}`}><Navigation size={16} />Directions</a>
            </div>
            {t.status === 'assigned' && !vehicle && (
              <>
                <label className="check-row"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />I checked quantity, size, invoice, serial or week code and condition.</label>
                <Button variant="primary" disabled={!checked} onClick={() => set('collected', 'Collected')}>Collected the tyres</Button>
              </>
            )}
            {t.status === 'assigned' && vehicle && <Button variant="primary" icon={<Camera size={16} />} onClick={() => setCustody(true)}>Record vehicle handover</Button>}
            {t.status === 'collected' && <Button variant="primary" onClick={() => set('in_transit', 'On the way')}>Start driving</Button>}
            {t.status === 'in_transit' && t.type !== 'tyre_delivery' && <Button variant="primary" onClick={() => set('received', 'Reached')}>Reached the service partner</Button>}
            {((t.status === 'in_transit' && t.type === 'tyre_delivery') || t.status === 'received') && <Button variant="primary" icon={<Check size={16} />} onClick={() => setCode(true)}>Finish with customer’s code</Button>}
            {t.status === 'failed' && <Note tone="bad">{t.failReason}. The office will reschedule.</Note>}
            {t.status !== 'failed' && <Button variant="ghost" onClick={failed}>I could not finish this</Button>}
          </>
        )}
      </div>
      {custody && <Handover t={t} onClose={() => setCustody(false)} />}
      {code && <Code t={t} onClose={() => setCode(false)} />}
    </Card>
  )
}

const SIDES = ['Front', 'Back', 'Left', 'Right']

function Handover({ t, onClose }: { t: Task; onClose: () => void }) {
  const [shots, setShots] = useState<string[]>(['', '', '', ''])
  const [v, setV] = useState<Custody>({ photos: 0, odometer: 0, fuel: 'Half', keys: 1, damage: '', acknowledged: false })
  const count = shots.filter(Boolean).length
  const ready = count === 4 && v.odometer > 0 && v.acknowledged
  return (
    <Modal title="Vehicle handover" side onClose={onClose} footer={<><span className="grow muted small">{ready ? '' : '4 photos, odometer and the customer’s OK are needed.'}</span><Button variant="primary" disabled={!ready} onClick={async () => (await run(api.updateTask(t.id, 'collected', { custody: { ...v, photos: count } }), 'Handover recorded')) && onClose()}>Save and collect</Button></>}>
      <div className="photos">
        {SIDES.map((side, i) => (
          <label key={side} className={shots[i] ? 'done' : ''}>
            {shots[i] ? <img src={shots[i]} alt={`${side} of the vehicle`} /> : <span><Camera size={18} /><br />{side}</span>}
            <input type="file" accept="image/*" capture="environment" aria-label={`Photo of the ${side.toLowerCase()}`} onChange={e => { const f = e.target.files?.[0]; if (f) setShots(s => s.map((x, j) => (j === i ? URL.createObjectURL(f) : x))) }} />
          </label>
        ))}
      </div>
      <div className="form">
        <Field label="Odometer (km)"><input inputMode="numeric" value={v.odometer || ''} onChange={e => setV({ ...v, odometer: +e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Fuel"><select value={v.fuel} onChange={e => setV({ ...v, fuel: e.target.value })}>{['Reserve', 'Quarter', 'Half', 'Three quarters', 'Full'].map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Keys received"><input type="number" min={1} max={4} value={v.keys} onChange={e => setV({ ...v, keys: +e.target.value })} /></Field>
        <Field label="Accessories and damage"><input value={v.damage} onChange={e => setV({ ...v, damage: e.target.value })} placeholder="Scratch on left door" /></Field>
      </div>
      <label className="row"><input type="checkbox" checked={v.acknowledged} onChange={e => setV({ ...v, acknowledged: e.target.checked })} />The customer has seen this and authorises me to drive the vehicle.</label>
    </Modal>
  )
}

function Code({ t, onClose }: { t: Task; onClose: () => void }) {
  const [otp, setOtp] = useState('')
  return (
    <Modal title="Customer’s one-time code" onClose={onClose} footer={<Button variant="primary" disabled={otp.length !== 4} onClick={async () => (await run(api.updateTask(t.id, 'completed', { otp }), 'Task completed')) && onClose()}>Complete task</Button>}>
      <Field label="4-digit code" hint={`Sample data: the code is ${t.otp}.`}><input inputMode="numeric" autoFocus maxLength={4} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} /></Field>
    </Modal>
  )
}

import { useState } from 'react'
import { Camera, Check, Navigation, Phone } from 'lucide-react'
import { api, useDb, useMe } from '../../data'
import type { Custody, Task } from '../../data/types'
import { cap, when } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, ask, run } from '../../ui/kit'
import { TASK_TONE } from '../Logistics'
import { FieldShell } from './FieldShell'

export default function Driver() {
  const db = useDb(), me = useMe()!
  const own = db.drivers.find(d => d.staffId === me.id)
  const [who, setWho] = useState(own?.id ?? db.drivers[0]?.id ?? '')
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

// A driver's sign-in reads tasks only, so this card is built from the task itself.
function Job({ t }: { t: Task }) {
  const db = useDb()
  const [custody, setCustody] = useState(false), [code, setCode] = useState(false), [checked, setChecked] = useState(false)
  const vehicle = t.type === 'vehicle_pickup' || t.type === 'vehicle_return'
  const needsCode = api.sample || t.type === 'tyre_delivery' || t.type === 'vehicle_return'
  // The next stop: the start of the job until it is collected, its end after that.
  const stop = t.status === 'assigned' ? t.from : t.to
  const atCustomer = stop === (t.type === 'vehicle_pickup' ? t.from : t.type === 'tyre_transfer' ? '' : t.to)
  const partner = db.partners.find(p => p.name === t.from || p.name === t.to)
  const known = db.partners.find(p => p.name === stop)
  const destination = atCustomer && t.point ? `${t.point.lat},${t.point.lng}` : known ? `${known.lat},${known.lng}` : encodeURIComponent(stop)
  const set = (s: Task['status'], msg: string) => run(api.updateTask(t.id, s), msg)
  const failed = async () => { const r = await ask({ title: 'Could not finish this task', confirm: 'Report it', danger: true, reason: 'What happened' }); if (r) run(api.updateTask(t.id, 'failed', { failReason: r }), 'Reported to the office') }
  return (
    <Card>
      <div className="job">
        <div className="row"><strong className="grow">{cap(t.type)} · {t.orderNo}</strong><Badge tone={TASK_TONE[t.status]}>{cap(t.status)}</Badge></div>
        <div>{t.contact.name}<span className="sub">{t.from} → {t.to} · due {when(t.scheduledAt)}</span></div>
        {t.items && <div className="small">{t.items}</div>}
        {t.notes && <Note>{t.notes}</Note>}
        {t.status !== 'completed' && (
          <>
            <div className="big-actions">
              <a className="btn" href={`tel:${t.contact.phone.replaceAll(' ', '')}`}><Phone size={16} />Customer</a>
              {partner && <a className="btn" href={`tel:${partner.phone.replaceAll(' ', '')}`}><Phone size={16} />Partner</a>}
              <a className="btn" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${destination}`}><Navigation size={16} />Directions</a>
            </div>
            {t.status === 'assigned' && !vehicle && (
              <>
                <label className="check-row"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />I checked quantity, size, invoice, serial or week code and condition.</label>
                <Button variant="primary" disabled={!checked} onClick={() => set('collected', 'Collected')}>Collected the tyres</Button>
              </>
            )}
            {t.status === 'assigned' && vehicle && <Button variant="primary" icon={<Camera size={16} />} onClick={() => setCustody(true)}>Record vehicle handover</Button>}
            {t.status === 'collected' && <Button variant="primary" onClick={() => set('in_transit', 'On the way')}>Start driving</Button>}
            {t.status === 'in_transit' && t.type !== 'tyre_delivery' && <Button variant="primary" onClick={() => set('received', 'Reached')}>{t.type === 'vehicle_return' ? 'Reached the customer' : 'Reached the service partner'}</Button>}
            {((t.status === 'in_transit' && t.type === 'tyre_delivery') || t.status === 'received') && (needsCode
              ? <Button variant="primary" icon={<Check size={16} />} onClick={() => setCode(true)}>Finish with customer’s code</Button>
              : <Button variant="primary" icon={<Check size={16} />} onClick={() => set('completed', 'Task completed')}>Finish</Button>)}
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
type Shot = { file: File; url: string } | null

function Photos({ sides, shots, onChange }: { sides: string[]; shots: Shot[]; onChange: (s: Shot[]) => void }) {
  return (
    <div className="photos">
      {sides.map((side, i) => (
        <label key={side} className={shots[i] ? 'done' : ''}>
          {shots[i] ? <img src={shots[i]!.url} alt={`${side} of the vehicle`} /> : <span><Camera size={18} /><br />{side}</span>}
          <input type="file" accept="image/*" capture="environment" aria-label={`Photo of the ${side.toLowerCase()}`} onChange={e => { const file = e.target.files?.[0]; if (file) onChange(sides.map((_, j) => (j === i ? { file, url: URL.createObjectURL(file) } : shots[j] ?? null))) }} />
        </label>
      ))}
    </div>
  )
}

const CodeField = ({ t, value, onChange }: { t: Task; value: string; onChange: (v: string) => void }) => (
  <Field label="Customer’s one-time code" hint={api.sample ? `Sample data: the code is ${t.otp}.` : 'The customer sees it in their order.'}>
    <input inputMode="numeric" maxLength={8} value={value} onChange={e => onChange(e.target.value.replace(/\D/g, ''))} />
  </Field>
)

function Handover({ t, onClose }: { t: Task; onClose: () => void }) {
  const [shots, setShots] = useState<Shot[]>([])
  const [v, setV] = useState<Custody>({ photos: 0, odometer: 0, fuel: 'Half', keys: 1, damage: '', acknowledged: false })
  const [otp, setOtp] = useState('')
  const photos = shots.flatMap(s => (s ? [s.file] : []))
  // The server takes the customer's authority and code when the vehicle leaves them, not on the way back.
  const needsOk = api.sample || t.type === 'vehicle_pickup', needsCode = !api.sample && t.type === 'vehicle_pickup'
  const enough = photos.length >= (api.sample ? SIDES.length : 1)
  const ready = enough && v.odometer > 0 && (!needsOk || v.acknowledged) && (!needsCode || otp.length >= 4)
  const need = [api.sample ? '4 photos' : 'a photo', 'the odometer', ...(needsOk ? ['the customer’s OK'] : []), ...(needsCode ? ['their code'] : [])]
  const save = async () => (await run(api.updateTask(t.id, 'collected', { custody: { ...v, photos: photos.length }, photos, otp: needsCode ? otp : undefined }), 'Handover recorded')) && onClose()
  return (
    <Modal title="Vehicle handover" side onClose={onClose} footer={<><span className="grow muted small">{ready ? '' : `Needed: ${need.join(', ')}.`}</span><Button variant="primary" disabled={!ready} onClick={save}>Save and collect</Button></>}>
      <Photos sides={SIDES} shots={shots} onChange={setShots} />
      <div className="form">
        <Field label="Odometer (km)"><input inputMode="numeric" value={v.odometer || ''} onChange={e => setV({ ...v, odometer: +e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Fuel"><select value={v.fuel} onChange={e => setV({ ...v, fuel: e.target.value })}>{['Reserve', 'Quarter', 'Half', 'Three quarters', 'Full'].map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Keys received"><input type="number" min={1} max={4} value={v.keys} onChange={e => setV({ ...v, keys: +e.target.value })} /></Field>
        <Field label="Accessories and damage"><input value={v.damage} onChange={e => setV({ ...v, damage: e.target.value })} placeholder="Scratch on left door" /></Field>
      </div>
      {needsOk && <label className="row"><input type="checkbox" checked={v.acknowledged} onChange={e => setV({ ...v, acknowledged: e.target.checked })} />The customer has seen this and authorises me to drive the vehicle.</label>}
      {needsCode && <CodeField t={t} value={otp} onChange={setOtp} />}
    </Modal>
  )
}

function Code({ t, onClose }: { t: Task; onClose: () => void }) {
  const [otp, setOtp] = useState(''), [odometer, setOdometer] = useState(0), [shots, setShots] = useState<Shot[]>([])
  // Giving a vehicle back is recorded on the server with its odometer and a photo.
  const proof = !api.sample && t.type === 'vehicle_return'
  const photos = shots.flatMap(s => (s ? [s.file] : []))
  const ready = otp.length >= 4 && (!proof || (odometer > 0 && photos.length > 0))
  const save = async () => (await run(api.updateTask(t.id, 'completed', { otp, ...(proof && { odometer, photos }) }), 'Task completed')) && onClose()
  return (
    <Modal title="Finish the task" onClose={onClose} footer={<Button variant="primary" disabled={!ready} onClick={save}>Complete task</Button>}>
      {proof && <>
        <Photos sides={['Vehicle']} shots={shots} onChange={setShots} />
        <Field label="Odometer (km)"><input inputMode="numeric" value={odometer || ''} onChange={e => setOdometer(+e.target.value.replace(/\D/g, ''))} /></Field>
      </>}
      <CodeField t={t} value={otp} onChange={setOtp} />
    </Modal>
  )
}

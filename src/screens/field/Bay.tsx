import { useState } from 'react'
import { useMe } from '../../data'
import { cap, isToday, time } from '../../lib/format'
import { Badge, Button, Card, Empty, Field } from '../../ui/kit'
import { JOB_TONE, JobCard } from '../Workshop'
import { useLookups } from '../common'
import { FieldShell } from './FieldShell'

export default function Bay() {
  const l = useLookups(), { db } = l, me = useMe()!
  const techs = db.staff.filter(s => s.role === 'workshop')
  const [who, setWho] = useState(me.role === 'workshop' ? me.id : techs[0]?.id ?? '')
  const [open, setOpen] = useState<string | null>(null)
  const jobs = db.jobs.filter(j => j.techId === who && isToday(j.start)).sort((a, b) => Number(['completed', 'no_show', 'refused'].includes(a.status)) - Number(['completed', 'no_show', 'refused'].includes(b.status)) || a.start - b.start)
  return (
    <FieldShell title="Today’s bay queue">
      {me.role !== 'workshop' && <Field label="Looking at the queue of"><select value={who} onChange={e => setWho(e.target.value)}>{techs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
      {jobs.map(j => (
        <Card key={j.id}>
          <div className="job">
            <div className="row"><strong className="grow">{time(j.start)} · Bay {j.bay}</strong><Badge tone={JOB_TONE[j.status]}>{cap(j.status)}</Badge></div>
            <div>{j.vehicle.model} · {j.vehicle.reg}<span className="sub">{j.services.map(s => `${l.services.get(s.serviceId)?.name} × ${s.qty}`).join(', ')}</span></div>
            <Button variant={['completed', 'no_show', 'refused'].includes(j.status) ? 'soft' : 'primary'} onClick={() => setOpen(j.id)}>Open job card</Button>
          </div>
        </Card>
      ))}
      {!jobs.length && <Card><Empty title="No jobs for today" /></Card>}
      {open && <JobCard id={open} onClose={() => setOpen(null)} />}
    </FieldShell>
  )
}

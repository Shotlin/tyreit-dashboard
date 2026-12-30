import { useState } from 'react'
import { useMe } from '../../data'
import type { Job } from '../../data/types'
import { cap, date, isToday, time } from '../../lib/format'
import { Badge, Button, Card, Empty, Field } from '../../ui/kit'
import { JOB_TONE, JobCard, isDone } from '../Workshop'
import { useLookups } from '../common'
import { FieldShell } from './FieldShell'

export default function Bay() {
  const l = useLookups(), { db } = l, me = useMe()!
  const techs = db.staff.filter(s => s.role === 'workshop')
  const [who, setWho] = useState(me.role === 'workshop' ? me.id : techs[0]?.id ?? '')
  const [open, setOpen] = useState<string | null>(null)
  const mine = db.jobs.filter(j => j.techId === who)
  const jobs = mine.filter(j => isToday(j.start)).sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || a.start - b.start)
  const next = mine.filter(j => !isToday(j.start) && j.start > Date.now() && !isDone(j)).sort((a, b) => a.start - b.start)
  const card = (j: Job) => (
    <Card key={j.id}>
      <div className="job">
        <div className="row"><strong className="grow">{!isToday(j.start) && `${date(j.start)} · `}{time(j.start)}{j.bay ? ` · Bay ${j.bay}` : ''}</strong><Badge tone={JOB_TONE[j.status]}>{cap(j.status)}</Badge></div>
        <div>{[j.vehicle.model, j.vehicle.reg, j.customer.name].filter(Boolean).join(' · ')}<span className="sub">{j.services.map(s => `${s.name ?? l.services.get(s.serviceId)?.name} × ${s.qty}`).join(', ')}</span></div>
        <Button variant={isDone(j) ? 'soft' : 'primary'} onClick={() => setOpen(j.id)}>Open job card</Button>
      </div>
    </Card>
  )
  return (
    <FieldShell title="Today’s bay queue">
      {me.role !== 'workshop' && <Field label="Looking at the queue of"><select value={who} onChange={e => setWho(e.target.value)}>{techs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
      {jobs.map(card)}
      {!jobs.length && <Card><Empty title="No jobs for today" /></Card>}
      {next.length > 0 && <><h2>Coming up</h2>{next.map(card)}</>}
      {open && <JobCard id={open} onClose={() => setOpen(null)} />}
    </FieldShell>
  )
}

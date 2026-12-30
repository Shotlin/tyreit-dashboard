import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { ago, cap } from '../lib/format'
import { Badge, Button, Card, Countdown, PageHeader, Stat, ask, run } from '../ui/kit'
import { DataTable } from '../ui/table'
import { useLookups } from './common'

const URGENCY = { critical: 0, high: 1, normal: 2 }

export default function Exceptions() {
  const l = useLookups(), { db } = l, me = useMe()!, go = useNavigate()
  const act = can(me.role, 'orders.act')
  const rows = useMemo(() => [...db.exceptions].sort((a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved') || URGENCY[a.severity] - URGENCY[b.severity] || a.dueAt - b.dueAt), [db])
  const open = rows.filter(e => e.status === 'open')
  const resolve = async (ids: string[], clear: () => void) => {
    const note = await ask({ title: `Resolve ${ids.length} item${ids.length > 1 ? 's' : ''}`, confirm: 'Resolve', reason: 'What was done' })
    if (note && (await run(api.resolveExceptions(ids, note), 'Resolved'))) clear()
  }
  const types = [...new Set(rows.map(e => e.type))].map(t => [t, cap(t)] as [string, string])
  return (
    <>
      <PageHeader title="Exceptions" sub="Anything that left the normal path: each one has an owner and a time limit." />
      <div className="stats">
        <Stat label="Open" value={open.length} />
        <Stat label="Past time limit" value={open.filter(e => e.dueAt < Date.now()).length} tone={open.some(e => e.dueAt < Date.now()) ? 'bad' : undefined} />
        <Stat label="Critical" value={open.filter(e => e.severity === 'critical').length} />
        <Stat label="Nobody assigned" value={open.filter(e => !e.assigneeId).length} />
      </div>
      <Card flush>
        <DataTable id="exceptions" rows={rows} rowKey={e => e.id} onRow={e => go(e.link)} empty="No exceptions"
          filters={[
            { key: 'status', label: 'State', options: [['open', 'Open'], ['resolved', 'Resolved']], get: e => e.status },
            { key: 'severity', label: 'Urgency', options: [['critical', 'Critical'], ['high', 'High'], ['normal', 'Normal']], get: e => e.severity },
            { key: 'type', label: 'Kind', options: types, get: e => e.type },
            { key: 'who', label: 'Owner', options: [[me.id, 'Me'], ['none', 'Nobody']], get: e => e.assigneeId ?? 'none' },
          ]}
          bulk={act ? (ids, clear) => (
            <>
              <select aria-label="Assign to" value="" onChange={async e => { if (e.target.value && (await run(api.assignExceptions(ids, e.target.value), 'Assigned'))) clear() }} style={{ width: 'auto' }}>
                <option value="">Assign to…</option>
                {db.staff.filter(s => s.active && (s.role === 'owner' || s.role === 'ops')).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Button size="sm" variant="primary" onClick={() => resolve(ids, clear)}>Resolve</Button>
            </>
          ) : undefined}
          columns={[
            { key: 'severity', label: 'Urgency', value: e => URGENCY[e.severity], render: e => <Badge tone={e.severity === 'critical' ? 'bad' : e.severity === 'high' ? 'warn' : 'neutral'}>{cap(e.severity)}</Badge> },
            { key: 'title', label: 'What happened', value: e => `${e.title} ${e.detail}`, render: e => <><strong>{e.title}</strong><span className="sub">{e.detail}</span></> },
            { key: 'type', label: 'Kind', value: e => cap(e.type), hide: 'md' },
            { key: 'opened', label: 'Opened', value: e => e.openedAt, render: e => ago(e.openedAt), hide: 'sm' },
            { key: 'due', label: 'Time limit', value: e => e.dueAt, render: e => (e.status === 'resolved' ? <Badge tone="good">Resolved</Badge> : <Countdown due={e.dueAt} />) },
            { key: 'who', label: 'Owner', value: e => l.staff.get(e.assigneeId ?? '')?.name ?? '—', hide: 'sm' },
          ]} />
      </Card>
    </>
  )
}

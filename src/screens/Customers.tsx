import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { contentWarnings, isPaid, orderTotal } from '../data/rules'
import type { Customer, Ticket } from '../data/types'
import { ago, cap, date, inr, when } from '../lib/format'
import { Badge, Button, Card, Countdown, Empty, Facts, Field, Modal, Note, PageHeader, StatusBadge, Tabs, run } from '../ui/kit'
import { DataTable } from '../ui/table'
import { useLookups } from './common'

export default function Customers() {
  const l = useLookups(), { db } = l, me = useMe()!
  const [params, setParams] = useSearchParams()
  const ticket = db.tickets.find(t => t.id === params.get('ticket'))
  const customer = db.customers.find(c => c.id === params.get('customer'))
  const tab = (params.get('tab') ?? (params.get('ticket') ? 'tickets' : 'people')) as 'people' | 'tickets'
  const stats = useMemo(() => {
    const m = new Map<string, { orders: number; spent: number; last: number }>()
    for (const o of db.orders) {
      const s = m.get(o.customerId) ?? { orders: 0, spent: 0, last: 0 }
      s.orders++; if (isPaid(o)) s.spent += orderTotal(o); s.last = Math.max(s.last, o.createdAt)
      m.set(o.customerId, s)
    }
    return m
  }, [db])
  const of = (c: Customer) => ({ last: 0, orders: 0, spent: 0, ...stats.get(c.id), ...c.totals })
  const close = () => setParams({ tab })
  return (
    <>
      <PageHeader title="Customers" sub="Order-linked profiles and support. Personal details are shown only to roles that need them." />
      <Tabs tabs={[['people', 'Customers'], ['tickets', 'Support tickets', db.tickets.filter(t => t.status !== 'closed').length]]} value={tab} onChange={v => setParams({ tab: v })} />
      {tab === 'people' ? (
        <Card flush>
          <DataTable id="customers" rows={db.customers} rowKey={c => c.id} onRow={c => setParams({ tab, customer: c.id })} exportName="tyreit-customers" noExport={!can(me.role, 'export.personal')} sort={['orders', -1]}
            filters={[
              { key: 'repeat', label: 'Type', options: [['repeat', 'Repeat'], ['once', 'One order'], ['none', 'No order yet']], get: c => (of(c).orders > 1 ? 'repeat' : of(c).orders ? 'once' : 'none') },
              { key: 'offer', label: 'First-order offer', options: [['open', 'Still eligible'], ['used', 'Used']], get: c => (c.firstOfferUsed ? 'used' : 'open') },
              { key: 'consent', label: 'Consent', options: [['whatsapp', 'WhatsApp'], ['marketing', 'Marketing']], get: c => [c.consent.whatsapp ? 'whatsapp' : '', c.consent.marketing ? 'marketing' : ''] },
            ]}
            columns={[
              { key: 'name', label: 'Customer', value: c => `${c.name} ${c.vehicles.map(v => v.reg).join(' ')}`, render: c => <><strong>{c.name}</strong>{c.vehicles[0] && <span className="sub">{c.vehicles[0].model} · {c.vehicles[0].reg}</span>}</> },
              { key: 'phone', label: 'Phone', value: c => c.phone, hide: 'sm' },
              { key: 'area', label: 'Area', value: c => l.localities.get(c.localityId)?.name ?? '', hide: 'md' },
              { key: 'orders', label: 'Orders', num: true, value: c => of(c).orders },
              { key: 'spent', label: 'Paid so far', num: true, value: c => of(c).spent / 100, render: c => inr(of(c).spent) },
              { key: 'last', label: 'Last order', value: c => of(c).last, render: c => (of(c).last ? date(of(c).last) : '—'), hide: 'sm' },
              { key: 'offer', label: 'First offer', value: c => (c.firstOfferUsed ? 'Used' : 'Eligible'), render: c => <Badge tone={c.firstOfferUsed ? 'neutral' : 'good'}>{c.firstOfferUsed ? 'Used' : 'Eligible'}</Badge>, hide: 'md' },
            ]} />
        </Card>
      ) : (
        <Card flush>
          <DataTable id="tickets" rows={[...db.tickets].sort((a, b) => Number(a.status === 'closed') - Number(b.status === 'closed') || (a.dueAt ?? a.createdAt) - (b.dueAt ?? b.createdAt))} rowKey={t => t.id} onRow={t => setParams({ tab, ticket: t.id })} exportName="tyreit-tickets"
            filters={[
              { key: 'status', label: 'State', options: ['open', 'waiting', 'escalated', 'closed'].map(s => [s, cap(s)]), get: t => t.status },
              { key: 'priority', label: 'Priority', options: ['urgent', 'high', 'normal'].map(s => [s, cap(s)]), get: t => t.priority },
            ]}
            columns={[
              { key: 'no', label: 'Ticket', value: t => `${t.no} ${t.subject}`, render: t => <><strong>{t.subject}</strong><span className="sub">{t.no} · {t.category} · {ago(t.createdAt)}</span></> },
              { key: 'customer', label: 'Customer', value: t => l.customers.get(t.customerId)?.name ?? '', hide: 'sm' },
              { key: 'priority', label: 'Priority', value: t => t.priority, render: t => <Badge tone={t.priority === 'urgent' ? 'bad' : t.priority === 'high' ? 'warn' : 'neutral'}>{cap(t.priority)}</Badge> },
              { key: 'status', label: 'State', value: t => cap(t.status) },
              { key: 'due', label: 'Answer by', value: t => t.dueAt ?? '', render: t => <Countdown due={t.dueAt} done={t.status === 'closed' || t.status === 'waiting'} />, hide: 'sm' },
              { key: 'owner', label: 'Owner', value: t => l.staff.get(t.assigneeId ?? '')?.name ?? '—', hide: 'md' },
            ]} />
        </Card>
      )}
      {customer && <Profile c={customer} onClose={close} />}
      {ticket && <TicketView t={ticket} onClose={close} />}
    </>
  )
}

function Profile({ c, onClose }: { c: Customer; onClose: () => void }) {
  const l = useLookups(), { db } = l
  const orders = db.orders.filter(o => o.customerId === c.id).sort((a, b) => b.createdAt - a.createdAt)
  const tickets = db.tickets.filter(t => t.customerId === c.id)
  return (
    <Modal title={c.name} side onClose={onClose}>
      <Facts items={[['Phone', c.phone], ['Area', l.localities.get(c.localityId)?.name], ['Customer since', date(c.since)], ['WhatsApp messages', c.consent.whatsapp ? 'Allowed' : 'Not allowed'], ['Marketing', c.consent.marketing ? 'Allowed' : 'Not allowed'], ['First-order offer', c.firstOfferUsed ? 'Used' : 'Still eligible']]} />
      <div><strong>Vehicles</strong>{!c.vehicles.length && <p className="muted">None on record.</p>}{c.vehicles.map(v => <p key={v.reg}>{v.model} {v.year} · {v.reg}</p>)}</div>
      <div><strong>Orders ({orders.length})</strong>{orders.map(o => <div key={o.id} className="check-row"><Link className="link" to={`/orders/${o.id}`}>{o.no}</Link><span className="grow muted small">{when(o.createdAt)}</span><span>{inr(orderTotal(o))}</span><StatusBadge s={o.status} /></div>)}{!orders.length && <p className="muted">None yet.</p>}</div>
      {tickets.length > 0 && <div><strong>Tickets</strong>{tickets.map(t => <div key={t.id} className="check-row"><Link className="link" to={`/customers?ticket=${t.id}`}>{t.no}</Link><span className="grow">{t.subject}</span><Badge>{cap(t.status)}</Badge></div>)}</div>}
    </Modal>
  )
}

function TicketView({ t, onClose }: { t: Ticket; onClose: () => void }) {
  const l = useLookups(), { db } = l, me = useMe()!
  const [text, setText] = useState(''), [internal, setInternal] = useState(false)
  const c = l.customers.get(t.customerId), o = t.orderId ? l.orders.get(t.orderId) : undefined
  const edit = can(me.role, 'customers.edit')
  const warn = internal ? [] : contentWarnings(text, db.partners)
  return (
    <Modal title={`${t.no}: ${t.subject}`} side onClose={onClose}>
      <p>{c ? `${c.name} · ${c.phone}` : 'Sender not shown'}{o && <> · <Link className="link" to={`/orders/${o.id}`}>{o.no}</Link></>}</p>
      {edit && (
        <div className="form">
          <Field label="State"><select value={t.status} onChange={e => run(api.updateTicket(t.id, { status: e.target.value as Ticket['status'] }), 'Saved')}>{['open', 'waiting', 'escalated', 'closed'].map(s => <option key={s} value={s}>{s === 'waiting' ? 'Waiting for customer' : cap(s)}</option>)}</select></Field>
          <Field label="Owner"><select value={t.assigneeId ?? ''} onChange={e => run(api.updateTicket(t.id, { assigneeId: e.target.value || undefined }), 'Saved')}><option value="">Nobody</option>{db.staff.filter(s => s.active && ['owner', 'ops'].includes(s.role)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        </div>
      )}
      {t.status === 'escalated' && <Note tone="warn">Escalated. Grievance contact: {db.settings.grievanceOfficer}.</Note>}
      <div className="stack">{t.messages.map((m, i) => <div key={i} className={`note ${m.internal ? 'warn' : ''}`}><div><strong>{m.by}</strong>{m.internal && ' · staff only'}<div>{m.text}</div><small>{when(m.at)}</small></div></div>)}</div>
      {edit ? (
        <>
          <Field label={internal ? 'Staff note' : 'Reply to customer'}><textarea rows={3} value={text} onChange={e => setText(e.target.value)} /></Field>
          {warn.length > 0 && <Note tone="bad">{warn[0]}</Note>}
          <div className="row"><label className="row grow"><input type="checkbox" checked={internal} onChange={e => setInternal(e.target.checked)} />Staff note only</label><Button variant="primary" disabled={!text.trim() || warn.length > 0} onClick={async () => (await run(api.replyTicket(t.id, text, internal), internal ? 'Note saved' : api.sample ? 'Reply sent (sample)' : 'Reply sent')) && setText('')}>{internal ? 'Save note' : 'Send reply'}</Button></div>
        </>
      ) : <Empty title="Your role can read tickets but not reply" />}
    </Modal>
  )
}

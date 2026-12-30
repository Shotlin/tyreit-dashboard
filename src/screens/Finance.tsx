import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { refundAllowed } from '../data/rules'
import type { Settlement } from '../data/types'
import { cap, date, dateTime, inr } from '../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, PageHeader, Stat, Tabs, ask, run, type Tone } from '../ui/kit'
import { DataTable } from '../ui/table'
import { useLookups } from './common'

const ST: Record<Settlement['status'], Tone> = { scheduled: 'info', processing: 'warn', paid: 'good', on_hold: 'bad' }
type Tab = 'refunds' | 'payouts' | 'ledger' | 'reconciliation' | 'invoices'

export default function Finance() {
  const l = useLookups(), { db } = l, me = useMe()!
  const [params, setParams] = useSearchParams()
  const prepare = can(me.role, 'finance.prepare'), seeAll = can(me.role, 'finance.prepare') || me.role === 'owner'
  const tab = (seeAll ? params.get('tab') ?? 'refunds' : 'refunds') as Tab
  const [pay, setPay] = useState<Settlement | null>(null)
  const sum = (t: string) => db.ledger.filter(e => e.type === t).reduce((a, e) => a + e.amount, 0)
  const refunds = useMemo(() => [...db.refunds].sort((a, b) => b.at - a.at), [db])
  const ledger = useMemo(() => [...db.ledger].sort((a, b) => b.at - a.at), [db])
  const invoices = useMemo(() => db.orders.filter(o => o.payment.paidAt).sort((a, b) => b.createdAt - a.createdAt), [db])
  const no = (id: string) => l.orders.get(id)?.no ?? ''
  const orderLink = (id: string) => <Link className="link" to={`/orders/${id}`} onClick={e => e.stopPropagation()}>{no(id)}</Link>
  const decide = async (id: string, approve: boolean) => {
    const r = await ask({ title: approve ? 'Approve this refund' : 'Reject this refund', confirm: approve ? 'Approve' : 'Reject', danger: !approve, reason: 'Reason' })
    if (r) run(api.decideRefund(id, approve, r), approve ? 'Refund approved' : 'Refund rejected')
  }
  return (
    <>
      <PageHeader title="Finance" sub="Posted entries are never edited: mistakes are fixed with adjustment entries." />
      {seeAll && (
        <div className="stats">
          <Stat label="Charged to customers" value={inr(sum('charge'))} hint="Last 30 days of sample data" />
          <Stat label="Commission" value={inr(sum('commission'))} />
          <Stat label="Service and delivery income" value={inr(sum('service_income') + sum('delivery_income'))} />
          <Stat label="Payment fees" value={inr(-sum('gateway_fee'))} />
          <Stat label="Refunded" value={inr(-sum('refund'))} />
          <Stat label="Owed to partners" value={inr(db.settlements.filter(s => s.status !== 'paid').reduce((t, s) => t + s.amount, 0))} />
        </div>
      )}
      <Note tone="warn">Live payments stay off until the CA and the payment provider approve the split, tax and refund set-up. Everything here is sample money.</Note>
      {seeAll && <Tabs tabs={[['refunds', 'Refunds', db.refunds.filter(r => r.status === 'awaiting_approval').length], ['payouts', 'Partner payouts'], ['ledger', 'Ledger'], ['reconciliation', 'Reconciliation', db.mismatches.filter(m => m.status === 'open').length], ['invoices', 'Invoices']]} value={tab} onChange={v => setParams({ tab: v })} />}

      {tab === 'refunds' && (
        <Card flush title="Refunds" sub={`Operations approve up to ${inr(db.settings.refunds.opsLimit)}; above that the owner decides. Accounts prepare.`}>
          <div className="table-scroll"><table>
            <thead><tr><th>Order</th><th>Why</th><th className="num">Amount</th><th>State</th><th /></tr></thead>
            <tbody>{refunds.map(r => (
              <tr key={r.id}><td>{orderLink(r.orderId)}<span className="sub">{date(r.at)}</span></td><td>{r.reason}<span className="sub">Asked by {r.requestedBy}{r.decidedBy && ` · decided by ${r.decidedBy}`}</span></td><td className="num">{inr(r.amount)}</td>
                <td><Badge tone={r.status === 'processed' ? 'good' : r.status === 'rejected' ? 'neutral' : 'warn'}>{r.status === 'awaiting_approval' ? 'Waiting' : r.status === 'processing' ? 'Approved, to send' : cap(r.status)}</Badge></td>
                <td className="num"><span className="row wrap" style={{ justifyContent: 'flex-end' }}>
                  {r.status === 'awaiting_approval' && (refundAllowed(me.role, r.amount, me.refundLimit) ? <><Button size="sm" variant="primary" onClick={() => decide(r.id, true)}>Approve</Button><Button size="sm" onClick={() => decide(r.id, false)}>Reject</Button></> : <span className="muted small">{me.role === 'accounts' ? 'For operations or owner' : 'Needs the owner'}</span>)}
                  {r.status === 'processing' && <Button size="sm" variant="primary" onClick={() => run(api.processRefund(r.id), 'Refund sent (sample)')}>Send refund</Button>}
                </span></td></tr>
            ))}</tbody>
          </table></div>
          {!refunds.length && <Empty title="No refunds" />}
        </Card>
      )}
      {tab === 'payouts' && (
        <Card flush><div className="table-scroll"><table>
          <thead><tr><th>Service partner</th><th className="num">Orders</th><th className="num">Amount</th><th className="hide-sm">Due</th><th>State</th><th /></tr></thead>
          <tbody>{[...db.settlements].sort((a, b) => Number(a.status === 'paid') - Number(b.status === 'paid') || a.dueAt - b.dueAt).map(s => (
            <tr key={s.id}><td><Link className="link" to={`/partners/${s.partnerId}`}>{l.partners.get(s.partnerId)?.name}</Link>{s.bankRef && <span className="sub">{s.bankRef}</span>}</td><td className="num">{s.orderIds.length}</td><td className="num">{inr(s.amount)}</td><td className="hide-sm">{date(s.dueAt)}</td><td><Badge tone={ST[s.status]}>{cap(s.status)}</Badge></td>
              <td className="num">{prepare && s.status !== 'paid' && <span className="row wrap" style={{ justifyContent: 'flex-end' }}>
                <Button size="sm" onClick={() => setPay(s)}>Record paid</Button>
                <Button size="sm" variant="ghost" onClick={() => run(api.setSettlement(s.id, s.status === 'on_hold' ? 'scheduled' : 'on_hold'), s.status === 'on_hold' ? 'Released' : 'Put on hold')}>{s.status === 'on_hold' ? 'Release' : 'Hold'}</Button>
              </span>}</td></tr>
          ))}</tbody>
        </table></div></Card>
      )}
      {tab === 'ledger' && (
        <Card flush>
          <DataTable id="ledger" rows={ledger} rowKey={e => e.id} exportName="tyreit-ledger"
            filters={[
              { key: 'type', label: 'Entry', options: [...new Set(ledger.map(e => e.type))].map(t => [t, cap(t)]), get: e => e.type },
              { key: 'partner', label: 'Partner', options: db.partners.map(p => [p.id, p.name]), get: e => e.partnerId ?? '' },
            ]}
            columns={[
              { key: 'at', label: 'Time', value: e => e.at, render: e => dateTime(e.at) },
              { key: 'order', label: 'Order', value: e => no(e.orderId), render: e => orderLink(e.orderId) },
              { key: 'type', label: 'Entry', value: e => cap(e.type) },
              { key: 'partner', label: 'Partner', value: e => l.partners.get(e.partnerId ?? '')?.name ?? '—', hide: 'md' },
              { key: 'note', label: 'Note', value: e => e.note, hide: 'md' },
              { key: 'amount', label: 'Amount', num: true, value: e => e.amount / 100, render: e => inr(e.amount) },
            ]} />
        </Card>
      )}
      {tab === 'reconciliation' && (
        <Card flush title="Gateway against ledger" sub="Compared daily. Nothing settled is ever edited.">
          <div className="table-scroll"><table>
            <thead><tr><th>Order</th><th>Problem</th><th className="num">Gateway</th><th className="num">Ledger</th><th className="num">Difference</th><th /></tr></thead>
            <tbody>{db.mismatches.map(m => (
              <tr key={m.id}><td>{orderLink(m.orderId)}<span className="sub">{dateTime(m.at)}</span></td><td>{m.what}{m.note && <span className="sub">{m.note}</span>}</td><td className="num">{inr(m.gateway)}</td><td className="num">{inr(m.ledger)}</td><td className="num"><strong>{inr(m.gateway - m.ledger)}</strong></td>
                <td className="num">{m.status === 'adjusted' ? <Badge tone="good">Adjusted</Badge> : prepare && <Button size="sm" variant="primary" onClick={async () => { const r = await ask({ title: 'Post an adjustment entry', confirm: 'Post adjustment', reason: 'What the check found', body: <p>Adds {inr(m.gateway - m.ledger)} to the ledger. The original entries stay as they are.</p> }); if (r) run(api.adjustMismatch(m.id, r), 'Adjustment posted') }}>Post adjustment</Button>}</td></tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}
      {tab === 'invoices' && (
        <Card flush>
          <DataTable id="invoices" rows={invoices} rowKey={o => o.id} exportName="tyreit-invoice-status"
            filters={[{ key: 'state', label: 'Tyre invoice', options: [['in', 'Received'], ['missing', 'Missing']], get: o => (o.subOrders.every(s => s.invoiceNo) ? 'in' : 'missing') }]}
            columns={[
              { key: 'order', label: 'Order', value: o => o.no, render: o => orderLink(o.id) },
              { key: 'partner', label: 'Seller', value: o => l.partners.get(o.subOrders[0].partnerId)?.name ?? '' },
              { key: 'tyre', label: 'Tyre invoice (partner)', value: o => o.subOrders[0].invoiceNo ?? 'Missing', render: o => (o.subOrders[0].invoiceNo ?? <Badge tone="warn">Not uploaded</Badge>) },
              { key: 'commission', label: 'Commission invoice', value: o => (o.status === 'completed' ? 'Due to partner' : 'After completion'), hide: 'sm' },
              { key: 'service', label: 'Service invoice', value: o => (o.fees.services ? 'Workshop' : '—'), hide: 'md' },
              { key: 'credit', label: 'Credit note', value: o => (db.refunds.some(r => r.orderId === o.id && r.status === 'processed') ? 'Needed' : '—'), hide: 'md' },
            ]} />
        </Card>
      )}
      {pay && <Paid s={pay} onClose={() => setPay(null)} />}
    </>
  )
}

function Paid({ s, onClose }: { s: Settlement; onClose: () => void }) {
  const l = useLookups()
  const [ref, setRef] = useState('')
  return (
    <Modal title="Record a payout" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!ref.trim()} onClick={async () => (await run(api.setSettlement(s.id, 'paid', ref), 'Payout recorded')) && onClose()}>Record as paid</Button></>}>
      <p>{l.partners.get(s.partnerId)?.name}: <strong>{inr(s.amount)}</strong></p>
      <Field label="Bank or provider reference" hint="This records a payment made elsewhere. No money moves from here."><input value={ref} onChange={e => setRef(e.target.value)} /></Field>
    </Modal>
  )
}

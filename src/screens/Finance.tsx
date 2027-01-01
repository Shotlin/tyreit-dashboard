import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { refundAllowed } from '../data/rules'
import type { ReconcileResult } from '../data/api'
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
  const [check, setCheck] = useState<ReconcileResult | null>(null), [adjust, setAdjust] = useState(false)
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
          <Stat label="Charged to customers" value={inr(sum('charge'))} hint={api.sample ? 'Last 30 days of sample data' : 'All ledger entries loaded'} />
          <Stat label="Commission" value={inr(sum('commission'))} />
          <Stat label="Service and delivery income" value={inr(sum('service_income') + sum('delivery_income'))} />
          {api.sample && <Stat label="Payment fees" value={inr(-sum('gateway_fee'))} />}
          <Stat label="Refunded" value={inr(-sum('refund'))} />
          <Stat label="Owed to partners" value={inr(db.settlements.filter(s => s.status !== 'paid').reduce((t, s) => t + s.amount, 0))} />
        </div>
      )}
      <Note tone="warn">Live payments stay off until the CA and the payment provider approve the split, tax and refund set-up.{api.sample && ' Everything here is sample money.'}</Note>
      {seeAll && <Tabs tabs={[['refunds', 'Refunds', db.refunds.filter(r => r.status === 'awaiting_approval').length], ['payouts', 'Partner payouts'], ['ledger', 'Ledger'], ['reconciliation', 'Reconciliation', db.mismatches.filter(m => m.status === 'open').length], ...(api.sample ? [['invoices', 'Invoices'] as [Tab, string]] : [])]} value={tab} onChange={v => setParams({ tab: v })} />}

      {tab === 'refunds' && (
        <Card flush title="Refunds" sub={api.sample ? `Operations approve up to ${inr(db.settings.refunds.opsLimit)}; above that the owner decides. Accounts prepare.` : `A refund above ${inr(db.settings.refunds.opsLimit)} waits for the owner.`}>
          <div className="table-scroll"><table>
            <thead><tr><th>Order</th><th>Why</th><th className="num">Amount</th><th>State</th><th /></tr></thead>
            <tbody>{refunds.map(r => (
              <tr key={r.id}><td>{orderLink(r.orderId)}<span className="sub">{date(r.at)}</span></td><td>{r.reason}{r.requestedBy && <span className="sub">Asked by {r.requestedBy}{r.decidedBy && ` · decided by ${r.decidedBy}`}</span>}</td><td className="num">{inr(r.amount)}</td>
                <td><Badge tone={r.status === 'processed' ? 'good' : r.status === 'rejected' ? 'neutral' : 'warn'}>{r.status === 'awaiting_approval' ? 'Waiting' : r.status === 'processing' && api.sample ? 'Approved, to send' : cap(r.status)}</Badge></td>
                <td className="num"><span className="row wrap" style={{ justifyContent: 'flex-end' }}>
                  {r.status === 'awaiting_approval' && ((api.sample ? refundAllowed(me.role, r.amount, me.refundLimit) : me.role === 'owner') ? <><Button size="sm" variant="primary" onClick={() => decide(r.id, true)}>Approve</Button><Button size="sm" onClick={() => decide(r.id, false)}>Reject</Button></> : <span className="muted small">{api.sample && me.role === 'accounts' ? 'For operations or owner' : 'Needs the owner'}</span>)}
                  {(r.status === 'processing' || r.status === 'failed') && <Button size="sm" variant="primary" onClick={() => run(api.processRefund(r.id), api.sample ? 'Refund sent (sample)' : 'Sent to the provider again')}>{api.sample ? 'Send refund' : 'Try again'}</Button>}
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
            <tr key={s.id}><td><Link className="link" to={`/partners/${s.partnerId}`}>{l.partners.get(s.partnerId)?.name}</Link>{s.bankRef && <span className="sub">{s.bankRef}</span>}</td><td className="num">{s.orderIds.length}</td><td className="num">{inr(s.amount)}</td><td className="hide-sm">{date(s.dueAt)}</td><td><Badge tone={ST[s.status]}>{s.status === 'on_hold' && !api.sample ? 'Failed' : cap(s.status)}</Badge>{s.hold && s.status !== 'paid' && <span className="sub">{s.hold}</span>}</td>
              <td className="num">{prepare && s.status !== 'paid' && <span className="row wrap" style={{ justifyContent: 'flex-end' }}>
                <Button size="sm" onClick={() => setPay(s)}>Record paid</Button>
                <Button size="sm" variant="ghost" onClick={() => run(api.setSettlement(s.id, s.status === 'on_hold' ? (api.sample ? 'scheduled' : 'processing') : 'on_hold'), 'Saved')}>{s.status === 'on_hold' ? (api.sample ? 'Release' : 'Try again') : api.sample ? 'Hold' : 'Mark failed'}</Button>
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
      {tab === 'reconciliation' && !api.sample && (
        <Card title="Payments against the books" sub="Checks the payment provider against the ledger. Nothing posted is ever edited."
          actions={<><Button variant="primary" onClick={() => run((async () => setCheck(await api.reconcile()))())}>Check now</Button>{me.role === 'owner' && <Button onClick={() => setAdjust(true)}>Post an adjustment</Button>}</>}>
          {!check ? <Empty title="Not checked in this session" /> : !check.issues.length ? <Empty title={`${check.checked} payments checked. Nothing is out of line.`} /> : (
            <div className="table-scroll"><table><thead><tr><th>Problem</th><th>Reference</th><th>Detail</th></tr></thead>
              <tbody>{check.issues.map((x, i) => <tr key={i}><td>{cap(x.kind)}</td><td>{x.ref}</td><td>{x.detail}</td></tr>)}</tbody></table></div>
          )}
        </Card>
      )}
      {tab === 'reconciliation' && api.sample && (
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
      {adjust && <Adjustment onClose={() => setAdjust(false)} />}
    </>
  )
}

const ACCOUNTS = ['supplier_payable', 'platform_commission', 'delivery_income', 'service_income', 'marketing_expense', 'refund_expense', 'gateway_clearing', 'customer_balance']

function Adjustment({ onClose }: { onClose: () => void }) {
  const { db } = useLookups()
  const [v, setV] = useState({ orderNo: '', debit: 'platform_commission', credit: 'supplier_payable', partnerId: '', amount: '', reason: '' })
  const set = (patch: Partial<typeof v>) => setV(x => ({ ...x, ...patch }))
  const ready = v.orderNo.trim() && +v.amount > 0 && v.reason.trim().length >= 3 && v.debit !== v.credit
  const save = async () => (await run(api.postAdjustment({ ...v, partnerId: v.partnerId || undefined, amount: Math.round(+v.amount * 100) }), 'Adjustment posted')) && onClose()
  return (
    <Modal title="Post an adjustment" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!ready} onClick={save}>Post adjustment</Button></>}>
      <div className="form">
        <Field label="Order number"><input value={v.orderNo} onChange={e => set({ orderNo: e.target.value })} /></Field>
        <Field label="Amount (₹)"><input inputMode="decimal" value={v.amount} onChange={e => set({ amount: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
        <Field label="Debit"><select value={v.debit} onChange={e => set({ debit: e.target.value })}>{ACCOUNTS.map(a => <option key={a} value={a}>{cap(a)}</option>)}</select></Field>
        <Field label="Credit"><select value={v.credit} onChange={e => set({ credit: e.target.value })}>{ACCOUNTS.map(a => <option key={a} value={a}>{cap(a)}</option>)}</select></Field>
        <Field label="Service partner, if it is their money" wide><select value={v.partnerId} onChange={e => set({ partnerId: e.target.value })}><option value="">None</option>{db.partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Reason" wide><input value={v.reason} onChange={e => set({ reason: e.target.value })} /></Field>
      </div>
    </Modal>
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

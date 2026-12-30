import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MapPin, MessageCircle, Pencil, Phone, Shuffle, Undo2, XCircle } from 'lucide-react'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { NEXT, changeDifference, orderTotal, resolvePrice } from '../data/rules'
import type { Order, OrderStatus, SubOrder } from '../data/types'
import { cap, dateTime, inr, when } from '../lib/format'
import { Badge, Button, Card, Countdown, Empty, Facts, Field, FULFIL, Modal, Note, ORDER_STATUS, PageHeader, StatusBadge, ask, run } from '../ui/kit'
import { productName, useLookups, type Lookups } from './common'

const STEP: Partial<Record<OrderStatus, string>> = { awaiting_payment: 'Confirm stock and reserve', in_progress: 'Mark in progress', out_for_delivery: 'Mark out for delivery', ready: 'Mark ready', fulfilled: 'Mark delivered / fitted', completed: 'Complete order' }

export default function OrderDetail() {
  const l = useLookups(), { db } = l, me = useMe()!
  const o = l.orders.get(useParams().id ?? '')
  const [dialog, setDialog] = useState<'modify' | 'refund' | 'location' | null>(null)
  const [move, setMove] = useState<SubOrder | null>(null)
  if (!o) return <Card><Empty title="Order not found" hint="It may belong to sample data that has been reset." /><p style={{ textAlign: 'center' }}><Link className="link" to="/orders">Back to orders</Link></p></Card>
  const act = can(me.role, 'orders.act'), c = l.customers.get(o.customerId)!
  const money = db.ledger.filter(e => e.orderId === o.id), refunds = db.refunds.filter(r => r.orderId === o.id)
  const tasks = db.tasks.filter(t => t.orderId === o.id), job = db.jobs.find(j => j.orderId === o.id), tickets = db.tickets.filter(t => t.orderId === o.id)
  const steps = NEXT[o.status].filter(s => STEP[s])
  const changeable = ['awaiting_confirmation', 'awaiting_payment', 'confirmed', 'in_progress'].includes(o.status)
  const maps = o.location ? `https://www.google.com/maps?q=${o.location.lat},${o.location.lng}` : null

  const reason = async (title: string, confirm: string, danger = false) => ask({ title, confirm, danger, reason: 'Reason' })
  const cancel = async () => {
    const paid = money.some(e => e.type === 'charge')
    const r = await ask({ title: `Cancel ${o.no}`, confirm: 'Cancel order', danger: true, reason: 'Reason', body: <p>{paid ? 'The customer has paid. A refund request is created for approval.' : 'No money has been taken.'} Reserved stock is released.</p> })
    if (r) run(api.cancelOrder(o.id, r), `${o.no} cancelled`)
  }
  const decide = async (approve: boolean) => {
    const r = await reason(`${approve ? 'Approve' : 'Decline'} the request to ${o.request!.kind}`, approve ? 'Approve request' : 'Decline request', !approve)
    if (r) run(api.decideRequest(o.id, approve, r), approve ? 'Request approved' : 'Request declined')
  }

  return (
    <>
      <Link className="row muted" to="/orders"><ArrowLeft size={15} />Orders</Link>
      <PageHeader title={o.no} sub={<span className="row wrap"><StatusBadge s={o.status} />{o.sameDay && <Badge tone="brand">Same day</Badge>}<Badge>{FULFIL[o.fulfilment]}</Badge><span>Placed {when(o.createdAt)} by {o.source === 'app' ? 'app' : o.source === 'web' ? 'website' : 'walk-in'}</span>{o.deadlineAt && <Countdown due={o.deadlineAt} />}</span>}
        actions={act && (
          <>
            {changeable && <Button icon={<Pencil size={15} />} onClick={() => setDialog('modify')}>Modify order</Button>}
            {NEXT[o.status].includes('cancelled') && <Button variant="danger" icon={<XCircle size={15} />} onClick={cancel}>Cancel order</Button>}
            {steps.map(s => <Button key={s} variant="primary" onClick={() => run(api.advanceOrder(o.id, s), `${o.no}: ${ORDER_STATUS[s][0]}`)}>{STEP[s]}</Button>)}
          </>
        )} />

      {o.request?.status === 'open' && (
        <Note tone="warn">
          <strong>The customer asks to {o.request.kind}.</strong> “{o.request.note}”
          {(o.request.kind === 'replace' || o.request.kind === 'return') && <div>No charge. If the size changes, only the price difference is paid.</div>}
          {act && <div className="row" style={{ marginTop: 8 }}><Button size="sm" variant="primary" onClick={() => decide(true)}>Approve</Button><Button size="sm" onClick={() => decide(false)}>Decline</Button></div>}
        </Note>
      )}
      {o.status === 'awaiting_payment' && <Note>Waiting for the customer to pay. Only the payment provider can mark an order paid. {act && <button type="button" className="link" onClick={() => run(api.simulatePayment(o.id), 'Provider confirmation received (sample)')}>Sample data only: simulate the provider’s confirmation</button>}</Note>}

      <div className="split">
        <div className="stack">
          <Card title="Items and price snapshot" sub="Frozen when the order was accepted" flush>
            <div className="table-scroll"><table>
              <thead><tr><th>Item</th><th className="num">Qty</th><th className="num hide-sm">M.R.P.</th><th className="num">Price</th><th className="num hide-sm">Partner net</th><th className="num">Line total</th></tr></thead>
              <tbody>{o.lines.map((x, i) => (
                <tr key={i}><td><strong>{productName(l.products.get(x.productId), l)}</strong><span className="sub">{l.products.get(x.productId)?.sku} · {cap(l.products.get(x.productId)?.condition ?? '')}</span></td>
                  <td className="num">{x.qty}</td><td className="num strike hide-sm">{inr(x.mrp)}</td><td className="num">{inr(x.unit)}<span className="sub">{x.mrp > x.unit ? `${Math.round(((x.mrp - x.unit) / x.mrp) * 100)}% off` : 'At M.R.P.'}</span></td>
                  <td className="num hide-sm">{inr(x.net)}<span className="sub">+{inr(x.unit - x.net)}</span></td><td className="num">{inr(x.unit * x.qty)}</td></tr>
              ))}</tbody>
              <tfoot>
                {([['Pickup and drop', o.fees.pickup], ['Delivery', o.fees.delivery], ['Services', o.fees.services], ['Discount', -o.discount]] as [string, number][]).filter(f => f[1]).map(([k, v]) => <tr key={k}><td colSpan={5}>{k}</td><td className="num">{inr(v)}</td></tr>)}
                <tr><td colSpan={5}><strong>Customer total</strong></td><td className="num"><strong>{inr(orderTotal(o))}</strong></td></tr>
              </tfoot>
            </table></div>
          </Card>

          <Card title="Service partner">
            {o.subOrders.map(s => {
              const p = l.partners.get(s.partnerId)!
              return (
                <div key={s.id} className="stack">
                  <Facts items={[
                    ['Sub-order', s.id], ['Business (staff only)', <Link className="link" to={`/partners/${p.id}`}>{p.name}</Link>], ['Contact', <a href={`tel:${p.phone.replaceAll(' ', '')}`} className="link">{p.phone}</a>],
                    ['Answer', s.accepted === null ? <Badge tone="warn">Not yet</Badge> : s.accepted ? <Badge tone="good">Accepted</Badge> : <Badge tone="bad">Rejected</Badge>],
                    ['Tyre invoice', s.invoiceNo ? `${s.invoiceNo} (from partner)` : 'Not uploaded yet'],
                    ['Customer sees', `Service partner · ${p.phone}`],
                  ]} />
                  {act && changeable && (
                    <div className="row wrap">
                      {['awaiting_confirmation', 'awaiting_payment'].includes(o.status) && <Button size="sm" variant="danger" onClick={async () => { const r = await reason('Partner cannot supply this order', 'Record rejection', true); if (r) run(api.rejectSubOrder(o.id, s.id, r), 'Rejection recorded') }}>Partner cannot supply</Button>}
                      <Button size="sm" icon={<Shuffle size={14} />} onClick={() => setMove(s)}>Move to another partner</Button>
                    </div>
                  )}
                </div>
              )
            })}
          </Card>

          <Card title="Money" sub="Ledger entries for this order" actions={can(me.role, 'refund.request') && money.some(e => e.type === 'charge') && <Button size="sm" icon={<Undo2 size={14} />} onClick={() => setDialog('refund')}>Request refund</Button>} flush>
            <div className="table-scroll"><table><tbody>
              {money.map(e => <tr key={e.id}><td>{cap(e.type)}<span className="sub">{e.note}</span></td><td className="muted hide-sm">{dateTime(e.at)}</td><td className="num">{inr(e.amount)}</td></tr>)}
              {refunds.map(r => <tr key={r.id}><td><Badge tone={r.status === 'processed' ? 'good' : r.status === 'rejected' ? 'neutral' : 'warn'}>Refund {r.status.replace('_', ' ')}</Badge><span className="sub">{r.reason} · asked by {r.requestedBy}</span></td><td className="muted hide-sm">{dateTime(r.at)}</td><td className="num">{inr(r.amount)}</td></tr>)}
            </tbody></table></div>
            {!money.length && <Empty title="No money taken yet" />}
          </Card>
        </div>

        <div className="stack">
          <Card title="Customer">
            <div className="stack">
              <Facts items={[['Name', can(me.role, 'customers.view') ? <Link className="link" to={`/customers?customer=${c.id}`}>{c.name}</Link> : c.name], ['Phone', c.phone], ['Address', o.address], ['Promised by', when(o.promisedAt)], ['Vehicle', c.vehicles.map(v => `${v.model} ${v.year} · ${v.reg}`).join(', ')]]} />
              <div className="row wrap">
                <a className="btn sm" href={`tel:${c.phone.replaceAll(' ', '')}`}><Phone size={14} />Call</a>
                {c.consent.whatsapp && <a className="btn sm" target="_blank" rel="noreferrer" href={`https://wa.me/${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Tyre It: about your order ${o.no}`)}`}><MessageCircle size={14} />WhatsApp</a>}
                {maps && <a className="btn sm" target="_blank" rel="noreferrer" href={maps}><MapPin size={14} />Open shared location</a>}
                {act && <Button size="sm" onClick={() => setDialog('location')}>{maps ? 'Replace location' : 'Add WhatsApp location'}</Button>}
              </div>
              {!c.consent.whatsapp && <span className="muted small">No WhatsApp consent on record.</span>}
            </div>
          </Card>
          <Card title="Delivery and workshop">
            {tasks.map(t => <div key={t.id} className="check-row"><span className="grow">{cap(t.type)}<span className="sub">{l.drivers.get(t.driverId ?? '')?.name ?? 'No driver'} · {t.km} km</span></span><Link className="link small" to={`/logistics?q=${o.no}`}>{cap(t.status)}</Link></div>)}
            {job && <div className="check-row"><span className="grow">Bay {job.bay}, {when(job.start)}<span className="sub">{l.staff.get(job.techId)?.name}</span></span><Badge>{cap(job.status)}</Badge></div>}
            {tickets.map(t => <div key={t.id} className="check-row"><span className="grow">{t.no}: {t.subject}</span><Link className="link small" to={`/customers?ticket=${t.id}`}>{cap(t.status)}</Link></div>)}
            {!tasks.length && !job && !tickets.length && <Empty title="Nothing scheduled" />}
          </Card>
          <Card title="Timeline" actions={act && <Button size="sm" variant="ghost" onClick={async () => { const n = await ask({ title: 'Add a note', confirm: 'Add note', reason: 'Note' }); if (n) run(api.addOrderNote(o.id, n), 'Note added') }}>Add note</Button>}>
            <ul className="timeline">{[...o.timeline].reverse().map((t, i) => <li key={i}>{t.label}<small>{when(t.at)} · {t.by}</small></li>)}</ul>
          </Card>
        </div>
      </div>

      {dialog === 'modify' && <ModifyDialog o={o} l={l} onClose={() => setDialog(null)} />}
      {dialog === 'refund' && <RefundDialog o={o} onClose={() => setDialog(null)} />}
      {dialog === 'location' && <LocationDialog o={o} onClose={() => setDialog(null)} />}
      {move && <MoveDialog o={o} l={l} sub={move} onClose={() => setMove(null)} />}
    </>
  )
}

function ModifyDialog({ o, l, onClose }: { o: Order; l: Lookups; onClose: () => void }) {
  const line = o.lines[0], current = l.products.get(line.productId)!, partnerId = l.offers.get(line.offerId)!.partnerId
  const [pid, setPid] = useState(line.productId), [qty, setQty] = useState(line.qty), [reason, setReason] = useState('')
  const choices = l.db.offers.filter(f => f.partnerId === partnerId).map(f => l.products.get(f.productId)!).filter(p => p.active && p.brandId === current.brandId && p.kind === current.kind && p.segment === current.segment)
  const next = l.products.get(pid)!, offer = l.db.offers.find(f => f.productId === pid && f.partnerId === partnerId)!
  const sizeChanged = next.size !== current.size
  const unit = sizeChanged ? resolvePrice(next, offer, l.db.rules, l.db.settings).price : line.unit
  const d = changeDifference(line.unit, unit, Math.min(qty, line.qty), sizeChanged)
  const delta = d.toPay - d.toRefund + (qty - line.qty) * unit
  return (
    <Modal title={`Modify ${o.no}`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={reason.trim().length < 3 || (pid === line.productId && qty === line.qty)} onClick={async () => (await run(api.modifyOrder(o.id, { productId: pid, qty, reason }), 'Order changed')) && onClose()}>Save change</Button></>}>
      <div className="form">
        <Field label="Product" wide><select value={pid} onChange={e => setPid(e.target.value)}>{choices.map(p => <option key={p.id} value={p.id}>{productName(p, l)}</option>)}</select></Field>
        <Field label="Quantity"><input type="number" min={1} max={12} value={qty} onChange={e => setQty(+e.target.value)} /></Field>
        <Field label="Reason" wide><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Customer asked on the phone" /></Field>
      </div>
      <Note tone={delta > 0 ? 'warn' : 'info'}>
        <strong>{delta > 0 ? `Customer pays ${inr(delta)} more.` : delta < 0 ? `${inr(-delta)} goes back to the customer.` : 'No price change.'}</strong>
        <div>No fee for changing. A different size is charged or refunded only for the price difference.</div>
      </Note>
    </Modal>
  )
}

function RefundDialog({ o, onClose }: { o: Order; onClose: () => void }) {
  const [amount, setAmount] = useState(''), [reason, setReason] = useState('')
  return (
    <Modal title={`Refund for ${o.no}`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!(+amount > 0) || reason.trim().length < 3} onClick={async () => (await run(api.requestRefund(o.id, Math.round(+amount * 100), reason), 'Refund sent for approval')) && onClose()}>Send for approval</Button></>}>
      <Field label="Amount in rupees" hint={`Order total ${inr(orderTotal(o))}`}><input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
      <Field label="Reason"><textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} /></Field>
    </Modal>
  )
}

function LocationDialog({ o, onClose }: { o: Order; onClose: () => void }) {
  const [text, setText] = useState('')
  return (
    <Modal title="Add a WhatsApp location" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!text.trim()} onClick={async () => (await run(api.setOrderLocation(o.id, text), 'Location attached')) && onClose()}>Attach location</Button></>}>
      <Field label="Paste the location message or Maps link" hint="For example https://maps.google.com/?q=25.4484,78.5685"><textarea rows={3} value={text} onChange={e => setText(e.target.value)} /></Field>
    </Modal>
  )
}

function MoveDialog({ o, l, sub, onClose }: { o: Order; l: Lookups; sub: SubOrder; onClose: () => void }) {
  const line = o.lines[0], p = l.products.get(line.productId)!, brand = l.brands.get(p.brandId)!
  const options = l.db.partners.filter(x => x.id !== sub.partnerId && x.status === 'active' && x.brandIds.includes(p.brandId))
  const [to, setTo] = useState(options[0]?.id ?? ''), [quote, setQuote] = useState(''), [reason, setReason] = useState(''), [ok, setOk] = useState(false)
  const f = l.db.offers.find(x => x.productId === p.id && x.partnerId === to)
  const net = quote ? Math.round(+quote * 100) : f?.net
  return (
    <Modal title={`Move ${o.no} to another partner`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!to || !ok || reason.trim().length < 3 || !net} onClick={async () => (await run(api.rerouteSubOrder(o.id, sub.id, to, { reason, customerApproved: ok, quotedNet: quote ? net : undefined }), 'Order moved')) && onClose()}>Move order</Button></>}>
      {brand.locked && <Note tone="warn">{brand.name} orders are locked to their partner. Only the owner can move one.</Note>}
      {!options.length ? <Empty title="No other active partner carries this brand" hint="Add one in Service partners." /> : (
        <>
          <div className="form">
            <Field label="Send to" wide><select value={to} onChange={e => { setTo(e.target.value); setQuote('') }}>{options.map(x => { const y = l.db.offers.find(z => z.productId === p.id && z.partnerId === x.id); return <option key={x.id} value={x.id}>{x.name} · {x.role} · {y ? `${y.qty - y.reserved - y.quarantined} free at ${inr(y.net)}` : 'ask for a quote'}</option> })}</select></Field>
            <Field label="Quoted net per tyre (₹)" hint={f ? `Listed ${inr(f.net)}. Leave empty to use it.` : 'Needed: no listing yet.'}><input inputMode="decimal" value={quote} onChange={e => setQuote(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
            <Field label="Reason" wide><input value={reason} onChange={e => setReason(e.target.value)} /></Field>
          </div>
          {net && <Note tone={line.unit - net < 0 ? 'bad' : 'info'}>Commission per tyre changes from {inr(line.unit - line.net)} to <strong>{inr((l.db.ledger.some(e => e.orderId === o.id && e.type === 'charge') || !f ? line.unit : resolvePrice(p, { ...f, net }, l.db.rules, l.db.settings).price) - net)}</strong>.</Note>}
          <label className="row"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} />The customer has approved the change of seller and any new price.</label>
        </>
      )}
    </Modal>
  )
}

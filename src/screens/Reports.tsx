import { useMemo, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { api, useDb, useMe } from '../data'
import { can } from '../data/roles'
import { isPaid, orderTotal } from '../data/rules'
import type { Db, Order } from '../data/types'
import { cap, date, dayInput, dayStart, exportCsv, exportPdf, inr, type Cell } from '../lib/format'
import { Button, Card, Empty, Field, PageHeader, toast } from '../ui/kit'
import { DAY, sinceDays } from './common'

type Report = { id: string; name: string; about: string; money?: boolean; head: string[]; rows: (db: Db, orders: Order[], from: number, to: number) => Cell[][] }
const rs = (p: number) => Math.round(p) / 100
const group = <X,>(list: X[], key: (x: X) => string) => list.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map<string, X[]>())
const sum = <X,>(l: X[], f: (x: X) => number) => l.reduce((t, x) => t + f(x), 0)
/** -1 means the server does not measure it yet. */
const got = (n: number) => (n < 0 ? '' : n)

export const REPORTS: Report[] = [
  { id: 'sku', name: 'Sales by product and brand', about: 'Units, sales and commission for each SKU in paid orders.', head: ['SKU', 'Brand', 'Product', 'Units', 'Sales (₹)', 'Commission (₹)'],
    rows: (db, orders) => {
      const lines = orders.filter(isPaid).flatMap(o => o.lines)
      return [...group(lines, x => x.productId)].map(([id, l]) => { const p = db.products.find(x => x.id === id); return [p?.sku ?? id, db.brands.find(b => b.id === p?.brandId)?.name ?? '', p ? `${p.name} ${p.size}` : '', sum(l, x => x.qty), rs(sum(l, x => x.qty * x.unit)), rs(sum(l, x => x.qty * (x.unit - x.net)))] as Cell[] }).sort((a, b) => Number(b[4]) - Number(a[4]))
    } },
  { id: 'partner', name: 'Service partner reliability', about: 'Orders, completions, cancellations and scores by partner.', head: ['Partner', 'Orders', 'Completed', 'Cancelled', 'Acceptance %', 'Confirm (min)', 'On time %', ...(api.sample ? ['Stock accuracy %'] : [])],
    rows: (db, orders) => db.partners.filter(p => p.status === 'active').map(p => { const l = orders.filter(o => o.subOrders.some(s => s.partnerId === p.id)); return [p.name, l.length, l.filter(o => o.status === 'completed').length, l.filter(o => ['cancelled', 'expired'].includes(o.status)).length, got(p.score.acceptance), got(p.score.confirmMins), got(p.score.onTime), ...(api.sample ? [got(p.score.stockAccuracy)] : [])] }) },
  { id: 'profit', name: 'Order profit', about: 'What each paid order leaves for the platform, before staff, driver and marketing cost.', money: true, head: ['Order', 'Date', 'Customer total (₹)', 'Commission (₹)', 'Services (₹)', 'Delivery (₹)', 'Payment fee (₹)', 'Contribution (₹)'],
    rows: (db, orders) => orders.filter(isPaid).map(o => { const e = (t: string) => sum(db.ledger.filter(x => x.orderId === o.id && x.type === t), x => x.amount); const [c, s, d, f] = ['commission', 'service_income', 'delivery_income', 'gateway_fee'].map(e); return [o.no, date(o.createdAt), rs(orderTotal(o)), rs(c), rs(s), rs(d), rs(-f), rs(c + s + d + f)] }) },
  { id: 'finance', name: 'Finance by day', about: 'Charges, partner payable, income, fees and refunds each day.', money: true, head: ['Day', 'Charged (₹)', 'Partner net (₹)', 'Commission (₹)', 'Services (₹)', 'Delivery (₹)', 'Fees (₹)', 'Refunds (₹)'],
    rows: (db, _o, from, to) => [...group(db.ledger.filter(e => e.at >= from && e.at < to).sort((a, b) => a.at - b.at), e => date(e.at))].map(([day, l]) => [day, ...['charge', 'partner_net', 'commission', 'service_income', 'delivery_income', 'gateway_fee', 'refund'].map(t => rs(Math.abs(sum(l.filter(e => e.type === t), e => e.amount))))]) },
  { id: 'delivery', name: 'Deliveries and pickups', about: 'Every task with driver, distance and outcome.', head: ['Order', 'Task', 'Driver', 'Area', 'Km', 'Status', 'Failure reason'],
    rows: (db, orders) => db.tasks.filter(t => orders.some(o => o.id === t.orderId)).map(t => [orders.find(o => o.id === t.orderId)!.no, cap(t.type), db.drivers.find(d => d.id === t.driverId)?.name ?? '—', db.localities.find(x => x.id === t.localityId)?.name ?? t.to, got(t.km), cap(t.status), t.failReason ?? '']) },
  { id: 'workshop', name: 'Workshop visits', about: 'Offered, approved and completed work, and free fitting given.', head: ['Day', 'Vehicle', 'Technician', 'Status', 'Services offered', 'Approved', 'Paid (₹)', 'Free tyres fitted'],
    rows: (db, _o, from, to) => db.jobs.filter(j => j.start >= from && j.start < to).map(j => [date(j.start), j.vehicle.reg, j.technicianName ?? db.staff.find(s => s.id === j.techId)?.name ?? '', cap(j.status), j.services.length, j.services.filter(s => s.approved).length, rs(sum(j.services.filter(s => s.approved && !s.free), s => s.price * s.qty)), sum(j.services.filter(s => s.free), s => s.qty)]) },
  { id: 'support', name: 'Customer support', about: 'Tickets by category, priority and state. No personal details.', head: ['Ticket', 'Opened', 'Category', 'Priority', 'State', 'Within time limit'],
    rows: (db, _o, from, to) => db.tickets.filter(t => t.createdAt >= from && t.createdAt < to).map(t => [t.no, date(t.createdAt), t.category, cap(t.priority), cap(t.status), t.status === 'closed' ? 'Yes' : t.dueAt === null ? '' : t.dueAt > Date.now() ? 'Yes' : 'No']) },
]

export default function Reports() {
  const db = useDb(), me = useMe()!
  const list = REPORTS.filter(r => !r.money || can(me.role, 'finance.prepare') || me.role === 'owner')
  const [id, setId] = useState(list[0].id)
  const [from, setFrom] = useState(dayInput(sinceDays(30))), [to, setTo] = useState(dayInput(Date.now()))
  const report = list.find(r => r.id === id)!
  const rows = useMemo(() => {
    const a = dayStart(from), b = dayStart(to) + DAY
    return report.rows(db, db.orders.filter(o => o.createdAt >= a && o.createdAt < b), a, b)
  }, [db, id, from, to])
  const name = `tyreit-${report.id}-${from}-to-${to}`
  const range = `${date(dayStart(from))} to ${date(dayStart(to))} · ${rows.length} rows${api.sample ? ' · sample data' : ''}`
  return (
    <>
      <PageHeader title="Reports" sub="Pick a report and dates, then download it." />
      <div className="split">
        <Card title={report.name} sub={range} flush actions={<span className="row wrap" style={{ paddingRight: 16 }}>
          <Button icon={<Download size={15} />} disabled={!rows.length} onClick={() => { exportCsv(name, report.head, rows); toast('CSV downloaded') }}>CSV</Button>
          <Button variant="primary" icon={<FileText size={15} />} disabled={!rows.length} onClick={() => exportPdf(name, report.name, range, report.head, rows).then(() => toast('PDF downloaded'), () => toast('The PDF could not be made. Try CSV.', true))}>PDF</Button>
        </span>}>
          <div className="table-scroll" style={{ maxHeight: '60vh' }}><table>
            <thead><tr>{report.head.map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 100).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'number' ? 'num' : ''}>{typeof c === 'number' && report.head[j].includes('₹') ? inr(c * 100) : c}</td>)}</tr>)}</tbody>
          </table></div>
          {!rows.length && <Empty title="No data in these dates" />}
          {rows.length > 100 && <p className="muted small" style={{ padding: 12 }}>Showing 100 of {rows.length}. The download has all of them.</p>}
        </Card>
        <Card title="Choose">
          <div className="form">
            <Field label="From"><input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} /></Field>
            <Field label="To"><input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} /></Field>
          </div>
          <div style={{ marginTop: 12 }}>{list.map(r => <label key={r.id} className="check-row"><input type="radio" name="report" checked={r.id === id} onChange={() => setId(r.id)} /><span>{r.name}<span className="sub">{r.about}</span></span></label>)}</div>
        </Card>
      </div>
    </>
  )
}

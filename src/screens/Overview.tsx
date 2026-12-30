import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Clock, IndianRupee, PackageCheck, Truck, Undo2, Wrench, ClipboardList } from 'lucide-react'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { isPaid, SEGMENT_NAME } from '../data/rules'
import type { Segment } from '../data/types'
import { ago, date, inr, inrShort, isToday } from '../lib/format'
import { Card, Countdown, Empty, PageHeader, Stat, Tabs } from '../ui/kit'
import { Columns, HBars, Meter } from '../ui/charts'
import { DAY, sinceDays, useLookups } from './common'

export default function Overview() {
  const l = useLookups(), { db } = l, me = useMe()!, go = useNavigate()
  const [range, setRange] = useState<'1' | '7' | '30'>('7')
  const orderLink = can(me.role, 'orders.view')

  const m = useMemo(() => {
    const from = sinceDays(+range)
    const orders = db.orders.filter(o => o.createdAt >= from)
    const paid = orders.filter(o => isPaid(o))
    const ledger = db.ledger.filter(e => e.at >= from)
    const sum = (type: string) => ledger.filter(e => e.type === type).reduce((t, e) => t + e.amount, 0)
    const settledOrders = new Set(db.settlements.filter(s => s.status === 'paid').flatMap(s => s.orderIds))
    // Operations cannot read the ledger on the server, so the order lines answer for them.
    const commission = db.ledger.length ? sum('commission') : paid.reduce((t, o) => t + o.lines.reduce((a, x) => a + (x.unit - x.net) * x.qty, 0), 0)
    const days = Array.from({ length: 14 }, (_, i) => {
      const start = sinceDays(14 - i), list = db.orders.filter(o => o.createdAt >= start && o.createdAt < start + DAY)
      return { label: date(start), orders: list.length, sales: list.filter(isPaid).reduce((t, o) => t + o.lines.reduce((a, x) => a + x.unit * x.qty, 0), 0) }
    })
    const brandSales = new Map<string, number>(), segment = new Map<Segment, number>()
    for (const o of paid) for (const x of o.lines) {
      const p = l.products.get(x.productId)
      if (!p) continue
      brandSales.set(p.brandId, (brandSales.get(p.brandId) ?? 0) + x.unit * x.qty)
      segment.set(p.segment, (segment.get(p.segment) ?? 0) + x.qty)
    }
    const all = db.orders.filter(o => o.createdAt >= sinceDays(30))
    const allPaid = all.filter(isPaid)
    const perCustomer = new Map<string, number>()
    for (const o of allPaid) perCustomer.set(o.customerId, (perCustomer.get(o.customerId) ?? 0) + 1)
    const active = db.partners.filter(p => p.status === 'active' && p.role === 'primary')
    // A score of -1 means it is not measured yet.
    const avg = (f: (p: (typeof active)[number]) => number) => { const v = active.map(f).filter(n => n >= 0); return v.length ? Math.round(v.reduce((t, n) => t + n, 0) / v.length) : -1 }
    const contribution = db.ledger.filter(e => e.at >= sinceDays(30) && ['commission', 'service_income', 'delivery_income', 'gateway_fee'].includes(e.type)).reduce((t, e) => t + e.amount, 0)
    return {
      orders, paid,
      gmv: paid.reduce((t, o) => t + o.lines.reduce((a, x) => a + x.unit * x.qty, 0), 0),
      completed: orders.filter(o => o.status === 'completed').length,
      commission,
      settled: ledger.filter(e => e.type === 'commission' && settledOrders.has(e.orderId)).reduce((t, e) => t + e.amount, 0),
      refunds: db.ledger.length ? -sum('refund') : db.refunds.filter(r => r.status === 'processed' && r.at >= from).reduce((t, r) => t + r.amount, 0),
      visits: db.jobs.filter(j => j.status === 'completed' && j.start >= from).length,
      days,
      brands: [...brandSales].map(([id, value]) => ({ label: l.brands.get(id)?.name ?? id, value, key: id })).sort((a, b) => b.value - a.value),
      segments: [...segment].map(([k, value]) => ({ label: SEGMENT_NAME[k], value })).sort((a, b) => b.value - a.value),
      funnel: [
        ['Placed', orders.length], ['Stock confirmed', orders.filter(o => !['awaiting_confirmation'].includes(o.status) && !(o.status === 'cancelled' && !o.payment.paidAt)).length],
        ['Paid', orders.filter(o => o.payment.paidAt).length], ['Fitted or delivered', orders.filter(o => ['fulfilled', 'completed'].includes(o.status)).length], ['Completed', orders.filter(o => o.status === 'completed').length],
      ].map(([label, value]) => ({ label: label as string, value: value as number })),
      kpis: {
        confirm: avg(p => p.score.confirmMins), acceptance: avg(p => p.score.acceptance), accuracy: avg(p => p.score.stockAccuracy),
        refundRate: allPaid.length ? Math.round((all.filter(o => o.payment.status === 'refunded').length / allPaid.length) * 1000) / 10 : 0,
        attach: allPaid.length ? Math.round((allPaid.filter(o => o.fees.services > 0).length / allPaid.length) * 100) : 0,
        repeat: perCustomer.size ? Math.round(([...perCustomer.values()].filter(n => n > 1).length / perCustomer.size) * 100) : 0,
        perOrder: allPaid.length ? Math.round(contribution / allPaid.length) : 0,
      },
    }
  }, [db, range])

  const pending = db.orders.filter(o => o.status === 'awaiting_confirmation')
  const unfulfilled = db.tasks.filter(t => t.status !== 'completed')
  const urgency = { critical: 0, high: 1, normal: 2 }
  const open = db.exceptions.filter(e => e.status === 'open').sort((a, b) => urgency[a.severity] - urgency[b.severity] || a.dueAt - b.dueAt)
  const late = open.filter(e => e.dueAt < Date.now()).length
  const sameDay = db.orders.filter(o => o.sameDay && ['confirmed', 'in_progress', 'out_for_delivery', 'ready'].includes(o.status) && isToday(o.promisedAt)).sort((a, b) => a.promisedAt - b.promisedAt)
  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening'
  const k = m.kpis

  return (
    <>
      <PageHeader title={`${hello}, ${me.name.split(' ')[0]}`} sub={open.length ? `${open.length} things need attention${late ? `, ${late} past their time limit` : ''}.` : 'Nothing is waiting on you.'}
        actions={<Tabs tabs={[['1', 'Today'], ['7', '7 days'], ['30', '30 days']]} value={range} onChange={setRange} />} />
      <div className="stats">
        <Stat label="Orders today" value={db.orders.filter(o => isToday(o.createdAt)).length} hint={`${m.orders.length} in this range`} icon={<ClipboardList size={14} />} to={orderLink ? '/orders' : undefined} />
        <Stat label="Waiting for partner" value={pending.length} hint="Need stock confirmation" tone={pending.length ? 'warn' : undefined} icon={<Clock size={14} />} to={orderLink ? '/orders?status=awaiting_confirmation' : undefined} />
        <Stat label="Open delivery tasks" value={unfulfilled.length} hint={`${unfulfilled.filter(t => t.status === 'open').length} without a driver`} icon={<Truck size={14} />} to={can(me.role, 'logistics') ? '/logistics' : undefined} />
        <Stat label="Completed sales" value={m.completed} hint="In this range" icon={<PackageCheck size={14} />} to={orderLink ? '/orders?status=completed' : undefined} />
        <Stat label="Tyre sales (GMV)" value={inrShort(m.gmv)} hint="Partner revenue, not ours" icon={<IndianRupee size={14} />} />
        <Stat label="Commission earned" value={inrShort(m.commission)} hint={`${inrShort(m.settled)} settled`} icon={<IndianRupee size={14} />} to={can(me.role, 'finance.view') ? '/finance' : undefined} />
        <Stat label="Refunds" value={inrShort(m.refunds)} hint={`${db.refunds.filter(r => r.status === 'awaiting_approval').length} waiting for approval`} icon={<Undo2 size={14} />} to={can(me.role, 'finance.view') ? '/finance?tab=refunds' : undefined} />
        <Stat label="Service visits" value={m.visits} hint="Jobs signed off" icon={<Wrench size={14} />} to={can(me.role, 'workshop') ? '/workshop' : undefined} />
      </div>

      <div className="split">
        <Card title="Needs attention" sub="Most urgent first, then soonest time limit" actions={orderLink && <Link className="link" to="/exceptions">All {open.length}</Link>} flush>
          <div className="table-scroll"><table><tbody>
            {open.slice(0, 6).map(e => (
              <tr key={e.id} className={orderLink ? 'click' : ''} tabIndex={orderLink ? 0 : undefined} onClick={() => orderLink && go(e.link)} onKeyDown={x => x.key === 'Enter' && orderLink && go(e.link)}>
                <td style={{ width: 20 }}><i className={e.severity} style={{ display: 'block', margin: 0 }} /></td>
                <td><strong>{e.title}</strong><span className="sub">{e.detail}</span></td>
                <td className="hide-sm muted">{ago(e.openedAt)}</td>
                <td className="num"><Countdown due={e.dueAt} /></td>
              </tr>
            ))}
          </tbody></table></div>
          {!open.length && <Empty title="All clear" />}
        </Card>
        <Card title="Same-day promises" sub={`At least ${db.settings.sameDay.bufferMin} minutes after payment`}>
          {sameDay.length ? <ul>{sameDay.slice(0, 7).map(o => (
            <li key={o.id} className="check-row"><AlertTriangle size={14} opacity={o.promisedAt < Date.now() ? 1 : 0} color="var(--red)" />
              <span className="grow">{orderLink ? <Link className="link" to={`/orders/${o.id}`}>{o.no}</Link> : o.no}<span className="sub">{l.localities.get(o.localityId)?.name}</span></span>
              <Countdown due={o.promisedAt} />
            </li>))}</ul> : <Empty title="No same-day orders open" />}
        </Card>
      </div>

      <div className="two">
        <Card title="Orders per day" sub="Last 14 days"><Columns label="Orders per day" data={m.days.map(d => ({ label: d.label, value: d.orders }))} format={v => String(Math.round(v))} /></Card>
        <Card title="Paid tyre sales per day" sub="Last 14 days"><Columns label="Paid tyre sales per day" data={m.days.map(d => ({ label: d.label, value: d.sales }))} format={inrShort} /></Card>
      </div>
      <div className="three">
        <Card title="Sales by brand" sub="Paid tyre value"><HBars data={m.brands} format={inrShort} onPick={b => orderLink && go(`/orders?brand=${b}`)} />{!m.brands.length && <Empty title="No paid orders in this range" />}</Card>
        <Card title="Tyres and tubes by segment" sub="Units in paid orders"><HBars data={m.segments} format={String} />{!m.segments.length && <Empty title="No paid orders in this range" />}</Card>
        <Card title="Order funnel" sub="Where orders stop"><HBars data={m.funnel} format={String} /></Card>
      </div>

      <Card title="Health targets" sub="Last 30 days. The black mark is the target; change targets with the owner.">
        <div className="stats">
          {([
            ['Partner confirmation time', `${k.confirm} min`, k.confirm, db.settings.sla.confirmMin, true],
            ['Partner acceptance', `${k.acceptance}%`, k.acceptance, 95, false],
            ['Stock accuracy', `${k.accuracy}%`, k.accuracy, 97, false],
            ['Refund rate', `${k.refundRate}%`, k.refundRate, 3, true],
            ['Service attach rate', `${k.attach}%`, k.attach, 35, false],
            ['Repeat customers', `${k.repeat}%`, k.repeat, 20, false],
          ] as [string, string, number, number, boolean][]).filter(([label]) => api.sample || label !== 'Stock accuracy').map(([label, shown, v, target, low]) => (
            <div key={label}><span className="stat-label">{label}</span><strong style={{ fontSize: 20 }}>{v < 0 ? 'Not measured' : shown}</strong>{v >= 0 && <Meter value={v} target={target} lowerIsBetter={low} />}<small className="muted">Target {low ? 'at most' : 'at least'} {target}{label.includes('time') ? ' min' : '%'}</small></div>
          ))}
          <div><span className="stat-label">Contribution per paid order</span><strong style={{ fontSize: 20 }}>{inr(k.perOrder)}</strong><small className="sub">Before driver, staff and marketing cost</small></div>
        </div>
      </Card>
    </>
  )
}

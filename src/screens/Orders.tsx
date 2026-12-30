import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { orderTotal } from '../data/rules'
import { cap, inr, when } from '../lib/format'
import { Badge, Button, Card, Countdown, FULFIL, ORDER_STATUS, PageHeader, StatusBadge, run, toast } from '../ui/kit'
import { DataTable } from '../ui/table'
import { orderItems, useLookups } from './common'

export default function Orders() {
  const l = useLookups(), { db } = l, me = useMe()!, go = useNavigate()
  const rows = useMemo(() => [...db.orders].sort((a, b) => b.createdAt - a.createdAt), [db])
  const confirmAll = async (ids: string[], clear: () => void) => {
    const todo = ids.filter(id => l.orders.get(id)?.status === 'awaiting_confirmation')
    if (!todo.length) return toast('None of the selected orders is waiting for confirmation.', true)
    let ok = 0
    for (const id of todo) if (await run(api.advanceOrder(id, 'awaiting_payment'))) ok++
    toast(`${ok} of ${todo.length} confirmed`)
    clear()
  }
  return (
    <>
      <PageHeader title="Orders" sub="Every order is logged here first, with each service partner’s part underneath." />
      <Card flush>
        <DataTable id="orders" rows={rows} rowKey={o => o.id} onRow={o => go(`/orders/${o.id}`)} exportName="tyreit-orders" empty="No orders match"
          filters={[
            { key: 'status', label: 'Status', options: Object.entries(ORDER_STATUS).map(([k, v]) => [k, v[0]]), get: o => o.status },
            { key: 'fulfilment', label: 'Choice', options: Object.entries(FULFIL), get: o => o.fulfilment },
            { key: 'partner', label: 'Partner', options: db.partners.map(p => [p.id, p.name]), get: o => o.subOrders.map(s => s.partnerId) },
            { key: 'brand', label: 'Brand', options: db.brands.map(b => [b.id, b.name]), get: o => o.lines.map(x => l.products.get(x.productId)?.brandId ?? '') },
            { key: 'day', label: 'Delivery day', options: [['same', 'Same day'], ['later', 'Later']], get: o => (o.sameDay ? 'same' : 'later') },
            ...(api.sample ? [{ key: 'source', label: 'Source', options: [['app', 'App'], ['web', 'Website'], ['walk-in', 'Walk-in']] as [string, string][], get: (o: (typeof rows)[number]) => o.source }] : []),
          ]}
          bulk={can(me.role, 'orders.act') ? (ids, clear) => <Button size="sm" variant="primary" onClick={() => confirmAll(ids, clear)}>Confirm stock</Button> : undefined}
          columns={[
            { key: 'no', label: 'Order', value: o => o.no, render: o => <><strong className="nowrap">{o.no}</strong><span className="sub">{when(o.createdAt)}</span></> },
            { key: 'customer', label: 'Customer', value: o => { const c = l.customers.get(o.customerId); return `${c?.name} ${can(me.role, 'customers.view') ? c?.phone : ''}` }, render: o => <>{l.customers.get(o.customerId)?.name}<span className="sub">{l.localities.get(o.localityId)?.name}</span></> },
            { key: 'items', label: 'Items', value: o => orderItems(o, l), hide: 'md' },
            { key: 'partner', label: 'Service partner', value: o => o.subOrders.map(s => l.partners.get(s.partnerId)?.name).join(', '), hide: 'md' },
            { key: 'fulfilment', label: 'Choice', value: o => FULFIL[o.fulfilment], render: o => <>{FULFIL[o.fulfilment]}{o.sameDay && <span className="sub">Same day</span>}</>, hide: 'sm' },
            { key: 'total', label: 'Total', num: true, value: o => orderTotal(o) / 100, render: o => <>{inr(orderTotal(o))}<span className="sub">{o.payment.status === 'none' ? 'Not paid' : cap(o.payment.status)}</span></> },
            { key: 'status', label: 'Status', value: o => ORDER_STATUS[o.status][0], render: o => <><StatusBadge s={o.status} />{o.request?.status === 'open' && <span className="sub"><Badge tone="warn">Wants to {o.request.kind}</Badge></span>}</> },
            { key: 'due', label: 'Time limit', value: o => o.deadlineAt ?? 9e15, render: o => <Countdown due={o.deadlineAt} />, hide: 'sm', noExport: true },
          ]} />
      </Card>
    </>
  )
}

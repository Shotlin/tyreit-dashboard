import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { currentPrice, SEGMENT_NAME } from '../data/rules'
import type { Offer } from '../data/types'
import { ago, cap, inr } from '../lib/format'
import { Badge, Button, Card, Field, Modal, PageHeader, Stat, Tabs, ask, run } from '../ui/kit'
import { DataTable } from '../ui/table'
import { productName, useLookups } from './common'

export default function Stock() {
  const l = useLookups(), { db } = l, me = useMe()!
  const [params, setParams] = useSearchParams()
  const view = (params.get('view') ?? 'all') as 'all' | 'stale' | 'low' | 'blocked'
  const [edit, setEdit] = useState<Offer | null>(null)
  const staleAt = Date.now() - db.settings.sla.stockStaleHours * 3600000
  const all = useMemo(() => db.offers.filter(o => l.products.has(o.productId)).map(o => {
    const p = l.products.get(o.productId)!
    return { o, p, price: currentPrice(p, o, db.rules, db.settings), free: o.qty - o.reserved - o.quarantined }
  }), [db])
  const waiting = all.filter(r => r.o.status === 'pending_approval' || r.o.proposedNet != null)
  const decide = async (o: Offer, approve: boolean) => {
    const r = await ask({ title: approve ? 'Approve' : 'Reject', confirm: approve ? 'Approve' : 'Reject', danger: !approve, reason: 'Reason' })
    if (r) run(api.decideOffer(o.id, approve, r), approve ? 'Approved' : 'Rejected')
  }
  const rows = all.filter(r => view === 'all' || (view === 'stale' ? r.o.updatedAt < staleAt : view === 'low' ? r.free <= 2 : r.o.quarantined > 0))
  const adjust = can(me.role, 'stock.adjust')
  return (
    <>
      <PageHeader title="Stock" sub="Every partner’s stock, reservations and margins. Private: customers never see counts or net prices." />
      <div className="stats">
        <Stat label="Units on hand" value={all.reduce((t, r) => t + r.o.qty, 0)} />
        <Stat label="Reserved for orders" value={all.reduce((t, r) => t + r.o.reserved, 0)} />
        <Stat label="Out of stock" value={all.filter(r => r.free <= 0).length} hint="Listings" />
        <Stat label="Not updated in time" value={all.filter(r => r.o.updatedAt < staleAt).length} hint={`Older than ${db.settings.sla.stockStaleHours} hours`} tone={all.some(r => r.o.updatedAt < staleAt) ? 'warn' : undefined} />
        <Stat label="Stock value at net" value={inr(all.reduce((t, r) => t + r.o.net * r.o.qty, 0))} />
      </div>
      {waiting.length > 0 && (
        <Card title="Waiting for approval" sub="New listings and price changes from service partners. They do not sell until approved." flush>
          <div className="table-scroll"><table>
            <thead><tr><th>Product</th><th className="hide-sm">Service partner</th><th className="num">Net now</th><th className="num">Asked</th><th /></tr></thead>
            <tbody>{waiting.map(r => (
              <tr key={r.o.id}>
                <td><strong>{productName(r.p, l)}</strong><span className="sub">{r.o.status === 'pending_approval' ? 'New listing' : 'Price change'}</span></td>
                <td className="hide-sm">{l.partners.get(r.o.partnerId)?.name}</td>
                <td className="num">{inr(r.o.net)}</td><td className="num">{r.o.proposedNet != null ? inr(r.o.proposedNet) : '—'}</td>
                <td className="num">{me.role === 'owner' ? <><Button size="sm" variant="primary" onClick={() => decide(r.o, true)}>Approve</Button> <Button size="sm" onClick={() => decide(r.o, false)}>Reject</Button></> : <span className="muted small">Owner decides</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}
      <Tabs tabs={[['all', 'All'], ['stale', 'Stale', all.filter(r => r.o.updatedAt < staleAt).length], ['low', 'Low or out', all.filter(r => r.free <= 2).length], ['blocked', 'Damaged / quarantined', all.filter(r => r.o.quarantined > 0).length]]} value={view} onChange={v => setParams(v === 'all' ? {} : { view: v })} />
      <Card flush>
        <DataTable id="stock" rows={rows} rowKey={r => r.o.id} onRow={adjust ? r => setEdit(r.o) : undefined} exportName="tyreit-stock"
          filters={[
            { key: 'brand', label: 'Brand', options: db.brands.map(b => [b.id, b.name]), get: r => r.p.brandId },
            { key: 'partner', label: 'Partner', options: db.partners.map(p => [p.id, p.name]), get: r => r.o.partnerId },
            { key: 'segment', label: 'Segment', options: [...new Set(all.map(r => r.p.segment))].map(s => [s, SEGMENT_NAME[s]]), get: r => r.p.segment },
          ]}
          bulk={adjust ? (ids, clear) => <Button size="sm" variant="primary" onClick={async () => (await run(api.reconfirmStock(ids), api.sample ? 'Stock marked as checked today' : 'Asked the service partners to check')) && clear()}>{api.sample ? 'Confirm stock is current' : 'Ask partner to check stock'}</Button> : undefined}
          columns={[
            { key: 'product', label: 'Product', value: r => `${productName(r.p, l)} ${r.p.sku}`, render: r => <><strong>{productName(r.p, l)}</strong><span className="sub">{r.p.sku} · {SEGMENT_NAME[r.p.segment]}{r.p.condition !== 'new' && ` · ${cap(r.p.condition)}`}</span></> },
            { key: 'partner', label: 'Service partner', value: r => l.partners.get(r.o.partnerId)?.name ?? '', hide: 'md' },
            { key: 'free', label: 'Free', num: true, value: r => r.free, render: r => <><strong>{r.free}</strong>{r.free <= 0 && <span className="sub"><Badge tone="bad">Out</Badge></span>}</> },
            { key: 'reserved', label: 'Reserved', num: true, value: r => r.o.reserved, hide: 'sm' },
            { key: 'quarantine', label: 'Held back', num: true, value: r => r.o.quarantined, hide: 'md' },
            { key: 'net', label: 'Net', num: true, value: r => r.o.net / 100, render: r => inr(r.o.net), hide: 'sm' },
            { key: 'retail', label: 'Retail', num: true, value: r => r.price.price / 100, render: r => (r.price.price ? inr(r.price.price) : <Badge tone="warn">Not on sale</Badge>) },
            { key: 'margin', label: 'Margin', num: true, value: r => r.price.spread / 100, render: r => <>{inr(r.price.spread)}{r.price.belowFloor && <span className="sub"><Badge tone="bad">Below floor</Badge></span>}</>, hide: 'sm' },
            { key: 'updated', label: 'Updated', value: r => r.o.updatedAt, render: r => (r.o.updatedAt < staleAt ? <Badge tone="warn">{ago(r.o.updatedAt)}</Badge> : <span className="muted">{ago(r.o.updatedAt)}</span>), hide: 'md' },
          ]} />
      </Card>
      {edit && <Adjust o={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function Adjust({ o, onClose }: { o: Offer; onClose: () => void }) {
  const l = useLookups()
  const [qty, setQty] = useState(o.qty), [held, setHeld] = useState(o.quarantined), [reason, setReason] = useState('')
  return (
    <Modal title="Adjust stock" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={reason.trim().length < 3} onClick={async () => (await run(api.adjustStock(o.id, qty, held, reason), 'Stock saved')) && onClose()}>Save stock</Button></>}>
      <p><strong>{productName(l.products.get(o.productId), l)}</strong><span className="sub">{l.partners.get(o.partnerId)?.name} · {o.reserved} reserved for orders</span></p>
      <div className="form">
        <Field label="On hand"><input type="number" min={0} value={qty} onChange={e => setQty(+e.target.value)} /></Field>
        <Field label="Damaged or quarantined"><input type="number" min={0} value={held} onChange={e => setHeld(+e.target.value)} /></Field>
        <Field label="Reason" wide><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Counted at the partner, walk-in sale, damage…" /></Field>
      </div>
    </Modal>
  )
}

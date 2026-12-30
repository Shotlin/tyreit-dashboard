import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import type { Order, OrderStatus } from '../data/types'
import { Badge, Button, Countdown, FULFIL, PageHeader, Tabs, run, useNow } from '../ui/kit'
import { orderItems, sinceDays, useLookups } from './common'

const LANES: [string, OrderStatus[]][] = [
  ['Partner to confirm', ['awaiting_confirmation']], ['Waiting for payment', ['awaiting_payment']], ['Paid: assign driver', ['confirmed']],
  ['On the way', ['in_progress', 'out_for_delivery']], ['Ready at partner', ['ready']], ['Delivered today', ['fulfilled', 'completed']],
]

export default function Live() {
  const l = useLookups(), { db } = l, me = useMe()!, now = useNow()
  const [only, setOnly] = useState<'all' | 'same' | 'late'>('all')
  const due = (o: Order) => o.deadlineAt ?? o.promisedAt
  const act = can(me.role, 'orders.act')
  const inLane = (states: OrderStatus[]) => db.orders
    .filter(o => states.includes(o.status) && (!['fulfilled', 'completed'].includes(o.status) || o.createdAt >= sinceDays(1)))
    .filter(o => only === 'all' || (only === 'same' ? o.sameDay : due(o) < now))
    .sort((a, b) => Number(b.sameDay) - Number(a.sameDay) || due(a) - due(b))
  return (
    <>
      <PageHeader title="Live board" sub="Every open order by stage. Same-day orders come first. Updates by itself."
        actions={<Tabs tabs={[['all', 'All'], ['same', 'Same day'], ['late', 'Late']]} value={only} onChange={setOnly} />} />
      <div className="board">
        {LANES.map(([title, states]) => {
          const list = inLane(states), done = states.includes('completed')
          return (
            <section className="lane" key={title} aria-label={title}>
              <h2>{title}<span>{list.length}</span></h2>
              {list.slice(0, 12).map(o => {
                const late = !done && due(o) < now
                return (
                  <article key={o.id} className={`ticket ${late ? 'late' : ''}`}>
                    <div className="row"><Link className="link" to={`/orders/${o.id}`}>{o.no}</Link>{o.sameDay && <Badge tone="brand">Same day</Badge>}</div>
                    <span className="small">{orderItems(o, l)}</span>
                    <span className="small muted">{l.localities.get(o.localityId)?.name} · {FULFIL[o.fulfilment]}<br />{l.partners.get(o.subOrders[0]?.partnerId)?.name}</span>
                    <div className="row">
                      {done ? <Badge tone="good">Done</Badge> : <Countdown due={due(o)} />}
                      {act && o.status === 'awaiting_confirmation' && <Button size="sm" variant="primary" onClick={() => run(api.advanceOrder(o.id, 'awaiting_payment'), `${o.no} stock reserved`)}>Confirm stock</Button>}
                      {act && o.status === 'confirmed' && <Link className="btn sm" to={`/logistics?q=${o.no}`}>Assign</Link>}
                      {act && o.status === 'ready' && api.steps(o).includes('fulfilled') && <Button size="sm" onClick={() => run(api.advanceOrder(o.id, 'fulfilled'), `${o.no} handed over`)}>Handed over</Button>}
                    </div>
                  </article>
                )
              })}
              {list.length > 12 && <Link className="link small" to={`/orders?status=${states[0]}`}>{list.length - 12} more</Link>}
              {!list.length && <span className="muted small">Nothing here</span>}
            </section>
          )
        })}
      </div>
    </>
  )
}

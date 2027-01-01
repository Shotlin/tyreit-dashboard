/* In-browser implementation of DashboardApi over sample data, kept in localStorage.
   It applies the same checks the backend must, so the screens behave like the real thing. */
import type { DashboardApi } from './api'
import { can, type Cap } from './roles'
import { CLAIM_NEXT, NEXT, R, canMove, changeDifference, contentWarnings, nearestPartner, orderTotal, parseLocation, refundAllowed, resolvePrice, sameDayPromise } from './rules'
import { DB_VERSION, seed, taskFacts } from './seed'
import type * as T from './types'

const KEY = 'tyreit.dash.db', WHO = 'tyreit.dash.user', MIN = 60000
export const DEMO_CODE = '246810'

const mem = new Map<string, string>()
const store = {
  get: (k: string, s: 'local' | 'session') => { try { return (s === 'local' ? localStorage : sessionStorage).getItem(k) } catch { return mem.get(k) ?? null } },
  set: (k: string, v: string | null, s: 'local' | 'session') => {
    try { const st = s === 'local' ? localStorage : sessionStorage; v == null ? st.removeItem(k) : st.setItem(k, v) } catch { v == null ? mem.delete(k) : mem.set(k, v) }
  },
}

export class ApiError extends Error {}
const fail = (m: string): never => { throw new ApiError(m) }
const must = <X,>(x: X | undefined | null, what: string): X => x ?? fail(`${what} was not found.`)
const reasoned = (r: string) => (r.trim().length >= 3 ? r.trim() : fail('Write a short reason. It is saved in the audit trail.'))
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const inr = (p: number) => '₹' + (p / 100).toLocaleString('en-IN')

export function createMockApi(): DashboardApi {
  let db: T.Db = load()
  const listeners = new Set<() => void>()

  function load(): T.Db {
    const raw = store.get(KEY, 'local')
    if (raw) try {
      const d = JSON.parse(raw) as T.Db
      if (d.version === DB_VERSION && Date.now() - d.seededAt < 36 * 3600000) return d
    } catch { /* fall through to fresh sample data */ }
    return seed()
  }
  function commit() {
    sync()
    db = { ...db }
    store.set(KEY, JSON.stringify(db), 'local')
    listeners.forEach(l => l())
  }

  const me = () => db.staff.find(s => s.id === store.get(WHO, 'session') && s.active) ?? null
  function need(cap: Cap) {
    const u = me() ?? fail('Please sign in again.')
    return can(u.role, cap) ? u : fail('Your role cannot do this.')
  }
  function log(u: T.Staff, area: string, action: string, target: string, extra: Partial<T.Audit> = {}) {
    db.audit = [{ id: uid('au'), at: Date.now(), actorId: u.id, actor: u.name, role: u.role, area, action, target, ...extra }, ...db.audit]
  }
  function raise(e: Omit<T.Exception, 'openedAt' | 'dueAt' | 'status'>, limitMin: number, openedAt = Date.now()) {
    if (!db.exceptions.some(x => x.id === e.id)) db.exceptions = [{ ...e, openedAt, dueAt: openedAt + limitMin * MIN, status: 'open' }, ...db.exceptions]
  }
  /** Turns conditions in the data into exception tasks (AT-15), and closes them when the condition clears. */
  function sync() {
    const now = Date.now(), live = new Set<string>()
    const add = (e: Omit<T.Exception, 'openedAt' | 'dueAt' | 'status'>, limit: number, at: number) => { live.add(e.id); raise(e, limit, at) }
    for (const o of db.orders) {
      const link = `/orders/${o.id}`
      if (o.status === 'awaiting_confirmation' && o.deadlineAt && o.deadlineAt < now) add({ id: 'auto-sla-' + o.id, type: 'missed_sla', title: 'Partner has not confirmed in time', detail: `${o.no} is past the ${db.settings.sla.confirmMin} minute limit`, severity: 'critical', link }, 15, o.deadlineAt)
      if (o.status === 'awaiting_payment' && o.payment.status === 'pending' && o.createdAt < now - 15 * MIN) add({ id: 'auto-pay-' + o.id, type: 'payment_pending', title: 'Payment still pending', detail: `${o.no}: wait for the provider, do not mark paid by hand`, severity: 'high', link }, 60, o.createdAt + 15 * MIN)
      if (o.request?.status === 'open') add({ id: `auto-req-${o.id}-${o.request.kind}`, type: o.request.kind === 'cancel' ? 'cancellation_refund' : 'change_request', title: `Customer asks to ${o.request.kind}`, detail: `${o.no}: ${o.request.note}`, severity: 'high', link }, 60, o.request.at)
    }
    const stale = db.offers.filter(f => f.updatedAt < now - db.settings.sla.stockStaleHours * 60 * MIN)
    for (const p of db.partners) {
      const n = stale.filter(f => f.partnerId === p.id).length
      if (n) add({ id: 'auto-stale-' + p.id, type: 'stale_stock', title: 'Stock not updated', detail: `${p.name}: ${n} listing${n > 1 ? 's' : ''} older than ${db.settings.sla.stockStaleHours} hours`, severity: 'normal', link: '/stock?view=stale' }, 1440, Math.min(...stale.filter(f => f.partnerId === p.id).map(f => f.updatedAt)) + db.settings.sla.stockStaleHours * 60 * MIN)
    }
    db.exceptions = db.exceptions.map(e => (e.id.startsWith('auto-') && e.status === 'open' && !live.has(e.id) ? { ...e, status: 'resolved', resolution: 'Cleared by itself' } : e))
  }

  const order = (id: string) => must(db.orders.find(o => o.id === id), 'Order')
  const offer = (id: string) => must(db.offers.find(o => o.id === id), 'Listing')
  const product = (id: string) => must(db.products.find(o => o.id === id), 'Product')
  const partner = (id: string) => must(db.partners.find(o => o.id === id), 'Service partner')
  const brand = (id: string) => must(db.brands.find(o => o.id === id), 'Brand')
  const stamp = (o: T.Order, label: string, by: string) => { o.timeline = [...o.timeline, { at: Date.now(), label, by }] }
  const free = (f: T.Offer) => f.qty - f.reserved - f.quarantined
  const holds = (s: T.OrderStatus) => ['awaiting_payment', 'confirmed', 'in_progress', 'out_for_delivery', 'ready'].includes(s)
  const release = (o: T.Order) => { for (const l of o.lines) { const f = offer(l.offerId); f.reserved = Math.max(0, f.reserved - l.qty) } }
  const post = (o: T.Order, type: T.LedgerType, amount: number, note: string, partnerId?: string) => {
    if (amount) db.ledger = [...db.ledger, { id: uid('le'), at: Date.now(), orderId: o.id, partnerId, type, amount, note }]
  }
  const paidAmount = (o: T.Order) => db.ledger.filter(e => e.orderId === o.id && e.type === 'charge').reduce((t, e) => t + e.amount, 0)
  const refunded = (o: T.Order) => db.refunds.filter(r => r.orderId === o.id && r.status !== 'rejected').reduce((t, r) => t + r.amount, 0)
  const newRefund = (u: T.Staff, o: T.Order, amount: number, reason: string) => {
    if (amount <= 0) fail('Enter an amount above zero.')
    if (amount > paidAmount(o) - refunded(o)) fail(`Only ${inr(Math.max(0, paidAmount(o) - refunded(o)))} is left to refund on ${o.no}.`)
    db.refunds = [{ id: uid('rf'), orderId: o.id, amount, reason, at: Date.now(), status: 'awaiting_approval', requestedBy: u.name }, ...db.refunds]
  }
  const newTask = (o: T.Order, type: T.TaskType, hours: number): T.Task => {
    const loc = must(db.localities.find(x => x.id === o.localityId), 'Locality'), c = must(db.customers.find(x => x.id === o.customerId), 'Customer')
    const items = o.lines.map(l => `${l.qty} × ${product(l.productId).name} ${product(l.productId).size}`).join(', ')
    return { ...taskFacts(type, o, c, loc, partner(o.subOrders[0].partnerId), items), id: uid('t'), type, orderId: o.id, status: 'open', scheduledAt: Date.now() + hours * 60 * MIN, localityId: loc.id, km: Math.round((nearestPartner(loc, db.partners)?.km ?? 0) * 10) / 10, otp: String(1000 + Math.floor(Math.random() * 9000)) }
  }
  const dropTasks = (o: T.Order) => { db.tasks = db.tasks.filter(t => t.orderId !== o.id || t.status === 'completed') }

  function cancel(u: T.Staff, o: T.Order, reason: string) {
    if (!canMove(o.status, 'cancelled')) fail(`${o.no} can no longer be cancelled. Use a return instead.`)
    if (holds(o.status)) release(o)
    o.status = 'cancelled'; o.deadlineAt = null
    stamp(o, `Cancelled: ${reason}`, u.name)
    dropTasks(o)
    const due = paidAmount(o) - refunded(o)
    if (due > 0) newRefund(u, o, due, `Cancelled order ${o.no}`)
  }

  function modify(u: T.Staff, o: T.Order, productId: string, qty: number, reason: string) {
    if (!['awaiting_confirmation', 'awaiting_payment', 'confirmed', 'in_progress'].includes(o.status)) fail(`${o.no} has left the service partner. Use a replacement instead.`)
    if (!Number.isInteger(qty) || qty < 1 || qty > 12) fail('Quantity must be between 1 and 12.')
    const line = o.lines[0], oldProduct = product(line.productId), next = product(productId)
    const f = must(db.offers.find(x => x.productId === productId && x.partnerId === offer(line.offerId).partnerId) ?? db.offers.find(x => x.productId === productId), 'A listing for that product')
    const held = holds(o.status)
    if (held) release(o)
    if (free(f) < qty) { if (held) offer(line.offerId).reserved += line.qty; fail(`Only ${free(f)} available.`) }
    const sizeChanged = next.size !== oldProduct.size
    const unit = sizeChanged || next.id !== oldProduct.id ? resolvePrice(next, f, db.rules, db.settings).price : line.unit
    // Client change 13: no charge for changing; money moves only for the size difference or for more or fewer tyres.
    const before = orderTotal(o)
    const sameQty = changeDifference(line.unit, unit, Math.min(line.qty, qty), sizeChanged)
    const extra = (qty - line.qty) * (sizeChanged ? unit : line.unit)
    const keptUnit = sizeChanged ? unit : line.unit
    o.lines = [{ productId: next.id, offerId: f.id, qty, unit: keptUnit, net: f.net, mrp: next.mrp }, ...o.lines.slice(1)]
    if (held) f.reserved += qty
    const delta = sameQty.toPay - sameQty.toRefund + extra
    stamp(o, `Changed to ${qty} × ${next.name} ${next.size}. ${delta > 0 ? `Customer pays ${inr(delta)} more` : delta < 0 ? `Refund ${inr(-delta)}` : 'No price change'}: ${reason}`, u.name)
    if (delta < 0 && paidAmount(o) > 0) newRefund(u, o, -delta, `Order ${o.no} changed`)
    if (delta > 0 && paidAmount(o) > 0) post(o, 'charge', orderTotal(o) - before, 'Extra payment for order change (sample)')
    log(u, 'Orders', 'Modified order', o.no, { reason, before: `${line.qty} × ${oldProduct.sku} at ${inr(line.unit)}`, after: `${qty} × ${next.sku} at ${inr(keptUnit)}` })
  }

  sync()

  const api: DashboardApi = {
    sample: true,
    snapshot: () => db,
    subscribe: l => { listeners.add(l); return () => void listeners.delete(l) },
    refresh: commit,
    me,
    async signIn(staffId, code) {
      const u = must(db.staff.find(s => s.id === staffId), 'Account')
      if (!u.active) fail('This account is disabled.')
      if (u.mfa && code.trim() !== DEMO_CODE) fail('That code is not right.')
      store.set(WHO, u.id, 'session')
      u.lastSeen = Date.now()
      commit()
      return u
    },
    signOut() { store.set(WHO, null, 'session'); commit() },

    steps: o => (NEXT[o.status] ?? []).filter(s => s !== 'confirmed' && s !== 'cancelled' && s !== 'expired'),
    async releasePart() { fail('Nothing is being held on sample data.') },
    async previewModify(id, opt) {
      const o = order(id), line = o.lines[0], next = product(opt.productId), old = product(line.productId)
      const f = must(db.offers.find(x => x.productId === next.id), 'A listing for that product')
      const sizeChanged = next.size !== old.size
      const unit = sizeChanged || next.id !== old.id ? resolvePrice(next, f, db.rules, db.settings).price : line.unit
      const same = changeDifference(line.unit, unit, Math.min(line.qty, opt.qty), sizeChanged)
      const delta = same.toPay - same.toRefund + (opt.qty - line.qty) * (sizeChanged ? unit : line.unit)
      return { delta, message: sizeChanged ? 'A different size: the customer pays or gets back the price difference.' : 'Changing is free. Only more or fewer tyres change the total.' }
    },
    async completeRequest(id, note) {
      const u = need('orders.act'), o = order(id), r = reasoned(note)
      if (o.request?.status !== 'approved') fail('Only an approved request can be completed.')
      o.request = { ...o.request!, status: 'completed' }
      stamp(o, `Request completed: ${r}`, u.name)
      commit()
    },
    async advanceOrder(id, to) {
      const u = need('orders.act'), o = order(id)
      if (to === 'confirmed') fail('Payment is only confirmed by the payment provider.')
      if (to === 'cancelled') fail('Use Cancel order so a reason is recorded.')
      if (!canMove(o.status, to)) fail(`${o.no} cannot move from ${o.status.replaceAll('_', ' ')} to ${to.replaceAll('_', ' ')}.`)
      if (to === 'awaiting_payment') {
        for (const l of o.lines) if (free(offer(l.offerId)) < l.qty) fail('Not enough free stock. Reroute to another service partner.')
        for (const l of o.lines) offer(l.offerId).reserved += l.qty
        o.subOrders = o.subOrders.map(s => ({ ...s, accepted: true }))
        o.deadlineAt = null
      }
      if (to === 'completed') {
        for (const l of o.lines) { const f = offer(l.offerId); f.qty = Math.max(0, f.qty - l.qty); f.reserved = Math.max(0, f.reserved - l.qty) }
      }
      const before = o.status
      o.status = to
      stamp(o, `Marked ${to.replaceAll('_', ' ')}`, u.name)
      log(u, 'Orders', `Order ${to.replaceAll('_', ' ')}`, o.no, { before, after: to })
      commit()
    },
    async simulatePayment(id) {
      const u = need('orders.act'), o = order(id)
      if (o.status !== 'awaiting_payment') fail('Only an order waiting for payment can be confirmed.')
      const now = Date.now(), total = orderTotal(o), p = sameDayPromise(now, db.settings)
      o.status = 'confirmed'; o.sameDay = p.sameDay; o.promisedAt = p.earliest; o.deadlineAt = now + db.settings.sla.assignMin * MIN
      o.payment = { ...o.payment, status: 'paid', paidAt: now }
      stamp(o, 'Payment confirmed by provider (simulated)', 'System')
      const l = o.lines[0], pid = o.subOrders[0].partnerId
      post(o, 'charge', total, 'Customer payment')
      post(o, 'partner_net', -l.net * l.qty, 'Payable to service partner', pid)
      post(o, 'commission', (l.unit - l.net) * l.qty, 'Platform commission', pid)
      post(o, 'delivery_income', o.fees.delivery + o.fees.pickup, 'Delivery and pickup fees')
      post(o, 'service_income', o.fees.services, 'Workshop services')
      post(o, 'gateway_fee', -Math.round((total * db.settings.pricing.gatewayPct) / 100), 'Payment provider fee')
      db.tasks = [...db.tasks, { ...newTask(o, o.fulfilment === 'delivery' ? 'tyre_delivery' : o.fulfilment === 'pickup' ? 'vehicle_pickup' : 'tyre_transfer', 0), scheduledAt: p.earliest }]
      log(u, 'Payments', 'Simulated provider confirmation', o.no, { after: inr(total) })
      commit()
    },
    async rejectSubOrder(id, subId, reason) {
      const u = need('orders.act'), o = order(id), r = reasoned(reason)
      const sub = must(o.subOrders.find(s => s.id === subId), 'Sub-order')
      if (!['awaiting_confirmation', 'awaiting_payment'].includes(o.status)) fail('This order has moved past confirmation.')
      if (o.status === 'awaiting_payment') release(o)
      sub.accepted = false; o.status = 'awaiting_confirmation'; o.deadlineAt = Date.now() + db.settings.sla.confirmMin * MIN
      stamp(o, `${partner(sub.partnerId).name} could not supply: ${r}`, u.name)
      raise({ id: `rej-${o.id}-${sub.partnerId}`, type: 'partner_rejected', title: 'Service partner rejected an order', detail: `${o.no}: ${r}`, severity: 'critical', link: `/orders/${o.id}` }, 30)
      log(u, 'Orders', 'Recorded partner rejection', o.no, { reason: r })
      commit()
    },
    async rerouteSubOrder(id, subId, partnerId, opt) {
      const u = need('orders.act'), o = order(id), r = reasoned(opt.reason)
      const sub = must(o.subOrders.find(s => s.id === subId), 'Sub-order'), to = partner(partnerId), l = o.lines[0], p = product(l.productId), from = partner(sub.partnerId)
      if (to.status !== 'active') fail(`${to.name} is not active.`)
      if (to.id === from.id) fail('Choose a different service partner.')
      if (brand(p.brandId).locked && u.role !== 'owner') fail('MRF orders are locked. Only the owner can send them elsewhere.')
      if (['out_for_delivery', 'ready', 'fulfilled', 'completed', 'cancelled', 'expired'].includes(o.status)) fail('The tyres have already left or the order is closed.')
      if (!opt.customerApproved) fail('Record the customer’s approval first: the seller on their invoice changes.')
      let f = db.offers.find(x => x.productId === p.id && x.partnerId === to.id)
      if (!f) {
        if (!opt.quotedNet || opt.quotedNet <= 0) fail('Enter the price this partner quoted.')
        f = { id: uid('o'), productId: p.id, partnerId: to.id, net: opt.quotedNet!, qty: l.qty, reserved: 0, quarantined: 0, updatedAt: Date.now(), leadHours: 24, sellAtMrp: false, ownerForcesDiscount: false }
        db.offers = [...db.offers, f]
      } else if (opt.quotedNet) f.net = opt.quotedNet
      if (free(f) < l.qty) fail(`${to.name} has only ${free(f)} free.`)
      const held = holds(o.status)
      if (held) release(o)
      const paid = paidAmount(o) > 0
      const unit = paid ? l.unit : resolvePrice(p, f, db.rules, db.settings).price
      o.lines = [{ ...l, offerId: f.id, net: f.net, unit }, ...o.lines.slice(1)]
      if (held || o.status === 'awaiting_confirmation') f.reserved += l.qty
      if (o.status === 'awaiting_confirmation') o.status = 'awaiting_payment'
      o.deadlineAt = null
      sub.partnerId = to.id; sub.accepted = true
      if (paid) {
        post(o, 'adjustment', l.net * l.qty, `Reversed payable to ${from.name}`, from.id)
        post(o, 'adjustment', -f.net * l.qty, `Payable to ${to.name}`, to.id)
      }
      stamp(o, `Moved to ${to.name}. Customer approved.`, u.name)
      db.exceptions = db.exceptions.map(e => (e.id === `rej-${o.id}-${from.id}` ? { ...e, status: 'resolved', resolution: `Moved to ${to.name}` } : e))
      log(u, 'Orders', 'Rerouted to another service partner', o.no, { reason: r, before: `${from.name}, net ${inr(l.net)}`, after: `${to.name}, net ${inr(f.net)}` })
      commit()
    },
    async cancelOrder(id, reason) {
      const u = need('orders.act'), o = order(id), r = reasoned(reason)
      cancel(u, o, r)
      if (o.request?.status === 'open') o.request = { ...o.request, status: o.request.kind === 'cancel' ? 'approved' : 'rejected' }
      log(u, 'Orders', 'Cancelled order', o.no, { reason: r })
      commit()
    },
    async modifyOrder(id, opt) {
      const u = need('orders.act'), o = order(id)
      modify(u, o, opt.productId, opt.qty, reasoned(opt.reason))
      commit()
    },
    async decideRequest(id, approve, note) {
      const u = need('orders.act'), o = order(id), r = reasoned(note)
      const q = o.request?.status === 'open' ? o.request : fail('There is no open request on this order.')
      if (approve) {
        if (q.kind === 'cancel') cancel(u, o, q.note)
        else if (q.kind === 'modify') modify(u, o, q.newProductId ?? o.lines[0].productId, q.newQty ?? o.lines[0].qty, r)
        else {
          db.tasks = [...db.tasks, newTask(o, 'tyre_transfer', 3)]
          stamp(o, `${q.kind === 'return' ? 'Return' : 'Replacement'} approved at no charge. Pickup to be assigned.`, u.name)
        }
      } else stamp(o, `Request to ${q.kind} declined: ${r}`, u.name)
      o.request = { ...q, status: approve ? 'approved' : 'rejected' }
      log(u, 'Orders', `${approve ? 'Approved' : 'Declined'} ${q.kind} request`, o.no, { reason: r })
      commit()
    },
    async setOrderLocation(id, text) {
      const u = need('orders.act'), o = order(id)
      const p = parseLocation(text) ?? fail('No location found. Paste a Maps link or “25.4484, 78.5685”.')
      o.location = { ...p, source: 'whatsapp', at: Date.now() }
      stamp(o, 'Shared location attached', u.name)
      log(u, 'Orders', 'Attached shared location', o.no, { after: `${p.lat}, ${p.lng}` })
      commit()
    },
    async addOrderNote(id, note) {
      const u = need('orders.act'), o = order(id)
      stamp(o, `Note: ${reasoned(note)}`, u.name)
      commit()
    },

    async requestRefund(id, amount, reason) {
      const u = need('refund.request'), o = order(id), r = reasoned(reason)
      newRefund(u, o, amount, r)
      log(u, 'Refunds', 'Requested refund', o.no, { reason: r, after: inr(amount) })
      commit()
    },
    async decideRefund(id, approve, reason) {
      const u = need('refund.request'), f = must(db.refunds.find(x => x.id === id), 'Refund'), r = reasoned(reason)
      if (f.status !== 'awaiting_approval') fail('This refund has already been decided.')
      if (!refundAllowed(u.role, f.amount, u.refundLimit)) fail(u.role === 'accounts' ? 'Accounts can prepare refunds but not approve them.' : `${inr(f.amount)} is above your limit. The owner must decide.`)
      f.status = approve ? 'processing' : 'rejected'; f.decidedBy = u.name
      log(u, 'Refunds', approve ? 'Approved refund' : 'Rejected refund', order(f.orderId).no, { reason: r, after: inr(f.amount) })
      commit()
    },
    async processRefund(id) {
      const u = need('refund.request'), f = must(db.refunds.find(x => x.id === id), 'Refund')
      if (f.status !== 'processing') fail('Approve the refund first.')
      const o = order(f.orderId)
      f.status = 'processed'
      post(o, 'refund', -f.amount, f.reason, o.subOrders[0]?.partnerId)
      const full = refunded(o) >= paidAmount(o)
      o.payment = { ...o.payment, status: full ? 'refunded' : 'part_refunded' }
      stamp(o, `Refund of ${inr(f.amount)} sent to provider (simulated)`, u.name)
      log(u, 'Refunds', 'Processed refund', o.no, { after: inr(f.amount) })
      commit()
    },

    async assignExceptions(ids, staffId) {
      const u = need('orders.act'), s = must(db.staff.find(x => x.id === staffId), 'Staff member')
      db.exceptions = db.exceptions.map(e => (ids.includes(e.id) ? { ...e, assigneeId: s.id } : e))
      log(u, 'Exceptions', 'Assigned', `${ids.length} items to ${s.name}`)
      commit()
    },
    async resolveExceptions(ids, note) {
      const u = need('orders.act'), r = reasoned(note)
      db.exceptions = db.exceptions.map(e => (ids.includes(e.id) ? { ...e, status: 'resolved', resolution: r } : e))
      log(u, 'Exceptions', 'Resolved', `${ids.length} items`, { reason: r })
      commit()
    },

    async createPartner(p) {
      const u = need('partners.manage')
      if (!p.name.trim() || !p.contactName.trim()) fail('Business name and contact person are required.')
      if (!/^\+?[\d ]{10,16}$/.test(p.phone.trim())) fail('Enter a valid contact number.')
      if (!p.brandIds.length) fail('Choose at least one brand.')
      if (db.partners.some(x => x.name.toLowerCase() === p.name.trim().toLowerCase())) fail('A service partner with this name already exists.')
      const id = uid('sp')
      db.partners = [...db.partners, { ...p, id, name: p.name.trim(), status: 'pending_review', isOwn: false, joinedAt: Date.now(), score: { acceptance: 0, confirmMins: 0, onTime: 0, stockAccuracy: 0, returnRate: 0 } }]
      log(u, 'Partners', 'Started onboarding', p.name)
      commit()
      return id
    },
    async setKyc(id, key, ok) {
      const u = need('partners.manage'), p = partner(id)
      p.kyc = { ...p.kyc, [key]: ok }
      log(u, 'Partners', `KYC ${key} ${ok ? 'verified' : 'unverified'}`, p.name)
      commit()
    },
    async approvePartner(id) {
      const u = need('partners.approve'), p = partner(id)
      const missing = Object.entries(p.kyc).filter(([, v]) => !v).length
      if (missing) fail(`${missing} verification checks are still open.`)
      p.status = 'active'
      log(u, 'Partners', 'Approved service partner', p.name, { before: 'pending_review', after: 'active' })
      commit()
    },
    async setPartnerStatus(id, status, reason) {
      const u = need('partners.approve'), p = partner(id), r = reasoned(reason), before = p.status
      if (status === 'active') { if (Object.values(p.kyc).some(v => !v)) fail('Finish verification first.') }
      p.status = status
      log(u, 'Partners', `Partner ${status}`, p.name, { reason: r, before, after: status })
      commit()
    },
    async updatePartner(id, patch, reason) {
      const u = need('partners.approve'), p = partner(id), r = reasoned(reason)
      const before = Object.keys(patch).map(k => `${k}: ${JSON.stringify(p[k as keyof T.Partner])}`).join(', ')
      Object.assign(p, patch)
      log(u, 'Partners', 'Changed terms', p.name, { reason: r, before, after: Object.entries(patch).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ') })
      commit()
    },
    async assignBrand(brandId, partnerId, reason) {
      const u = need('brands.assign'), b = brand(brandId), p = partner(partnerId), r = reasoned(reason)
      if (p.status !== 'active') fail(`${p.name} is not active yet.`)
      if (!p.brandIds.includes(b.id)) fail(`${p.name} is not set up for ${b.name}.`)
      const before = b.primaryPartnerId ? partner(b.primaryPartnerId).name : 'none'
      b.primaryPartnerId = p.id; b.effectiveFrom = Date.now(); b.active = true
      p.role = 'primary'
      b.history = [{ at: Date.now(), partnerId: p.id, by: u.name, note: r }, ...b.history]
      log(u, 'Brands', 'Changed primary partner', b.name, { reason: r, before, after: p.name })
      commit()
    },
    async setAutoRoute(brandId, on, reason) {
      const u = need('orders.act'), b = brand(brandId), r = reasoned(reason)
      b.autoRoute = on
      log(u, 'Brands', on ? 'Resumed automatic routing' : 'Paused automatic routing', b.name, { reason: r })
      commit()
    },
    async rankBrand(brandId, dir) {
      const u = need('marketing'), list = [...db.brands].sort((a, b) => a.rank - b.rank), i = list.findIndex(b => b.id === brandId), j = i + dir
      if (i < 0 || j < 0 || j >= list.length) return
      ;[list[i], list[j]] = [list[j], list[i]]
      list.forEach((b, k) => (b.rank = k + 1))
      db.brands = list
      log(u, 'Marketing', 'Changed shop brand order', list.map(b => b.name).join(' › '))
      commit()
    },

    async saveProduct(p) {
      const u = need('catalogue.edit')
      if (!p.sku.trim() || !p.name.trim() || !p.size.trim()) fail('SKU, name and size are required.')
      if (!(p.mrp > 0)) fail('Enter the M.R.P.')
      if (db.products.some(x => x.id !== p.id && x.sku.toLowerCase() === p.sku.trim().toLowerCase())) fail('This SKU already exists.')
      const twin = db.products.find(x => x.id !== p.id && x.brandId === p.brandId && x.size === p.size && x.name === p.name && x.kind === p.kind && x.condition === p.condition)
      if (twin) fail(`Looks like a duplicate of ${twin.sku}.`)
      const old = db.products.find(x => x.id === p.id)
      db.products = old ? db.products.map(x => (x.id === p.id ? p : x)) : [{ ...p, active: false, inactiveReason: 'New: check and activate' }, ...db.products]
      log(u, 'Catalogue', old ? 'Edited product' : 'Added product', p.sku, old && old.mrp !== p.mrp ? { before: `M.R.P. ${inr(old.mrp)}`, after: `M.R.P. ${inr(p.mrp)}` } : {})
      commit()
    },
    async setProductsActive(ids, active, reason) {
      const u = need('catalogue.edit'), r = active ? reason.trim() : reasoned(reason)
      const list = ids.map(product)
      if (active) {
        const off = list.find(p => !db.settings.conditionsEnabled.includes(p.condition))
        if (off) fail(`${off.condition === 'retread' ? 'Retread' : 'Refurbished'} tyres are switched off in Settings.`)
        const bad = list.find(p => !p.compliance)
        if (bad) fail(`${bad.sku} has no compliance evidence on file.`)
      }
      for (const p of list) { p.active = active; p.inactiveReason = active ? undefined : r }
      log(u, 'Catalogue', active ? 'Activated products' : 'Deactivated products', list.length === 1 ? list[0].sku : `${list.length} products`, { reason: r || undefined })
      commit()
    },
    async stageImport(file, products, errors) {
      const u = need('catalogue.edit')
      if (!products.length) fail('There are no valid rows to stage.')
      db.imports = [{ id: uid('imp'), at: Date.now(), by: u.name, file, status: 'staged', products, errors }, ...db.imports]
      log(u, 'Catalogue', 'Staged import', file, { after: `${products.length} rows, ${errors} rejected` })
      commit()
    },
    async approveImport(id) {
      const u = need('catalogue.edit'), b = must(db.imports.find(x => x.id === id), 'Import')
      if (b.status !== 'staged') fail('This import is not waiting for approval.')
      const have = new Set(db.products.map(p => p.sku.toLowerCase()))
      const clash = b.products.find(p => have.has(p.sku.toLowerCase()))
      if (clash) fail(`${clash.sku} was added in the meantime. Upload the file again.`)
      db.products = [...b.products.map(p => ({ ...p, active: false, inactiveReason: 'Imported: add compliance evidence and activate' })), ...db.products]
      b.status = 'approved'
      log(u, 'Catalogue', 'Approved import', b.file, { after: `${b.products.length} products` })
      commit()
    },
    async rejectImport(id) {
      const u = need('catalogue.edit'), b = must(db.imports.find(x => x.id === id), 'Import')
      if (b.status !== 'staged') fail('This import is not waiting for approval.')
      b.status = 'rejected'
      log(u, 'Catalogue', 'Rejected import', b.file)
      commit()
    },
    async rollbackImport(id, reason) {
      const u = need('catalogue.edit'), b = must(db.imports.find(x => x.id === id), 'Import'), r = reasoned(reason)
      if (b.status === 'approved') {
        const ids = new Set(b.products.map(p => p.id))
        if (db.orders.some(o => o.lines.some(l => ids.has(l.productId)))) fail('Some of these products have orders. Deactivate them instead.')
        db.products = db.products.filter(p => !ids.has(p.id))
      }
      b.status = 'rolled_back'
      log(u, 'Catalogue', 'Rolled back import', b.file, { reason: r })
      commit()
    },

    async adjustStock(id, qty, quarantined, reason) {
      const u = need('stock.adjust'), f = offer(id), r = reasoned(reason)
      if (![qty, quarantined].every(n => Number.isInteger(n) && n >= 0)) fail('Use whole numbers, 0 or more.')
      if (qty < f.reserved + quarantined) fail(`${f.reserved} are reserved for orders. Quantity cannot go below reserved plus quarantined.`)
      const before = `qty ${f.qty}, quarantined ${f.quarantined}`
      f.qty = qty; f.quarantined = quarantined; f.updatedAt = Date.now()
      log(u, 'Stock', 'Adjusted stock', product(f.productId).sku, { reason: r, before, after: `qty ${qty}, quarantined ${quarantined}` })
      commit()
    },
    async reconfirmStock(ids) {
      const u = need('stock.adjust')
      for (const id of ids) offer(id).updatedAt = Date.now()
      log(u, 'Stock', 'Reconfirmed stock', `${ids.length} listings`)
      commit()
    },

    async proposeRule(rule) {
      const u = need('pricing.propose')
      if (!(rule.value >= 0)) fail('Markup cannot be negative.')
      if (rule.mode === 'pct' && rule.value > 200) fail('A markup above 200% looks like a mistake.')
      if (rule.scope === 'band' && !((rule.max ?? 0) > (rule.min ?? 0))) fail('The top of the price band must be above the bottom.')
      if ((rule.scope === 'brand' || rule.scope === 'band') && !rule.brandId) fail('Choose a brand.')
      if (rule.scope === 'sku' && !rule.productId) fail('Choose a product.')
      db.rules = [{ ...rule, id: uid('r'), status: 'pending', createdBy: u.name }, ...db.rules]
      log(u, 'Pricing', 'Proposed price rule', rule.scope, { after: rule.mode === 'pct' ? `${rule.value}%` : inr(rule.value), reason: rule.note || undefined })
      commit()
    },
    async decideRule(id, approve, reason, overrideFloor) {
      const u = need('pricing.publish'), rule = must(db.rules.find(x => x.id === id), 'Rule'), r = reasoned(reason)
      if (rule.status !== 'pending') fail('This rule has already been decided.')
      if (approve) {
        const next = db.rules.map(x => (x.id === id ? { ...x, status: 'active' as const } : x))
        const at = Math.max(Date.now(), rule.effectiveFrom)
        const low = db.offers.filter(f => { const p = resolvePrice(product(f.productId), f, next, db.settings, at); return p.ruleId === id && p.belowFloor }).length
        if (low && !overrideFloor) fail(`${low} listings would fall below the minimum margin. Change the rule or override the floor.`)
        const replaced = db.rules.filter(x => x.status === 'active' && x.scope === rule.scope && x.brandId === rule.brandId && x.productId === rule.productId && x.min === rule.min && x.max === rule.max)
        if (rule.effectiveFrom <= Date.now()) for (const x of replaced) x.status = 'archived'
        rule.status = 'active'
        log(u, 'Pricing', low ? 'Published rule below margin floor' : 'Published price rule', rule.scope, { reason: r, after: rule.mode === 'pct' ? `${rule.value}%` : inr(rule.value) })
      } else {
        rule.status = 'rejected'
        log(u, 'Pricing', 'Rejected price rule', rule.scope, { reason: r })
      }
      commit()
    },
    async archiveRule(id, reason) {
      const u = need('pricing.publish'), rule = must(db.rules.find(x => x.id === id), 'Rule'), r = reasoned(reason)
      if (rule.scope === 'global' && db.rules.filter(x => x.scope === 'global' && x.status === 'active').length < 2) fail('Keep one global default.')
      rule.status = 'archived'
      log(u, 'Pricing', 'Archived price rule', rule.scope, { reason: r })
      commit()
    },
    async setMrpChoice(ids, patch, reason) {
      const u = need(patch.ownerForcesDiscount !== undefined ? 'pricing.publish' : 'pricing.propose'), r = reasoned(reason)
      for (const id of ids) Object.assign(offer(id), patch)
      log(u, 'Pricing', patch.ownerForcesDiscount !== undefined ? (patch.ownerForcesDiscount ? 'Owner forced discounted price' : 'Owner removed override') : patch.sellAtMrp ? 'Set to sell at M.R.P.' : 'Set to sell at discount', `${ids.length} listings`, { reason: r })
      commit()
    },

    async assignTasks(ids, driverId) {
      const u = need('logistics'), d = must(db.drivers.find(x => x.id === driverId), 'Driver')
      if (d.licenceUntil < Date.now()) fail(`${d.name}’s licence has expired.`)
      if (d.insuredUntil < Date.now()) fail(`${d.name}’s insurance has expired.`)
      if (!d.available) fail(`${d.name} is marked unavailable.`)
      for (const id of ids) {
        const t = must(db.tasks.find(x => x.id === id), 'Task')
        if (!['open', 'assigned', 'failed'].includes(t.status)) fail('A task that is already under way cannot be reassigned.')
        if (t.type.startsWith('vehicle') && d.vehicle === 'Bike') fail('A customer’s vehicle needs a car or van driver.')
      }
      for (const id of ids) {
        const t = db.tasks.find(x => x.id === id)!
        t.driverId = d.id; t.status = 'assigned'; t.failReason = undefined
        const o = order(t.orderId)
        if (o.status === 'confirmed') { o.status = 'in_progress'; o.deadlineAt = null; stamp(o, `Assigned to ${d.name}`, u.name) }
      }
      log(u, 'Logistics', 'Assigned driver', `${ids.length} tasks to ${d.name}`)
      commit()
    },
    async updateTask(id, status, extra) {
      const u = me() ?? fail('Please sign in again.'), t = must(db.tasks.find(x => x.id === id), 'Task'), o = order(t.orderId)
      const mine = db.drivers.find(d => d.staffId === u.id)?.id === t.driverId
      if (!can(u.role, 'logistics') && !(u.role === 'driver' && mine)) fail('This task is not yours.')
      const vehicle = t.type === 'vehicle_pickup' || t.type === 'vehicle_return'
      if (vehicle && status === 'collected' && !(extra?.custody?.acknowledged && extra.custody.photos >= 4 && extra.custody.odometer > 0)) fail('Take 4 photos, record the odometer and get the customer’s acknowledgement first.')
      if (extra?.custody) t.custody = extra.custody
      if (status === 'completed' && extra?.otp !== t.otp) fail('The one-time code does not match. Ask the customer again.')
      if (status === 'failed') {
        t.failReason = reasoned(extra?.failReason ?? '')
        raise({ id: `fail-${t.id}-${Date.now()}`, type: 'failed_delivery', title: 'A delivery task failed', detail: `${o.no}: ${t.failReason}`, severity: 'high', link: '/logistics' }, 60)
      }
      t.status = status
      if (status === 'in_transit' && t.type === 'tyre_delivery' && canMove(o.status, 'out_for_delivery')) o.status = 'out_for_delivery'
      if (status === 'completed' && t.type === 'tyre_delivery' && canMove(o.status, 'fulfilled')) o.status = 'fulfilled'
      if ((status === 'received' || status === 'completed') && t.type === 'tyre_transfer' && canMove(o.status, 'ready')) o.status = 'ready'
      stamp(o, `${t.type.replaceAll('_', ' ')}: ${status.replaceAll('_', ' ')}`, u.name)
      log(u, 'Logistics', `Task ${status.replaceAll('_', ' ')}`, o.no, { reason: extra?.failReason })
      commit()
    },
    async moveClaim(id, status, note) {
      const u = need('warranty'), c = db.claims.find(x => x.id === id) ?? fail('That claim was not found.')
      if (!CLAIM_NEXT[c.status].includes(status)) fail('This claim cannot move to that state.')
      if (status === 'rejected' && !note) fail('Say why the claim is not accepted.')
      db.claims = db.claims.map(x => (x.id === id ? { ...x, status, history: [...x.history, { at: Date.now(), status, note: note || undefined }] } : x))
      log(u, 'Warranty', 'Moved warranty claim', c.no)
      commit()
    },
    async saveDriver(d) {
      const u = need('logistics')
      if (!d.licenceNo.trim()) fail('Enter the licence number.')
      db.drivers = db.drivers.map(x => (x.id === d.id ? d : x))
      log(u, 'Logistics', 'Saved driver papers', d.name)
      commit()
    },
    async decideOffer() { fail('Nothing is waiting for approval on sample data.') },
    async saveLocality(l) {
      const u = need('logistics')
      if (!l.name.trim() || !/^\d{6}$/.test(l.pin)) fail('Give a name and a 6-digit PIN.')
      if (!(l.lat > 6 && l.lat < 38 && l.lng > 68 && l.lng < 98)) fail('Enter a latitude and longitude inside India.')
      if (db.localities.some(x => x.id !== l.id && x.name.toLowerCase() === l.name.trim().toLowerCase() && x.pin === l.pin)) fail('This locality already exists.')
      db.localities = db.localities.some(x => x.id === l.id) ? db.localities.map(x => (x.id === l.id ? l : x)) : [...db.localities, l]
      log(u, 'Logistics', 'Saved locality', `${l.name} ${l.pin}`)
      commit()
    },
    async setLocalitiesServed(ids, served) {
      const u = need('logistics')
      db.localities = db.localities.map(l => (ids.includes(l.id) ? { ...l, served } : l))
      log(u, 'Logistics', served ? 'Switched areas on' : 'Switched areas off', `${ids.length} localities`)
      commit()
    },
    async importLocalities(rows) {
      const u = need('logistics')
      const have = new Set(db.localities.map(l => `${l.name.toLowerCase()}|${l.pin}`))
      const fresh = rows.filter(r => !have.has(`${r.name.toLowerCase()}|${r.pin}`))
      if (!fresh.length) fail('Every row is already in the list.')
      db.localities = [...db.localities, ...fresh]
      log(u, 'Logistics', 'Imported localities', `${fresh.length} added`)
      commit()
    },

    async slots() { return ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'] },
    async createJob(input) {
      const u = need('workshop'), c = must(db.customers.find(x => x.id === input.customerId), 'Customer'), fit = must(db.services.find(x => x.id === 'fitting'), 'Fitting service')
      const job = {
        customerId: c.id, customer: { name: c.name, phone: c.phone }, bay: input.bay, techId: input.techId, start: new Date(`${input.date}T${input.slot}`).getTime(), minutes: 45,
        vehicle: { ...c.vehicles[0], odometer: 0 }, services: [{ serviceId: fit.id, qty: input.tyres, price: fit.price, free: !c.firstOfferUsed, approved: true }],
      }
      if (!job.start) fail('Choose a date and time.')
      const end = job.start + job.minutes * MIN
      const overlap = (j: T.Job) => !['completed', 'no_show', 'refused', 'cancelled'].includes(j.status) && j.start < end && j.start + j.minutes * MIN > job.start
      if (db.jobs.some(j => j.bay === job.bay && overlap(j))) fail(`Bay ${job.bay} is taken at that time.`)
      if (db.jobs.some(j => j.techId === job.techId && overlap(j))) fail('That technician has another job then.')
      db.jobs = [...db.jobs, { ...job, id: uid('j'), status: 'scheduled', fitmentChecked: false, signedOff: false, preCheck: '' }]
      log(u, 'Workshop', 'Booked appointment', `Bay ${job.bay}`)
      commit()
    },
    async updateJob(id, patch) {
      const u = me() ?? fail('Please sign in again.'), j = must(db.jobs.find(x => x.id === id), 'Job')
      if (!can(u.role, 'workshop') && !(u.role === 'workshop' && j.techId === u.id)) fail('This job is not yours.')
      if (patch.status === 'in_progress' && !(patch.fitmentChecked ?? j.fitmentChecked)) fail('Check that the tyres fit the vehicle before starting.')
      const end = j.start + j.minutes * MIN
      const busy = (same: (x: T.Job) => boolean) => db.jobs.some(x => x.id !== j.id && same(x) && !['completed', 'no_show', 'refused', 'cancelled'].includes(x.status) && x.start < end && x.start + x.minutes * MIN > j.start)
      if (patch.bay && patch.bay !== j.bay && busy(x => x.bay === patch.bay)) fail(`Bay ${patch.bay} is taken at that time.`)
      if (patch.techId && patch.techId !== j.techId && busy(x => x.techId === patch.techId)) fail('That technician has another job then.')
      Object.assign(j, patch)
      if (patch.status === 'refused') raise({ id: 'ref-' + j.id, type: 'wrong_tyre', title: 'Fitment refused in the workshop', detail: j.preCheck || 'See the job card', severity: 'critical', link: '/workshop' }, 120)
      if (patch.status === 'no_show') raise({ id: 'noshow-' + j.id, type: 'missed_appointment', title: 'Appointment missed', detail: `${j.vehicle.reg} did not arrive`, severity: 'normal', link: '/workshop' }, 480)
      if (patch.status) log(u, 'Workshop', `Job ${patch.status.replaceAll('_', ' ')}`, j.vehicle.reg)
      commit()
    },
    async addJobService(id, serviceId, qty) {
      const u = me() ?? fail('Please sign in again.'), j = must(db.jobs.find(x => x.id === id), 'Job'), s = must(db.services.find(x => x.id === serviceId), 'Service')
      if (!can(u.role, 'workshop') && j.techId !== u.id) fail('This job is not yours.')
      if (j.services.some(x => x.serviceId === serviceId)) fail('That service is already on the job card.')
      j.services = [...j.services, { serviceId, qty, price: s.price, free: false, approved: null }]
      j.status = 'awaiting_approval'
      log(u, 'Workshop', 'Proposed extra work', `${j.vehicle.reg}: ${s.name}`)
      commit()
    },
    async decideJobService(id, index, approved) {
      const u = me() ?? fail('Please sign in again.'), j = must(db.jobs.find(x => x.id === id), 'Job')
      if (!can(u.role, 'workshop') && j.techId !== u.id) fail('This job is not yours.')
      j.services = j.services.map((s, i) => (i === index ? { ...s, approved } : s))
      if (j.status === 'awaiting_approval' && j.services.every(s => s.approved !== null)) j.status = j.fitmentChecked ? 'in_progress' : 'checked_in'
      log(u, 'Workshop', approved ? 'Customer approved work' : 'Customer declined work', j.vehicle.reg)
      commit()
    },
    async signOffJob(id) {
      const u = me() ?? fail('Please sign in again.'), j = must(db.jobs.find(x => x.id === id), 'Job')
      if (!can(u.role, 'workshop') && j.techId !== u.id) fail('This job is not yours.')
      if (!j.fitmentChecked) fail('The fitment check is not done.')
      if (j.services.some(s => s.approved === null)) fail('The customer has not decided on the extra work.')
      j.status = 'completed'; j.signedOff = true
      const o = db.orders.find(x => x.id === j.orderId)
      if (o && canMove(o.status, 'fulfilled')) { o.status = 'fulfilled'; stamp(o, 'Fitted and signed off', u.name) }
      const c = db.customers.find(x => x.id === j.customerId)
      if (c && j.services.some(s => s.free)) c.firstOfferUsed = true
      log(u, 'Workshop', 'Signed off job', j.vehicle.reg)
      commit()
    },
    async saveService(s) {
      const u = need('workshop')
      if (u.role !== 'owner') fail('Only the owner can change service prices.')
      if (!s.name.trim() || s.price < 0) fail('Give a name and a price of 0 or more.')
      const old = db.services.find(x => x.id === s.id)
      db.services = old ? db.services.map(x => (x.id === s.id ? s : x)) : [...db.services, s]
      log(u, 'Workshop', 'Saved service', s.name, old ? { before: inr(old.price), after: inr(s.price) } : {})
      commit()
    },

    async replyTicket(id, text, internal) {
      const u = need('customers.edit'), t = must(db.tickets.find(x => x.id === id), 'Ticket')
      if (!text.trim()) fail('Write a message first.')
      if (!internal) { const w = contentWarnings(text, db.partners); if (w.length) fail(`Customers can read this. ${w[0]}`) }
      t.messages = [...t.messages, { at: Date.now(), by: u.name, text: text.trim(), internal }]
      if (!internal && t.status === 'open') t.status = 'waiting'
      commit()
    },
    async updateTicket(id, patch) {
      const u = need('customers.edit'), t = must(db.tickets.find(x => x.id === id), 'Ticket')
      Object.assign(t, patch)
      log(u, 'Support', 'Updated ticket', t.no, { after: Object.values(patch).join(', ') })
      commit()
    },

    async saveBanner(b) {
      const u = need('marketing')
      if (!b.title.trim()) fail('Give the banner a title.')
      const w = contentWarnings(`${b.title} ${b.body}`, db.partners)
      if (w.length) fail(w[0])
      db.banners = db.banners.some(x => x.id === b.id) ? db.banners.map(x => (x.id === b.id ? b : x)) : [b, ...db.banners]
      log(u, 'Marketing', 'Saved banner', b.title, { after: b.active ? 'live' : 'off' })
      commit()
    },
    async saveCoupon(c) {
      const u = need('marketing')
      if (!/^[A-Z0-9]{4,16}$/.test(c.code)) fail('Use 4 to 16 capital letters and numbers for the code.')
      if (db.coupons.some(x => x.id !== c.id && x.code === c.code)) fail('That code is already used.')
      if (!(c.max > 0)) fail('Set a redemption limit.')
      if (c.to <= c.from) fail('The end date must be after the start.')
      if (c.kind === 'pct' && !(c.value > 0 && c.value <= 50)) fail('A percentage must be between 1 and 50.')
      if (c.kind === 'flat' && !(c.value > 0 && c.value <= R(5000))) fail('A flat discount must be up to ₹5,000.')
      db.coupons = db.coupons.some(x => x.id === c.id) ? db.coupons.map(x => (x.id === c.id ? c : x)) : [c, ...db.coupons]
      log(u, 'Marketing', 'Saved coupon', c.code, { after: c.active ? 'live' : 'off' })
      commit()
    },

    async setSettlement(id, status, bankRef) {
      const u = need('finance.prepare'), s = must(db.settlements.find(x => x.id === id), 'Settlement')
      if (s.status === 'paid') fail('A paid settlement cannot be edited. Post an adjustment instead.')
      if (status === 'paid' && !bankRef?.trim()) fail('Enter the bank reference.')
      const before = s.status
      s.status = status; if (bankRef) s.bankRef = bankRef.trim()
      log(u, 'Finance', `Settlement ${status.replace('_', ' ')}`, partner(s.partnerId).name, { before, after: `${status}, ${inr(s.amount)}` })
      commit()
    },
    async reconcile() {
      need('finance.view')
      return { checked: db.ledger.filter(e => e.type === 'charge').length, issues: db.mismatches.filter(m => m.status === 'open').map(m => ({ kind: m.what, ref: order(m.orderId).no, detail: `Gateway ${inr(m.gateway)}, ledger ${inr(m.ledger)}` })) }
    },
    async postAdjustment(a) {
      const u = need('finance.prepare'), o = must(db.orders.find(x => x.no.toLowerCase() === a.orderNo.trim().toLowerCase()), 'Order'), r = reasoned(a.reason)
      if (!(a.amount > 0)) fail('Enter an amount above zero.')
      post(o, 'adjustment', a.amount, `${a.debit} to ${a.credit}: ${r}`, a.partnerId)
      log(u, 'Finance', 'Posted adjustment entry', o.no, { reason: r, after: inr(a.amount) })
      commit()
    },
    async adjustMismatch(id, note) {
      const u = need('finance.prepare'), m = must(db.mismatches.find(x => x.id === id), 'Mismatch'), r = reasoned(note), o = order(m.orderId)
      if (m.status !== 'open') fail('Already adjusted.')
      post(o, 'adjustment', m.gateway - m.ledger, `Reconciliation: ${r}`)
      m.status = 'adjusted'; m.note = r
      db.exceptions = db.exceptions.map(e => (e.id === 'ex-mm1' && id === 'mm-1' ? { ...e, status: 'resolved', resolution: r } : e))
      log(u, 'Finance', 'Posted adjustment entry', o.no, { reason: r, after: inr(m.gateway - m.ledger) })
      commit()
    },

    async inviteStaff(s) {
      const u = need('team')
      if (!s.name.trim() || !/^\S+@\S+\.\S+$/.test(s.email)) fail('Give a name and a valid email.')
      if (db.staff.some(x => x.email.toLowerCase() === s.email.toLowerCase())) fail('Someone already uses that email.')
      db.staff = [...db.staff, { ...s, id: uid('u'), active: true, mfa: ['owner', 'ops', 'accounts'].includes(s.role), lastSeen: null, invitedAt: Date.now() }]
      log(u, 'People', 'Invited', `${s.name} as ${s.role}`)
      commit()
      return null
    },
    async setStaff(id, patch, reason) {
      const u = need('team'), s = must(db.staff.find(x => x.id === id), 'Person'), r = reasoned(reason)
      const losingOwner = s.role === 'owner' && ((patch.role && patch.role !== 'owner') || patch.active === false)
      if (losingOwner && db.staff.filter(x => x.role === 'owner' && x.active).length < 2) fail('There must always be one active owner.')
      if (s.id === u.id && (patch.active === false || patch.role)) fail('You cannot change your own access.')
      const before = `${s.role}, ${s.active ? 'active' : 'disabled'}, limit ${inr(s.refundLimit)}`
      Object.assign(s, patch)
      if (patch.role) s.mfa = ['owner', 'ops', 'accounts'].includes(patch.role)
      log(u, 'People', 'Changed access', s.name, { reason: r, before, after: `${s.role}, ${s.active ? 'active' : 'disabled'}, limit ${inr(s.refundLimit)}` })
      commit()
    },

    async updateSettings(patch, reason) {
      const u = need('settings'), r = reasoned(reason), next = { ...db.settings, ...patch }
      if (next.sameDay.bufferMin < 30) fail('The same-day buffer cannot be under 30 minutes.')
      if (next.pickup.radiusKm <= 0 || next.pickup.fee < 0) fail('Check the pickup fee and radius.')
      if (next.delivery.slabs.some(x => x.perTyre < R(50))) fail('Tyre delivery cannot go below ₹50 per tyre.')
      const changed = Object.keys(patch) as (keyof T.Settings)[]
      const show = (s: T.Settings) => changed.map(k => `${k}: ${k === 'logo' ? (s[k] ? 'custom' : 'default') : JSON.stringify(s[k])}`).join('; ')
      log(u, 'Settings', 'Changed settings', changed.join(', '), { reason: r, before: show(db.settings), after: show(next) })
      db.settings = next
      commit()
    },
    async resetSample() {
      need('settings')
      db = seed()
      commit()
    },
  }
  return api
}

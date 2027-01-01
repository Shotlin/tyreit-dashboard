/* DashboardApi over Tyre It Backend (contract v1, 1.1). The server enforces every rule; this file fetches what the
   signed-in role may read, maps it onto the screens' types, and turns each command into a call followed by a reload.
   Where the server does not send something, the field is left empty rather than guessed. */
import type { Challenge, DashboardApi } from './api'
import { createHttp, HttpError, type ServerUser } from './http'
import type * as T from './types'

const MIN = 60000, DAY = 86400000
const CITY = 'Jhansi'
const fail = (m: string): never => { throw new HttpError(m, 'CLIENT', 0) }
const ms = (s: string | null | undefined) => (s ? new Date(s).getTime() : 0)
/** A day and a slot ("10:00" or "12:00-15:00") as Indian time. */
const slotAt = (date: string, slot = '00:00') => new Date(`${date}T${slot.match(/\d{2}:\d{2}/)?.[0] ?? '00:00'}:00+05:30`).getTime()
const day = (t: number) => (t ? new Date(t + 330 * MIN).toISOString().slice(0, 10) : undefined)
const phoneIn = (p: string) => { const d = p.replace(/[^\d+]/g, ''); return d.startsWith('+') ? d : `+91${d.slice(-10)}` }
/** Drops empty values: optional fields are left out of a request, never sent blank. */
const clean = <X extends object>(o: X) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<X>
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const ROLE: Record<string, T.Role> = { owner: 'owner', ops: 'ops', accounts: 'accounts', driver: 'driver', technician: 'workshop' }
const CHECK: Record<T.KycKey, string> = { entity: 'legalEntity', gst: 'gstin', dealership: 'dealershipEvidence', paymentKyc: 'paymentKyc', pickupLocation: 'pickupLocation' }
const SCOPE = { sku: 'sku', brand_band: 'band', brand: 'brand', global: 'global' } as const
const REQUEST_KIND: Record<string, T.ChangeRequest['kind']> = { return: 'return', replacement: 'replace', size_exchange: 'modify' }
const EXCEPTION_TITLE: Record<string, string> = {
  payment_pending: 'Payment still pending', payment_mismatch: 'Payment does not match', late_payment: 'Payment arrived late',
  stale_stock: 'Stock not updated', partner_rejected: 'Partner could not supply', missed_sla: 'Time limit missed',
  cancellation_refund: 'Refund to check', wrong_tyre: 'Wrong tyre', missed_appointment: 'Appointment missed',
  failed_delivery: 'Delivery or pickup failed', no_partner: 'No partner for this order',
}

const emptySettings = (): T.Settings => ({
  businessName: 'Tyre It', supportPhone: '', grievanceOfficer: '', whatsappNumber: '',
  sameDay: { enabled: true, bufferMin: 30, cutoffHour: 18 }, pickup: { fee: 12900, radiusKm: 15 },
  delivery: { minPerTyre: 5000, slabs: [] }, pricing: { marginFloor: 0, gatewayPct: 0, rounding: 'near9' },
  refunds: { opsLimit: 0 }, sla: { confirmMin: 120, assignMin: 30, stockStaleHours: 72, holdMin: 10, ticketHours: 24 },
  returnsPolicy: '', conditionsEnabled: ['new'], logo: null,
})
const emptyDb = (): T.Db => ({
  version: 0, seededAt: Date.now(), ready: false, staff: [], partners: [], brands: [], products: [], offers: [], rules: [], orders: [],
  refunds: [], exceptions: [], tasks: [], drivers: [], services: [], jobs: [], tickets: [], customers: [], localities: [], ledger: [],
  settlements: [], mismatches: [], banners: [], coupons: [], imports: [], settings: emptySettings(), audit: [], claims: [],
})

export function createServerApi(base: string): DashboardApi {
  const listeners = new Set<() => void>()
  let db = emptyDb(), raw: Record<string, any> = {}, user: T.Staff | null = null
  let chain: Promise<void> = Promise.resolve(), busy = 0, fullAt = 0, loadedAt = 0

  const emit = () => listeners.forEach(l => l())
  const http = createHttp(base, () => { reset(); emit() })
  const reset = () => { raw = {}; user = null; db = emptyDb() }
  const staffFrom = (u: ServerUser): T.Staff => {
    const role = ROLE[u.role] ?? fail('This sign-in is for Tyre It staff.')
    return { id: u.id, name: u.name, role, phone: u.phone, email: '', active: true, mfa: ['owner', 'ops', 'accounts'].includes(role), refundLimit: 0, lastSeen: Date.now() }
  }
  if (http.session) user = staffFrom(http.session.user)

  // ---------------------------------------------------------------- reading
  const items = (path: string) => () => http.get(path).then(r => r.items)
  /** What each role asks for. `live` sources are polled; the rest reload after a change or every few minutes. */
  function sources(role: T.Role): [key: string, live: boolean, get: () => Promise<any>][] {
    const config: [string, boolean, () => Promise<any>] = ['config', false, () => http.get('/v1/config')]
    if (role === 'driver') return [config, ['tasks', true, items('/v1/driver/tasks')]]
    if (role === 'workshop') return [config, ['jobs', true, items('/v1/admin/jobs')]]
    const office: [string, boolean, () => Promise<any>][] = [
      config,
      ['orders', true, () => http.all('/v1/admin/orders', 1000)],
      ['changes', true, items('/v1/admin/change-requests')],
      ['exceptions', true, async () => [...(await http.get('/v1/admin/exceptions?status=open')).items, ...(await http.get('/v1/admin/exceptions?status=resolved').catch(() => ({ items: [] }))).items]],
      ['refunds', true, items('/v1/admin/refunds')],
      ['tickets', true, items('/v1/admin/tickets')],
      ['settings', false, items('/v1/admin/settings')],
      ['brands', false, items('/v1/brands')],
      ['assignments', false, items('/v1/admin/assignments?history=true')],
      ['partners', false, items('/v1/admin/partners')],
      ['products', false, () => http.all('/v1/admin/products', 5000)],
      ['offers', true, () => http.all('/v1/admin/offers', 5000)],
      ['rules', false, items('/v1/admin/price-rules')],
      ['localities', false, items('/v1/admin/localities')],
      ['imports', false, items('/v1/admin/products/imports')],
      ['coupons', false, items('/v1/admin/coupons')],
    ]
    if (role !== 'accounts') office.push(['customers', false, () => http.all('/v1/admin/customers', 2000)], ['tasks', true, items('/v1/admin/tasks')], ['drivers', false, items('/v1/admin/drivers')], ['jobs', true, items('/v1/admin/jobs')])
    if (role !== 'accounts') office.push(['claims', true, items('/v1/admin/warranty-claims')])
    if (role === 'ops') office.push(['directory', false, items('/v1/admin/staff/directory')])
    if (role !== 'ops') office.push(['ledger', false, () => http.all('/v1/admin/finance/ledger', 5000)], ['settlements', false, items('/v1/admin/finance/settlements')])
    if (role === 'owner') office.push(['staff', false, items('/v1/admin/staff')], ['audit', false, () => http.all('/v1/admin/audit', 500)])
    return office
  }

  function load(all: boolean): Promise<void> {
    busy++
    chain = chain.then(async () => {
      if (!user) return
      const who = user.id, got: Record<string, any> = {}, problems: string[] = []
      const full = all || Date.now() - fullAt > 5 * MIN
      await Promise.all(sources(user.role).filter(([, live]) => full || live).map(async ([key, , get]) => {
        try { got[key] = await get() }
        catch (e) {
          const code = e instanceof HttpError ? e.code : ''
          if (code !== 'FORBIDDEN') problems.push(e instanceof Error ? e.message : String(e))
        }
      }))
      if (user?.id !== who) return
      raw = { ...raw, ...got }
      if (full) fullAt = Date.now()
      loadedAt = Date.now()
      try { db = { ...build(), problem: [...new Set(problems)][0] } }
      catch (e) { db = { ...db, ready: true, problem: `Could not read the server’s answer: ${e instanceof Error ? e.message : e}` } }
      emit()
    }).finally(() => { busy-- })
    return chain
  }

  // ---------------------------------------------------------------- mapping
  function build(): T.Db {
    const me = user!
    const s: Record<string, any> = Object.fromEntries((raw.settings ?? []).map((x: any) => [x.key, x.value]))
    const c = raw.config ?? {}
    const out = emptyDb()
    out.ready = true
    out.seededAt = Date.now()

    out.settings = {
      ...out.settings,
      supportPhone: s.support_phone ?? c.supportPhone ?? '', whatsappNumber: s.whatsapp_number ?? c.whatsappNumber ?? '',
      grievanceOfficer: s.grievance_contact ?? c.grievanceContact ?? '',
      sameDay: { enabled: true, bufferMin: s.same_day_buffer_minutes ?? c.sameDayBufferMinutes ?? 30, cutoffHour: 18 },
      pickup: { fee: s.pickup_fee_paise ?? c.pickupFeePaise ?? 12900, radiusKm: s.pickup_radius_km ?? c.pickupRadiusKm ?? 15 },
      delivery: { minPerTyre: s.delivery_min_per_tyre_paise ?? c.deliveryMinPerTyrePaise ?? 5000, slabs: (s.delivery_slabs ?? c.deliverySlabs ?? []).map((x: any) => ({ km: x.uptoKm, perTyre: x.perTyrePaise })) },
      pricing: { marginFloor: s.min_margin_paise ?? 0, gatewayPct: 0, rounding: 'near9' },
      refunds: { opsLimit: s.refund_approval_limit_paise ?? 0 },
      sla: { ...out.settings.sla, confirmMin: s.confirmation_minutes ?? 120, stockStaleHours: s.stock_stale_hours ?? 72, holdMin: s.hold_minutes ?? c.holdMinutes ?? 10 },
      returnsPolicy: s.return_policy ?? c.returnPolicy ?? '',
      conditionsEnabled: s.conditions_enabled ?? c.conditions ?? ['new'],
    }

    out.services = (s.extras ?? c.extras ?? []).map((x: any): T.Service => ({ id: x.code, name: x.name, price: x.pricePaise, was: x.wasPaise ?? x.pricePaise, per: x.perTyre ? 'tyre' : 'vehicle', minutes: 0, active: true }))
    out.banners = (s.banners ?? c.banners ?? []).map((b: any, i: number): T.Banner => ({ id: `b-${i}`, title: b.title, body: b.body, placement: b.link ?? '', active: true, from: 0, to: 0 }))
    out.localities = (raw.localities ?? []).map((l: any): T.Locality => ({ id: l.id, name: l.name, pin: l.pin, lat: l.lat, lng: l.lng, served: l.active }))

    const assigns: any[] = raw.assignments ?? []
    const current = assigns.filter(a => !a.to)
    out.brands = (raw.brands ?? []).map((b: any): T.Brand => {
      const a = current.find(x => x.brandId === b.id)
      return {
        id: b.id, name: b.name, rank: b.sortRank, active: b.active, autoRoute: a ? !a.paused : false, locked: !!a?.locked,
        primaryPartnerId: a?.partnerId ?? null, territory: a?.city ?? CITY, effectiveFrom: ms(a?.from), preferred: 'partner',
        history: assigns.filter(x => x.brandId === b.id).map(x => ({ at: ms(x.from), partnerId: x.partnerId, by: '', note: x.locked ? 'Locked' : '' })),
      }
    }).sort((a: T.Brand, b: T.Brand) => a.rank - b.rank)

    const offers: any[] = raw.offers ?? []
    out.partners = (raw.partners ?? []).map((p: any): T.Partner => {
      const assigned = current.filter(a => a.partnerId === p.id).map(a => a.brandId)
      const stocked = offers.filter(o => o.partnerId === p.id).map(o => o.brandId)
      const tried = p.stats.accepted + p.stats.rejected
      return {
        id: p.id, name: p.legalName, gstin: p.gstin ?? '', contactName: p.users?.[0]?.name ?? '', phone: p.phone, address: p.address,
        localityId: p.localityId ?? '', lat: p.lat ?? 0, lng: p.lng ?? 0, status: p.status === 'draft' ? 'pending_review' : p.status,
        role: assigned.length ? 'primary' : 'backup', brandIds: [...new Set([...assigned, ...stocked])] as string[], isOwn: p.isOwnShowroom,
        kyc: Object.fromEntries(Object.entries(CHECK).map(([k, v]) => [k, !!p.checks?.[v]])) as T.Partner['kyc'],
        commissionPct: 0, terms: p.commissionTerms ?? '', settlementDays: p.settlementDays, slaMinutes: p.slaMinutes, accountRef: p.payoutAccountRef ?? '', warrantyNote: '',
        joinedAt: ms(p.createdAt),
        // -1: the server does not measure this yet.
        score: { acceptance: tried ? Math.round((p.stats.accepted / tried) * 100) : -1, confirmMins: p.stats.avgAcceptMinutes ?? -1, onTime: p.stats.readyOnTimePercent ?? -1, stockAccuracy: -1, returnRate: -1 },
      }
    })

    out.products = (raw.products ?? []).map((p: any): T.Product => ({
      id: p.id, sku: p.sku, brandId: p.brandId, name: p.name, pattern: p.pattern ?? '', kind: p.type, segment: p.segment, size: p.size,
      load: p.loadIndex ?? '', speed: p.speedRating ?? '', construction: p.construction === 'bias' ? 'Bias' : 'Radial', tubeless: p.tubeType === 'tubeless',
      season: p.use ?? '', condition: p.condition, mrp: p.mrpPaise, warrantyMonths: p.warrantyMonths ?? 0, active: p.active,
      hasImages: !!p.imageKey, compliance: true, fitment: [],
    }))
    out.offers = offers.map((o: any): T.Offer => ({
      id: o.id, productId: o.productId, partnerId: o.partnerId, net: o.netPricePaise, qty: o.onHand, reserved: o.reserved, quarantined: o.damaged,
      updatedAt: ms(o.stockUpdatedAt), leadHours: 0, sellAtMrp: o.sellAtMrp, ownerForcesDiscount: false,
      price: o.blockedReason ? null : o.pricePaise, override: o.overridePaise,
      status: o.status, proposedNet: o.proposedNetPricePaise, blocked: o.blockedReason,
    }))
    out.rules = (raw.rules ?? []).map((r: any): T.PriceRule => ({
      id: r.id, scope: SCOPE[r.scope as keyof typeof SCOPE], brandId: r.brandId ?? undefined, productId: r.productId ?? undefined,
      min: r.minNetPaise ?? undefined, max: r.maxNetPaise ?? undefined, mode: r.mode === 'percent' ? 'pct' : 'flat',
      value: r.mode === 'percent' ? r.value / 100 : r.value, effectiveFrom: ms(r.effectiveFrom),
      status: r.status === 'proposed' ? 'pending' : r.status === 'rejected' ? 'rejected' : r.active ? 'active' : 'archived',
      createdBy: '', note: '',
    }))

    const addressText = (a: any) => a ? [a.line, a.landmark, (raw.localities ?? []).find((x: any) => x.id === a.localityId)?.name, a.pin].filter(Boolean).join(', ') : ''
    const listing = new Map(out.offers.map(o => [`${o.productId}|${o.partnerId}`, o.id]))
    const changes: any[] = raw.changes ?? []
    out.orders = (raw.orders ?? []).map((o: any): T.Order => {
      const lines: T.OrderLine[] = []
      const subOrders: T.SubOrder[] = o.parts.map((part: any) => {
        const at = part.lines.map((l: any) => lines.push({
          id: l.id, productId: l.productId, offerId: listing.get(`${l.productId}|${part.partnerId}`) ?? '', qty: l.qty, unit: l.unitPricePaise,
          net: l.unitNetPaise, mrp: l.mrpPaise,
          // A part cancelled while the rest of the order goes on.
          cancelled: part.status === 'cancelled' && o.status !== 'cancelled',
        }) - 1)
        return {
          id: part.id, partnerId: part.partnerId, lines: at, status: part.status, held: part.held, rejectReason: part.rejectReason ?? undefined,
          accepted: part.status === 'rejected' ? false : ['accepted', 'ready', 'in_transit', 'fulfilled', 'completed'].includes(part.status) ? true : null,
        }
      })
      const createdAt = ms(o.createdAt)
      const request = changes.filter(x => x.orderId === o.id).sort((a, b) => ms(b.createdAt) - ms(a.createdAt))[0]
      return {
        id: o.id, no: o.number, customerId: o.customer.id, createdAt, status: o.status, fulfilment: o.service,
        sameDay: o.date === day(createdAt), promisedAt: slotAt(o.date, o.slot),
        deadlineAt: o.status === 'awaiting_confirmation' ? createdAt + out.settings.sla.confirmMin * MIN : null,
        localityId: o.address?.localityId ?? '', address: addressText(o.address), lines, subOrders,
        location: o.location ? { lat: o.location.lat, lng: o.location.lng, source: 'app' as const, at: createdAt } : undefined,
        vehicle: o.vehicle ? [o.vehicle.label, o.vehicle.year, o.vehicle.plate].filter(Boolean).join(' · ') : undefined,
        due: o.duePaise, total: o.bill.totalPaise, invoices: o.invoices.map((v: any) => ({ label: v.label, amount: v.amountPaise, number: v.number ?? undefined, url: v.url ?? undefined })),
        fees: { delivery: o.service === 'delivery' ? o.bill.serviceFeePaise : 0, pickup: o.service === 'pickup' ? o.bill.serviceFeePaise : 0, services: o.bill.fittingPaise + o.bill.extrasPaise },
        discount: o.bill.couponPaise ?? 0,
        payment: { status: o.paymentStatus, method: '', ref: '', paidAt: ms(o.events.find((e: any) => e.code === 'paid')?.at) || undefined },
        source: 'app',
        timeline: o.events.map((e: any) => ({ at: ms(e.at), label: e.message, by: e.actor })),
        request: request && {
          id: request.id, kind: REQUEST_KIND[request.type], note: request.reason + (request.note ? ` (${request.note})` : ''), at: ms(request.createdAt),
          status: request.status === 'requested' ? 'open' : request.status,
        },
      }
    })

    out.customers = (raw.customers ?? []).map((x: any): T.Customer => ({
      id: x.id, name: x.name ?? 'Customer', phone: x.phone, localityId: '', since: ms(x.createdAt), consent: { whatsapp: x.consentWhatsapp, marketing: false },
      vehicles: [], firstOfferUsed: x.orders > 0, totals: { orders: x.orders, spent: x.spentPaise },
    }))
    // Roles that cannot read the customer list still see the names that come with orders.
    const known = new Set(out.customers.map(x => x.id))
    for (const o of raw.orders ?? []) if (!known.has(o.customer.id)) {
      known.add(o.customer.id)
      out.customers.push({ id: o.customer.id, name: o.customer.name ?? 'Customer', phone: o.customer.phone, localityId: '', since: ms(o.createdAt), consent: { whatsapp: false, marketing: false }, vehicles: [], firstOfferUsed: true })
    }

    const staff: any[] = raw.staff ?? []
    out.staff = staff.length
      ? staff.filter(u => ROLE[u.role]).map(u => ({ ...staffFrom(u), active: u.active, refundLimit: u.refundLimitPaise ?? (u.role === 'owner' ? Number.MAX_SAFE_INTEGER : u.role === 'ops' ? out.settings.refunds.opsLimit : 0), lastSeen: null }))
      : raw.directory
        ? raw.directory.filter((u: any) => ROLE[u.role]).map((u: any): T.Staff => ({ id: u.id, name: u.name ?? 'Staff', role: ROLE[u.role], phone: u.id === me.id ? me.phone : '', email: '', active: u.active, mfa: false, refundLimit: u.role === 'ops' ? out.settings.refunds.opsLimit : 0, lastSeen: null }))
        : [me]

    out.refunds = (raw.refunds ?? []).map((r: any): T.Refund => ({ id: r.id, orderId: r.orderId, amount: r.amountPaise, reason: r.reason, at: ms(r.createdAt), status: r.status, requestedBy: '' }))

    out.exceptions = [
      ...(raw.exceptions ?? []).map((e: any): T.Exception => ({
        id: e.id, type: e.kind, title: EXCEPTION_TITLE[e.kind] ?? e.kind, detail: [e.orderNumber, e.detail].filter(Boolean).join(': '),
        severity: e.severity === 'high' ? 'critical' : e.severity === 'medium' ? 'high' : 'normal',
        openedAt: ms(e.createdAt), dueAt: ms(e.dueAt) || ms(e.createdAt) + DAY, assigneeId: e.assigneeId ?? undefined,
        status: e.status === 'open' ? 'open' : 'resolved', resolution: e.resolution ?? undefined,
        link: e.orderId ? `/orders/${e.orderId}` : e.kind === 'stale_stock' ? '/stock?view=stale' : '/exceptions',
      })),
      // Open return and exchange requests belong in the same queue.
      ...changes.filter(x => x.status === 'requested').map((x): T.Exception => ({
        id: `cr:${x.orderId}`, type: 'change_request', title: `Customer asks for ${x.type === 'size_exchange' ? 'a size exchange' : `a ${x.type}`}`,
        detail: `${out.orders.find(o => o.id === x.orderId)?.no ?? ''}: ${x.reason}`, severity: 'high', openedAt: ms(x.createdAt), dueAt: ms(x.createdAt) + 60 * MIN,
        status: 'open', link: `/orders/${x.orderId}`,
      })),
    ]

    const mine = me.role === 'driver'
    out.tasks = (raw.tasks ?? []).map((t: any): T.Task => {
      const got = t.proofs.find((p: any) => p.status === 'collected' && p.odometerKm != null)
      const failed = [...t.proofs].reverse().find((p: any) => p.status === 'failed')
      return {
        id: t.id, type: t.type, status: t.status, orderId: t.orderId, orderNo: t.orderNumber, driverId: t.driverId ?? undefined,
        scheduledAt: slotAt(...(t.scheduledFor.split(' ') as [string, string])), localityId: '', km: -1, otp: '',
        custody: got && { photos: got.photoUrls.length, odometer: got.odometerKm, fuel: got.fuel ?? '', damage: got.notes ?? '', acknowledged: true },
        failReason: t.status === 'failed' ? failed?.notes ?? undefined : undefined,
        contact: { name: t.contact?.name ?? 'Customer', phone: t.contact?.phone ?? '' }, from: t.from, to: t.to,
        point: t.lat != null ? { lat: t.lat, lng: t.lng } : undefined, notes: t.notes ?? undefined,
        items: t.items.map((i: any) => `${i.qty} × ${i.name.includes(i.size) ? i.name : `${i.name} ${i.size}`}${i.type === 'tube' ? ' (tube)' : ''}`).join(', '),
      }
    })

    out.drivers = mine
      ? [{ id: me.id, staffId: me.id, name: me.name, phone: me.phone, licenceNo: '', licenceUntil: 0, vehicle: '', insuredUntil: 0, available: true }]
      : (raw.drivers ?? []).map((d: any): T.Driver => ({
        id: d.userId, staffId: d.userId, name: d.name, phone: d.phone, licenceNo: d.licenceNumber ?? '', licenceUntil: d.licenceExpires ? slotAt(d.licenceExpires, '23:59') : 0,
        vehicle: d.vehicleType ?? '', vehicleNo: d.vehicleNumber ?? '', insuranceRef: d.insuranceRef ?? '', insuredUntil: d.insuranceExpires ? slotAt(d.insuranceExpires, '23:59') : 0,
        available: d.available !== false && d.active,
      }))

    out.jobs = (raw.jobs ?? []).map((j: any): T.Job => {
      const order = out.orders.find(o => o.id === j.orderId)
      const person = order && out.customers.find(x => x.id === order.customerId)
      const missed = j.status === 'cancelled' && j.notes?.startsWith('Did not arrive')
      return {
        id: j.id, orderId: j.orderId ?? undefined, customerId: order?.customerId ?? '',
        customer: { name: j.walkIn?.name ?? j.customerName ?? person?.name ?? 'App customer', phone: j.walkIn?.phone ?? person?.phone ?? '' },
        bay: parseInt(j.bay ?? '', 10) || 0, techId: j.technicianId ?? '', technicianName: j.technicianName ?? undefined,
        start: slotAt(j.date, j.slot), minutes: 45,
        status: missed ? 'no_show' : j.refusedFitmentReason && j.status !== 'completed' ? 'refused' : j.status,
        vehicle: { reg: j.walkIn?.vehicle ?? j.vehicle ?? order?.no ?? `Job ${j.id.slice(-5)}`, model: '', year: 0, odometer: j.odometerKm ?? 0 },
        preCheck: j.notes ?? '', fitmentChecked: j.fitmentVerified, signedOff: !!j.signedOffAt,
        services: j.lines.map((l: any) => ({ serviceId: l.id, name: l.name, qty: l.qty, price: l.qty ? Math.round(l.pricePaise / l.qty) : 0, free: l.pricePaise === 0, approved: l.approval === 'pending' ? null : l.approval !== 'declined' })),
      }
    })

    out.tickets = (raw.tickets ?? []).map((t: any): T.Ticket => ({
      id: t.id, no: t.number, orderId: t.orderId ?? undefined, customerId: out.orders.find(o => o.id === t.orderId)?.customerId ?? '',
      subject: (t.messages[0]?.body ?? t.topic).slice(0, 70), category: t.topic.replace('_', ' '),
      priority: t.priority === 'urgent' ? 'urgent' : t.priority === 'high' ? 'high' : 'normal',
      status: ['resolved', 'closed'].includes(t.status) ? 'closed' : t.escalated ? 'escalated' : t.status === 'waiting_customer' ? 'waiting' : 'open',
      createdAt: ms(t.createdAt), dueAt: null, assigneeId: t.assigneeId ?? undefined,
      messages: t.messages.map((m: any) => ({ at: ms(m.at), by: m.from === 'support' ? 'Support' : 'Customer or partner', text: m.body, internal: m.internal })),
    }))

    const numberToId = new Map(out.orders.map(o => [o.no, o.id]))
    out.ledger = (raw.ledger ?? []).flatMap((e: any): T.LedgerEntry[] => {
      const net = e.creditPaise - e.debitPaise, memo: string = e.memo ?? ''
      let type: T.LedgerType, amount = net
      if (e.account === 'platform_commission') type = 'commission'
      else if (e.account === 'delivery_income') type = 'delivery_income'
      else if (e.account === 'service_income') type = 'service_income'
      else if (e.account === 'marketing_expense' || e.account === 'refund_expense') type = 'expense'
      else if (e.account === 'supplier_payable') { type = memo.startsWith('payout') ? 'payout' : 'partner_net'; amount = -net }
      else if (e.account === 'gateway_clearing' && !memo.startsWith('payout')) { type = memo.startsWith('refund') ? 'refund' : 'charge'; amount = -net }
      else return []
      if (memo.startsWith('adjustment')) type = 'adjustment'
      return [{ id: e.id, at: ms(e.at), orderId: e.orderId ?? '', partnerId: e.partnerId ?? undefined, type, amount, note: memo }]
    })
    out.settlements = (raw.settlements ?? []).map((x: any): T.Settlement => ({
      id: x.id, partnerId: x.partnerId, amount: x.amountPaise, orderIds: [numberToId.get(x.orderNumber) ?? x.orderNumber],
      dueAt: x.expectedOn ? slotAt(x.expectedOn) : ms(x.createdAt) + (out.partners.find(p => p.id === x.partnerId)?.settlementDays ?? 2) * DAY,
      hold: x.holdText ?? undefined,
      status: x.status === 'settled' ? 'paid' : x.status === 'failed' ? 'on_hold' : x.status === 'processing' ? 'processing' : 'scheduled',
      bankRef: x.reference ?? undefined,
    }))
    out.coupons = (raw.coupons ?? []).map((x: any): T.Coupon => ({
      id: x.code, code: x.code, description: x.campaign ?? '', kind: x.kind === 'percent' ? 'pct' : 'flat', value: x.kind === 'percent' ? x.value / 100 : x.value,
      brandId: x.brandId ?? undefined, max: x.maxRedemptions ?? 0, used: x.used, funding: 'Platform', from: ms(x.startsAt), to: ms(x.endsAt), active: x.active, attribution: x.campaign ?? '',
    }))
    out.imports = (raw.imports ?? []).map((x: any): T.ImportBatch => ({
      id: x.id, at: ms(x.createdAt), by: '', file: `${x.rows} product${x.rows === 1 ? '' : 's'}`, rows: x.rows, errors: x.errors.length, products: [],
      status: x.status === 'applied' ? 'approved' : x.status,
    }))
    out.claims = (raw.claims ?? []).map((x: any): T.Claim => ({
      id: x.id, no: x.number, at: ms(x.at), status: x.status, partnerName: x.partnerName, tyre: x.tyreName, size: x.size ?? undefined, weekCode: x.weekCode ?? undefined,
      serial: x.serial ?? undefined, damage: x.damage, notes: x.notes ?? undefined, orderNo: x.orderNumber ?? undefined,
      customer: x.customerName || x.customerPhone ? { name: x.customerName ?? undefined, phone: x.customerPhone ?? undefined } : undefined,
      photos: x.photos.map((p: any) => p.url), history: x.history.map((h: any) => ({ at: ms(h.at), status: h.status, note: h.note ?? undefined })),
    }))
    const names = new Map(staff.map(u => [u.id, u.name]))
    out.audit = (raw.audit ?? []).map((a: any): T.Audit => ({
      id: a.id, at: ms(a.at), actorId: a.actorId ?? '', actor: names.get(a.actorId) ?? a.actorRole ?? 'System', role: ROLE[a.actorRole] ?? a.actorRole ?? '',
      area: a.entity, action: a.action.replaceAll('.', ' ').replaceAll('_', ' '), target: numberToId.size ? out.orders.find(o => o.id === a.entityId)?.no ?? out.partners.find(p => p.id === a.entityId)?.name ?? a.entityId ?? '' : a.entityId ?? '',
      reason: a.reason ?? undefined, before: a.detail?.before ? JSON.stringify(a.detail.before) : undefined, after: a.detail?.after ? JSON.stringify(a.detail.after) : undefined,
    }))
    return out
  }

  // ---------------------------------------------------------------- writing
  /** Run a command, then reload, so the screen shows what the server now holds (including on a refusal). */
  async function act<X>(fn: () => Promise<X>): Promise<X> {
    try { return await fn() } finally { await load(true) }
  }
  const find = <X extends { id: string }>(list: X[], id: string, what: string): X => list.find(x => x.id === id) ?? fail(`${what} was not found. Refresh and try again.`)
  const orderByNo = (no: string) => db.orders.find(o => o.no.toLowerCase() === no.trim().toLowerCase()) ?? fail(`No order ${no.trim()} is loaded.`)
  const partnerChecks = (id: string) => raw.partners?.find((p: any) => p.id === id)?.checks ?? {}
  const openRequest = (orderId: string) => (raw.changes ?? []).find((x: any) => x.orderId === orderId && x.status === 'requested') ?? fail('There is no open request on this order.')
  const setting = (key: string, value: unknown, reason: string) => http.put(`/v1/admin/settings/${key}`, { value, reason })
  const coords = (text: string) => {
    const m = text.match(/(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})/) ?? text.match(/q=(-?\d+\.\d+),(-?\d+\.\d+)/) ?? fail('Paste the WhatsApp location link or “latitude, longitude”.')
    return { lat: Number(m[1]), lng: Number(m[2]) }
  }
  async function preview(orderId: string, productId: string, qty: number) {
    return http.post(`/v1/admin/orders/${orderId}/modify/preview`, { items: [{ productId, qty }] })
  }
  async function signedIn(t: any): Promise<T.Staff> {
    const next = staffFrom(t.user)
    reset()
    http.save({ accessToken: t.accessToken, refreshToken: t.refreshToken, user: t.user })
    user = next
    emit()
    await load(true)
    return next
  }

  if (user) load(true)
  setInterval(() => { if (user && !busy && document.visibilityState === 'visible') load(false) }, 30000)

  return {
    sample: false,
    serverAuth: {
      async password(phone, password): Promise<Challenge | T.Staff> {
        const r = await http.post('/v1/auth/staff/login', { phone: phoneIn(phone), password })
        if (r.session) return signedIn(r.session)
        return { id: r.challengeId, kind: 'staff', devCode: r.devCode }
      },
      async phoneCode(phone): Promise<Challenge> {
        const r = await http.post('/v1/auth/otp/request', { phone: phoneIn(phone), audience: 'staff' })
        return { id: r.requestId, kind: 'phone', devCode: r.devCode }
      },
      async verify(ch, code) {
        return signedIn(ch.kind === 'staff'
          ? await http.post('/v1/auth/staff/mfa', { challengeId: ch.id, code: code.trim() })
          : await http.post('/v1/auth/otp/verify', { requestId: ch.id, code: code.trim() }))
      },
    },
    snapshot: () => db,
    subscribe: l => { listeners.add(l); return () => void listeners.delete(l) },
    refresh: () => { if (user && !busy && Date.now() - loadedAt > 10000) load(false) },
    me: () => user,
    signIn: async () => fail('Sign in with your phone number.'),
    signOut() {
      if (http.session) http.post('/v1/auth/logout', { refreshToken: http.session.refreshToken }).catch(() => {})
      http.save(null); reset(); emit()
    },

    steps: o => (o.status === 'awaiting_confirmation' ? ['awaiting_payment'] : o.status === 'fulfilled' ? ['completed'] : []),
    advanceOrder: (id, to) => act(async () => {
      const o = find(db.orders, id, 'Order')
      if (to === 'completed') await http.post(`/v1/admin/orders/${id}/complete`)
      else if (to === 'awaiting_payment') {
        for (const part of o.subOrders.filter(p => p.status === 'awaiting_confirmation')) await http.post(`/v1/admin/orders/${id}/parts/${part.id}/confirm-stock`, { available: true })
      } else fail('The service partner or driver records this step.')
    }),
    releasePart: (orderId, subId) => act(async () => { await http.post(`/v1/admin/orders/${orderId}/parts/${subId}/release`) }),
    async previewModify(orderId, o) {
      const r = await preview(orderId, o.productId, o.qty)
      return { delta: r.differencePaise, message: r.message }
    },
    completeRequest: (orderId, note) => act(async () => {
      const q = (raw.changes ?? []).find((x: any) => x.orderId === orderId && x.status === 'approved') ?? fail('There is no approved request to complete.')
      await http.post(`/v1/admin/change-requests/${q.id}/decide`, { status: 'completed', note })
    }),
    simulatePayment: async () => fail('Only the payment provider can confirm a payment.'),
    rejectSubOrder: (orderId, subId, reason) => act(async () => {
      await http.post(`/v1/admin/orders/${orderId}/parts/${subId}/confirm-stock`, { available: false, reason })
    }),
    rerouteSubOrder: (orderId, subId, partnerId, o) => act(async () => {
      const order = find(db.orders, orderId, 'Order'), part = order.subOrders.find(p => p.id === subId) ?? fail('That part of the order was not found.')
      const net = o.quotedNet ?? part.lines.reduce((t, i) => {
        const line = order.lines[i], f = db.offers.find(x => x.partnerId === partnerId && x.productId === line.productId)
        return t + (f ?? fail('That partner does not list every tyre on this part.')).net * line.qty
      }, 0)
      await http.post(`/v1/admin/orders/${orderId}/parts/${subId}/reassign`, clean({ partnerId, netPricePaise: net, reason: o.reason, customerApproval: o.customerApproved ? 'Customer agreed, recorded by staff' : undefined }))
    }),
    cancelOrder: (orderId, reason) => act(async () => { await http.post(`/v1/admin/orders/${orderId}/cancel`, { reason }) }),
    modifyOrder: (orderId, o) => act(async () => {
      const p = await preview(orderId, o.productId, o.qty)
      await http.post(`/v1/admin/orders/${orderId}/modify/${p.modificationId}/confirm`, { reason: o.reason })
    }),
    decideRequest: (orderId, approve, note) => act(async () => {
      await http.post(`/v1/admin/change-requests/${openRequest(orderId).id}/decide`, { status: approve ? 'approved' : 'rejected', note })
    }),
    setOrderLocation: (orderId, text) => act(async () => { await http.put(`/v1/admin/orders/${orderId}/location`, coords(text)) }),
    addOrderNote: (orderId, note) => act(async () => { await http.post(`/v1/admin/orders/${orderId}/notes`, { note }) }),

    requestRefund: (orderId, amount, reason) => act(async () => { await http.post('/v1/admin/refunds', { orderId, amountPaise: amount, reason }) }),
    decideRefund: (id, approve, reason) => act(async () => { await http.post(`/v1/admin/refunds/${id}/decide`, { approve, reason }) }),
    processRefund: id => act(async () => { await http.post(`/v1/admin/refunds/${id}/retry`) }),

    assignExceptions: (ids, staffId) => act(async () => {
      for (const id of ids.filter(x => !x.startsWith('cr:'))) await http.patch(`/v1/admin/exceptions/${id}`, { assigneeId: staffId })
    }),
    resolveExceptions: (ids, note) => act(async () => {
      if (ids.some(x => x.startsWith('cr:'))) fail('Open the order to approve or decline a customer’s request.')
      for (const id of ids) await http.post(`/v1/admin/exceptions/${id}/resolve`, { resolution: note })
    }),

    createPartner: p => act(async () => {
      const made = await http.post('/v1/admin/partners', clean({
        legalName: p.name, gstin: p.gstin, phone: phoneIn(p.phone), address: p.address, localityId: p.localityId, lat: p.lat, lng: p.lng,
        payoutAccountRef: user?.role === 'owner' ? p.accountRef : undefined, slaMinutes: p.slaMinutes, settlementDays: p.settlementDays,
        commissionTerms: p.commissionPct ? `${p.commissionPct}% commission` : undefined,
        checks: Object.fromEntries(Object.entries(CHECK).map(([k, v]) => [v, p.kyc[k as T.KycKey]])),
      }))
      // The contact person becomes the first sign-in for the partner app.
      if (p.contactName.trim()) await http.post(`/v1/admin/partners/${made.id}/users`, { phone: phoneIn(p.phone), name: p.contactName.trim() }).catch(() => {})
      return made.id as string
    }),
    setKyc: (id, key, ok) => act(async () => { await http.patch(`/v1/admin/partners/${id}`, { checks: { ...partnerChecks(id), [CHECK[key]]: ok } }) }),
    approvePartner: id => act(async () => { await http.post(`/v1/admin/partners/${id}/status`, { status: 'active' }) }),
    setPartnerStatus: (id, status, reason) => act(async () => { await http.post(`/v1/admin/partners/${id}/status`, { status: status === 'rejected' ? 'draft' : status, reason }) }),
    updatePartner: (id, patch) => act(async () => {
      const body = clean({
        legalName: patch.name, gstin: patch.gstin, phone: patch.phone && phoneIn(patch.phone), address: patch.address, localityId: patch.localityId,
        lat: patch.lat, lng: patch.lng, payoutAccountRef: patch.accountRef, settlementDays: patch.settlementDays, slaMinutes: patch.slaMinutes, commissionTerms: patch.terms,
      })
      if (!Object.keys(body).length) fail('The server does not store that detail yet.')
      await http.patch(`/v1/admin/partners/${id}`, body)
    }),
    assignBrand: (brandId, partnerId, reason) => act(async () => {
      const b = find(db.brands, brandId, 'Brand')
      await http.put('/v1/admin/assignments', clean({ brandId, city: b.territory || CITY, partnerId, locked: b.locked || undefined, reason }))
    }),
    setAutoRoute: (brandId, on, reason) => act(async () => {
      const a = (raw.assignments ?? []).find((x: any) => x.brandId === brandId && !x.to) ?? fail('Give this brand a primary partner first.')
      await http.post(`/v1/admin/assignments/${a.id}/pause`, clean({ paused: !on, reason }))
    }),
    rankBrand: (brandId, dir) => act(async () => {
      const list: any[] = [...(raw.brands ?? [])].sort((a, b) => a.sortRank - b.sortRank), i = list.findIndex(b => b.id === brandId), j = i + dir
      if (i < 0 || j < 0 || j >= list.length) return
      ;[list[i], list[j]] = [list[j], list[i]]
      for (const [rank, b] of list.entries()) if (b.sortRank !== rank + 1) await http.post('/v1/admin/brands', clean({ id: b.id, name: b.name, tagline: b.tagline, sortRank: rank + 1, active: b.active }))
    }),

    saveProduct: p => act(async () => {
      const old = raw.products?.find((x: any) => x.id === p.id)
      if (old && old.sku !== p.sku) fail('The product code (SKU) cannot be changed.')
      await http.post('/v1/admin/products', clean({
        sku: p.sku, brandId: p.brandId, name: p.name, pattern: p.pattern, type: p.kind, condition: p.condition, segment: p.segment, size: p.size,
        construction: old && !old.construction ? undefined : p.construction.toLowerCase(), loadIndex: p.load, speedRating: p.speed,
        tubeType: p.tubeless ? 'tubeless' : 'tube', use: p.season, warrantyMonths: p.warrantyMonths, warrantyTerms: old?.warrantyTerms,
        origin: old?.origin, description: old?.description, imageKey: old?.imageKey, mrpPaise: p.mrp, active: p.active,
      }))
    }),
    setProductsActive: (ids, active, reason) => act(async () => {
      for (const id of ids) await http.patch(`/v1/admin/products/${id}`, clean({ active, reason }))
    }),
    stageImport: (_file, products) => act(async () => {
      if (!products.length) fail('There are no valid rows to stage.')
      const head = ['sku', 'brandId', 'name', 'pattern', 'type', 'condition', 'segment', 'size', 'construction', 'loadIndex', 'speedRating', 'tubeType', 'use', 'warrantyMonths', 'mrpPaise']
      const cell = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
      const rows = products.map(p => [p.sku, p.brandId, p.name, p.pattern, p.kind, p.condition, p.segment, p.size, p.construction.toLowerCase(), p.load, p.speed, p.tubeless ? 'tubeless' : 'tube', p.season, p.warrantyMonths, p.mrp].map(cell).join(','))
      await http.post('/v1/admin/products/imports', { csv: [head.join(','), ...rows].join('\n') })
    }),
    approveImport: id => act(async () => { await http.post(`/v1/admin/products/imports/${id}/approve`) }),
    rejectImport: id => act(async () => { await http.post(`/v1/admin/products/imports/${id}/reject`) }),
    rollbackImport: id => act(async () => { await http.post(`/v1/admin/products/imports/${id}/rollback`) }),

    adjustStock: (offerId, qty, quarantined, reason) => act(async () => { await http.post(`/v1/admin/offers/${offerId}/stock`, { onHand: qty, damaged: quarantined, reason }) }),
    reconfirmStock: ids => act(async () => { for (const id of ids) await http.post(`/v1/admin/offers/${id}/reconfirm`) }),
    decideOffer: (offerId, approve, reason) => act(async () => {
      const f = find(db.offers, offerId, 'Listing')
      const body = f.status === 'pending_approval' ? { status: approve ? 'active' : 'rejected' }
        : f.proposedNet != null ? { netPricePaise: approve ? f.proposedNet : f.net } : fail('Nothing on this listing is waiting.')
      await http.patch(`/v1/admin/offers/${offerId}`, { ...body, reason })
    }),

    proposeRule: rule => act(async () => {
      await http.post('/v1/admin/price-rules', clean({
        scope: rule.scope === 'band' ? 'brand_band' : rule.scope, brandId: rule.brandId, productId: rule.productId, minNetPaise: rule.min, maxNetPaise: rule.max,
        mode: rule.mode === 'pct' ? 'percent' : 'fixed', value: rule.mode === 'pct' ? Math.round(rule.value * 100) : rule.value,
        effectiveFrom: rule.effectiveFrom > Date.now() + MIN ? new Date(rule.effectiveFrom).toISOString() : undefined,
      }))
    }),
    decideRule: (id, approve, reason) => act(async () => { await http.post(`/v1/admin/price-rules/${id}/decide`, { approve, reason }) }),
    archiveRule: id => act(async () => { await http.del(`/v1/admin/price-rules/${id}`) }),
    setMrpChoice: (ids, patch, reason) => act(async () => {
      const sellAtMrp = patch.ownerForcesDiscount ? false : patch.sellAtMrp
      if (sellAtMrp === undefined) return
      for (const id of ids) await http.patch(`/v1/admin/offers/${id}`, { sellAtMrp, reason })
    }),

    assignTasks: (ids, driverId) => act(async () => { for (const id of ids) await http.post(`/v1/admin/tasks/${id}/assign`, { driverId }) }),
    updateTask: (taskId, status, extra) => act(async () => {
      const fileIds: string[] = []
      for (const f of extra?.photos ?? []) fileIds.push(await http.upload(f))
      const c = extra?.custody
      await http.post(`/v1/driver/tasks/${taskId}/status`, clean({
        status, otp: extra?.otp, odometerKm: c?.odometer ?? extra?.odometer, fuel: c?.fuel,
        notes: extra?.failReason ?? (c && [c.damage, c.keys ? `${c.keys} key(s) received` : ''].filter(Boolean).join('. ')),
        fileIds: fileIds.length ? fileIds : undefined, customerAuthorised: c?.acknowledged,
      }))
    }),
    saveDriver: d => act(async () => {
      await http.put(`/v1/admin/drivers/${d.id}`, clean({
        licenceNumber: d.licenceNo, licenceExpires: d.licenceUntil ? day(d.licenceUntil) : undefined, insuranceRef: d.insuranceRef, insuranceExpires: d.insuredUntil ? day(d.insuredUntil) : undefined,
        vehicleType: d.vehicle, vehicleNumber: d.vehicleNo, available: d.available,
      }))
    }),
    saveLocality: l => act(async () => {
      const known = db.localities.some(x => x.id === l.id)
      const id = known ? l.id : `${slug(CITY)}-${slug(l.name)}`.slice(0, 40)
      await http.put(`/v1/admin/localities/${id}`, { city: raw.localities?.find((x: any) => x.id === id)?.city ?? CITY, name: l.name.trim(), pin: l.pin, lat: l.lat, lng: l.lng, active: l.served })
    }),
    setLocalitiesServed: (ids, served) => act(async () => {
      for (const id of ids) {
        const l = raw.localities.find((x: any) => x.id === id)
        await http.put(`/v1/admin/localities/${id}`, { city: l.city, name: l.name, pin: l.pin, lat: l.lat, lng: l.lng, active: served })
      }
    }),
    importLocalities: rows => act(async () => {
      for (const l of rows) await http.put(`/v1/admin/localities/${`${slug(CITY)}-${slug(l.name)}`.slice(0, 40)}`, { city: CITY, name: l.name, pin: l.pin, lat: l.lat, lng: l.lng, active: true })
    }),

    slots: async () => (db.ready && raw.settings?.find((x: any) => x.key === 'visit_slots')?.value) || ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'],
    createJob: job => act(async () => {
      await http.post('/v1/admin/jobs', clean({
        orderId: job.orderNo?.trim() ? orderByNo(job.orderNo).id : undefined,
        walkIn: job.walkIn && clean({ name: job.walkIn.name.trim(), phone: phoneIn(job.walkIn.phone), vehicle: job.walkIn.vehicle.trim() }),
        partnerId: job.partnerId, date: job.date, slot: job.slot, bay: String(job.bay), technicianId: job.techId,
      }))
    }),
    updateJob: (jobId, patch) => act(async () => {
      if (patch.start !== undefined) fail('Cancel and book again to move an appointment.')
      const body: Record<string, unknown> = clean({ fitmentVerified: patch.fitmentChecked, notes: patch.preCheck, bay: patch.bay ? String(patch.bay) : undefined, technicianId: patch.techId })
      const technician = user?.role === 'workshop'
      if (patch.status === 'refused') {
        body.refusedFitmentReason = patch.preCheck
        if (!technician) body.status = 'cancelled'
      } else if (patch.status === 'no_show') {
        body.status = 'cancelled'
        body.notes = `Did not arrive. ${patch.preCheck ?? ''}`.trim()
      } else if (patch.status) body.status = patch.status
      await http.patch(`/v1/admin/jobs/${jobId}`, body)
    }),
    addJobService: (jobId, serviceId, qty) => act(async () => { await http.post(`/v1/admin/jobs/${jobId}/lines`, { serviceCode: serviceId, qty }) }),
    decideJobService: async () => fail('The customer approves or declines in their app.'),
    signOffJob: jobId => act(async () => {
      const j = find(db.jobs, jobId, 'Job')
      await http.patch(`/v1/admin/jobs/${jobId}`, clean({ status: j.status === 'completed' ? undefined : 'completed', signOff: true }))
    }),
    saveService: svc => act(async () => {
      const list: any[] = raw.settings?.find((x: any) => x.key === 'extras')?.value ?? fail('Only the owner can change service prices.')
      const old = list.find(x => x.code === svc.id)
      const next = { code: old?.code ?? slug(svc.name), name: svc.name, description: old?.description ?? svc.name, perTyre: svc.per === 'tyre', pricePaise: svc.price, wasPaise: svc.was > svc.price ? svc.was : null }
      const value = svc.active ? (old ? list.map(x => (x.code === old.code ? next : x)) : [...list, next]) : list.filter(x => x.code !== svc.id)
      await setting('extras', value, `Service ${svc.name} changed`)
    }),

    replyTicket: (ticketId, text, internal) => act(async () => {
      await http.post(`/v1/admin/tickets/${ticketId}/messages`, clean({ message: text.trim(), internal, status: internal ? undefined : 'waiting_customer' }))
    }),
    updateTicket: (ticketId, patch) => act(async () => {
      if (patch.status && patch.status !== 'escalated' && db.tickets.find(t => t.id === ticketId)?.status === 'escalated') await http.patch(`/v1/admin/tickets/${ticketId}`, { escalated: false })
      if (patch.status === 'escalated') await http.patch(`/v1/admin/tickets/${ticketId}`, { escalated: true })
      else if (patch.status) await http.post(`/v1/admin/tickets/${ticketId}/messages`, { status: patch.status === 'waiting' ? 'waiting_customer' : patch.status })
      const body = clean({ priority: patch.priority, assigneeId: patch.assigneeId })
      if (Object.keys(body).length) await http.patch(`/v1/admin/tickets/${ticketId}`, body)
    }),

    saveBanner: b => act(async () => {
      const list = db.banners.filter(x => x.id !== b.id)
      const at = db.banners.findIndex(x => x.id === b.id)
      if (b.active) list.splice(at < 0 ? 0 : at, 0, b)
      await setting('banners', list.map(x => ({ title: x.title, body: x.body, link: x.placement.trim() || null })), `Banner ${b.title}`)
    }),
    saveCoupon: cp => act(async () => {
      const old = db.coupons.find(x => x.id === cp.id)
      if (old) {
        if (old.active && !cp.active) return void (await http.del(`/v1/admin/coupons/${old.code}`))
        fail('A code cannot be edited or restarted. Stop it and make a new one.')
      }
      await http.post('/v1/admin/coupons', clean({
        code: cp.code, kind: cp.kind === 'pct' ? 'percent' : 'fixed', value: cp.kind === 'pct' ? Math.round(cp.value * 100) : cp.value, brandId: cp.brandId,
        startsAt: new Date(cp.from).toISOString(), endsAt: new Date(cp.to).toISOString(), maxRedemptions: cp.max, campaign: cp.attribution || cp.description,
      }))
    }),

    moveClaim: (id, status, note) => act(async () => { await http.post(`/v1/admin/warranty-claims/${id}/status`, clean({ status, note })) }),
    setSettlement: (id, status, bankRef) => act(async () => {
      if (status === 'scheduled') fail('A payout cannot go back to scheduled.')
      await http.post(`/v1/admin/finance/settlements/${id}/mark`, clean({ status: status === 'paid' ? 'settled' : status === 'on_hold' ? 'failed' : 'processing', reference: bankRef?.trim() }))
    }),
    adjustMismatch: async () => fail('Post an adjustment with its two accounts instead.'),
    async reconcile() {
      const r = await http.post('/v1/admin/finance/reconcile')
      return { checked: r.checkedPayments, issues: r.issues }
    },
    postAdjustment: a => act(async () => {
      await http.post('/v1/admin/finance/adjustments', clean({ orderId: orderByNo(a.orderNo).id, debitAccount: a.debit, creditAccount: a.credit, partnerId: a.partnerId, amountPaise: a.amount, reason: a.reason }))
    }),

    inviteStaff: s => act(async () => {
      const r = await http.post('/v1/admin/staff', { phone: phoneIn(s.phone), name: s.name.trim(), role: s.role === 'workshop' ? 'technician' : s.role })
      return r.password || r.totpSecret ? { password: r.password, totpSecret: r.totpSecret } : null
    }),
    setStaff: (id, patch) => act(async () => {
      await http.patch(`/v1/admin/staff/${id}`, clean({ active: patch.active, role: patch.role && (patch.role === 'workshop' ? 'technician' : patch.role), refundLimitPaise: patch.refundLimit }))
    }),

    updateSettings: (patch, reason) => act(async () => {
      const now = db.settings, next = { ...now, ...patch }
      const writes: [string, unknown, unknown][] = [
        ['support_phone', next.supportPhone, now.supportPhone], ['whatsapp_number', next.whatsappNumber, now.whatsappNumber],
        ['grievance_contact', next.grievanceOfficer, now.grievanceOfficer], ['same_day_buffer_minutes', next.sameDay.bufferMin, now.sameDay.bufferMin],
        ['pickup_fee_paise', next.pickup.fee, now.pickup.fee], ['pickup_radius_km', next.pickup.radiusKm, now.pickup.radiusKm],
        ['delivery_min_per_tyre_paise', next.delivery.minPerTyre, now.delivery.minPerTyre],
        ['delivery_slabs', next.delivery.slabs.map(x => ({ uptoKm: x.km, perTyrePaise: x.perTyre })), now.delivery.slabs.map(x => ({ uptoKm: x.km, perTyrePaise: x.perTyre }))],
        ['min_margin_paise', next.pricing.marginFloor, now.pricing.marginFloor], ['refund_approval_limit_paise', next.refunds.opsLimit, now.refunds.opsLimit],
        ['confirmation_minutes', next.sla.confirmMin, now.sla.confirmMin], ['stock_stale_hours', next.sla.stockStaleHours, now.sla.stockStaleHours],
        ['hold_minutes', next.sla.holdMin, now.sla.holdMin], ['return_policy', next.returnsPolicy, now.returnsPolicy],
        ['conditions_enabled', next.conditionsEnabled, now.conditionsEnabled],
      ]
      const changed = writes.filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b))
      if (!changed.length) fail('Nothing the server stores has changed.')
      for (const [key, value] of changed) await setting(key, value, reason)
    }),
    resetSample: async () => fail('This is live data.'),
  }
}

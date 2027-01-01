/* Business rules as pure functions. The backend must enforce the same rules; these drive previews and the mock. */
import type { ClaimStatus, Db, Locality, Offer, Order, OrderStatus, Partner, PriceRule, Product, Role, Settings } from './types'

export const R = (rupees: number) => Math.round(rupees * 100)

export function round(paise: number, mode: Settings['pricing']['rounding']) {
  if (mode === 'none') return paise
  const rupees = paise / 100
  if (mode === 'near9') return R(Math.max(1, Math.round((rupees + 1) / 10)) * 10 - 1)
  if (mode === 'x9') return R(Math.ceil((rupees + 1) / 10) * 10 - 1)
  return R(Math.ceil((rupees + 1) / 100) * 100 - 1)
}

/** PRI-02: product override > brand + price band > brand > global. Newest active rule wins inside a level. */
export function pickRule(p: Product, net: number, rules: PriceRule[], now: number): PriceRule | undefined {
  const live = rules.filter(r => r.status === 'active' && r.effectiveFrom <= now).sort((a, b) => b.effectiveFrom - a.effectiveFrom)
  return (
    live.find(r => r.scope === 'sku' && r.productId === p.id) ??
    live.find(r => r.scope === 'band' && r.brandId === p.brandId && net >= (r.min ?? 0) && net < (r.max ?? Infinity)) ??
    live.find(r => r.scope === 'brand' && r.brandId === p.brandId) ??
    live.find(r => r.scope === 'global')
  )
}

export type Price = {
  price: number; net: number; mrp: number; ruleId?: string; discountPct: number
  /** Price minus partner net. */
  spread: number
  /** Spread minus the estimated payment fee. */
  contribution: number
  belowFloor: boolean; capped: boolean; atMrp: boolean; steps: string[]
}

const money = (n: number) => '₹' + (n / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export function resolvePrice(p: Product, o: Pick<Offer, 'net' | 'sellAtMrp' | 'ownerForcesDiscount' | 'override'>, rules: PriceRule[], s: Settings, now = Date.now()): Price {
  const rule = pickRule(p, o.net, rules, now)
  const steps = [`Partner net ${money(o.net)}`]
  let price = o.net
  if (rule) {
    price = rule.mode === 'pct' ? o.net + Math.round((o.net * rule.value) / 100) : o.net + rule.value
    const level = { sku: 'Product override', band: 'Brand price band', brand: 'Brand default', global: 'Global default' }[rule.scope]
    steps.push(`${level}: +${rule.mode === 'pct' ? rule.value + '%' : money(rule.value)} = ${money(price)}`)
  } else steps.push('No markup rule matches')
  const rounded = round(price, s.pricing.rounding)
  if (rounded !== price) steps.push(`Rounded to ${money(rounded)}`)
  price = rounded
  let capped = false
  if (price > p.mrp) { price = p.mrp; capped = true; steps.push(`Capped at M.R.P. ${money(p.mrp)}`) }
  const fixed = o.override != null
  const atMrp = !fixed && o.sellAtMrp && !o.ownerForcesDiscount
  if (fixed) { price = o.override!; steps.push(`Owner's fixed price ${money(price)}`) }
  else if (atMrp) { price = p.mrp; steps.push(`Partner sells this at M.R.P. ${money(p.mrp)}`) }
  else if (o.sellAtMrp) steps.push('Partner asked for M.R.P.; owner override keeps the discount')
  const spread = price - o.net
  const contribution = spread - Math.round((price * s.pricing.gatewayPct) / 100)
  return {
    price, net: o.net, mrp: p.mrp, ruleId: rule?.id, discountPct: p.mrp ? Math.max(0, Math.round(((p.mrp - price) / p.mrp) * 100)) : 0,
    spread, contribution, belowFloor: contribution < s.pricing.marginFloor, capped, atMrp, steps,
  }
}

/** The price on sale now: the server's published figure when there is one, otherwise the rules worked out here. */
export function currentPrice(p: Product, o: Offer, rules: PriceRule[], s: Settings): Price {
  const x = resolvePrice(p, o, rules, s)
  if (o.price === undefined) return x
  if (o.price === null) return { ...x, price: 0, spread: 0, contribution: 0, discountPct: 0, belowFloor: true, atMrp: false, capped: false, steps: [...x.steps, 'Not on sale: no rule covers it or the margin is below the minimum'] }
  const spread = o.price - o.net, contribution = spread - Math.round((o.price * s.pricing.gatewayPct) / 100)
  return { ...x, price: o.price, spread, contribution, discountPct: p.mrp ? Math.max(0, Math.round(((p.mrp - o.price) / p.mrp) * 100)) : 0, belowFloor: contribution < s.pricing.marginFloor, atMrp: o.price >= p.mrp && o.sellAtMrp, steps: o.price === x.price ? x.steps : [...x.steps, `Published price ${money(o.price)}`] }
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

export function nearestPartner(point: { lat: number; lng: number }, partners: Partner[]) {
  let best: { partner: Partner; km: number } | null = null
  for (const partner of partners) {
    if (partner.status !== 'active') continue
    const km = distanceKm(point, partner)
    if (!best || km < best.km) best = { partner, km }
  }
  return best
}

/** Client change 6: vehicle pickup only within the radius of a service partner. */
export function pickupAllowed(l: Locality, partners: Partner[], s: Settings) {
  const n = nearestPartner(l, partners)
  return { ok: !!n && l.served && n.km <= s.pickup.radiusKm, km: n?.km ?? null, partner: n?.partner ?? null }
}

/** LOG-02: distance slabs, never below the minimum per tyre. null = beyond the last slab. */
export function deliveryFee(qty: number, km: number, s: Settings): number | null {
  const slab = [...s.delivery.slabs].sort((a, b) => a.km - b.km).find(x => km <= x.km)
  return slab ? qty * Math.max(slab.perTyre, s.delivery.minPerTyre) : null
}

/** Client change 2: same day, at least the buffer (never under 30 minutes) after payment. */
export function sameDayPromise(paidAt: number, s: Settings): { sameDay: boolean; earliest: number } {
  const earliest = paidAt + Math.max(30, s.sameDay.bufferMin) * 60000
  const cutoff = new Date(paidAt); cutoff.setHours(s.sameDay.cutoffHour, 0, 0, 0)
  if (s.sameDay.enabled && earliest <= cutoff.getTime()) return { sameDay: true, earliest }
  const next = new Date(paidAt); next.setDate(next.getDate() + 1); next.setHours(10, 0, 0, 0)
  return { sameDay: false, earliest: next.getTime() }
}

/** The server's bill wins: it knows about cancelled parts. */
export const orderTotal = (o: Order) => o.total ?? o.lines.reduce((t, l) => t + l.unit * l.qty, 0) + o.fees.delivery + o.fees.pickup + o.fees.services - o.discount
const standing = (o: Order) => o.lines.filter(l => !l.cancelled)
export const orderTyres = (o: Order) => standing(o).reduce((t, l) => t + l.qty, 0)
export const orderCommission = (o: Order) => standing(o).reduce((t, l) => t + (l.unit - l.net) * l.qty, 0)

/** Which state a warranty claim may move to, as the backend allows it. */
export const CLAIM_NEXT: Record<ClaimStatus, ClaimStatus[]> = {
  submitted: ['reviewing', 'sent_to_maker', 'approved', 'rejected'], reviewing: ['sent_to_maker', 'approved', 'rejected'],
  sent_to_maker: ['approved', 'rejected'], approved: ['closed'], rejected: ['reviewing', 'closed'], closed: [],
}

/** ORD-04 state machine. */
export const NEXT: Record<OrderStatus, OrderStatus[]> = {
  awaiting_confirmation: ['awaiting_payment', 'cancelled'],
  awaiting_payment: ['confirmed', 'expired', 'cancelled'],
  confirmed: ['in_progress', 'cancelled'],
  in_progress: ['out_for_delivery', 'ready', 'cancelled'],
  out_for_delivery: ['ready', 'fulfilled'],
  ready: ['out_for_delivery', 'fulfilled', 'cancelled'],
  fulfilled: ['completed'],
  completed: [],
  cancelled: [],
  expired: [],
}
export const canMove = (from: OrderStatus, to: OrderStatus) => NEXT[from].includes(to)
export const isOpen = (o: Order) => !['fulfilled', 'completed', 'cancelled', 'expired'].includes(o.status)
export const isPaid = (o: Order) => ['paid', 'part_refunded', 'refund_pending'].includes(o.payment.status)

/** Client change 13: no fee to change or replace; only a size change moves money. */
export function changeDifference(oldUnit: number, newUnit: number, qty: number, sizeChanged: boolean) {
  const diff = sizeChanged ? (newUnit - oldUnit) * qty : 0
  return { toPay: Math.max(0, diff), toRefund: Math.max(0, -diff) }
}

/** Spec section 17: owner approves any refund, operations up to their limit, accounts only prepare. */
export function refundAllowed(role: Role, amount: number, limit: number) {
  return role === 'owner' || (role === 'ops' && amount <= limit)
}

/** Client changes 8 and 12: nothing customers read may name a partner or say "showroom". */
export function contentWarnings(text: string, partners: Partner[]): string[] {
  const out: string[] = []
  const t = text.toLowerCase()
  if (/show\s*-?\s*room/.test(t)) out.push('Says "showroom". Use "service partner".')
  if (/\b(dealer|supplier|vendor)s?\b/.test(t)) out.push('Says dealer, supplier or vendor. Use "service partner".')
  if (/\b(our|own)\b[^.]{0,30}\bmrf\b|\bmrf\b[^.]{0,30}\b(owned|our own)\b/.test(t)) out.push('Suggests the business owns or is tied to MRF.')
  for (const p of partners) if (t.includes(p.name.toLowerCase())) out.push(`Names a service partner: ${p.name}.`)
  return out
}

/** Client change 18: accept a pasted WhatsApp or Maps location. */
export function parseLocation(text: string): { lat: number; lng: number } | null {
  const m = decodeURIComponent(text.trim()).match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/)
  if (!m) return null
  const lat = +m[1], lng = +m[2]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(c => c.trim() !== ''))
}

export const CSV_COLUMNS = ['sku', 'brand', 'name', 'pattern', 'kind', 'segment', 'size', 'load', 'speed', 'mrp', 'warranty_months', 'condition']
export const SEGMENTS = ['two_wheeler', 'three_wheeler', 'passenger_car', 'scv', 'lcv', 'hcv', 'tractor', 'otr'] as const
export const SEGMENT_NAME: Record<(typeof SEGMENTS)[number], string> = {
  two_wheeler: 'Two-wheeler', three_wheeler: 'Three-wheeler', passenger_car: 'Car & SUV', scv: 'Small commercial',
  lcv: 'Light commercial', hcv: 'Truck & bus', tractor: 'Tractor', otr: 'Off-road (OTR)',
}

export type ImportRow = { line: number; errors: string[]; duplicate: boolean; product: Product | null; raw: Record<string, string> }

/** CAT-06: validate every row, find duplicates, stage nothing that has an error. */
export function validateImport(text: string, db: Pick<Db, 'brands' | 'products'>): { rows: ImportRow[]; missing: string[] } {
  const [head, ...body] = parseCsv(text)
  if (!head) return { rows: [], missing: CSV_COLUMNS }
  const cols = head.map(h => h.trim().toLowerCase())
  const missing = CSV_COLUMNS.filter(c => !cols.includes(c))
  if (missing.length) return { rows: [], missing }
  const seen = new Set<string>()
  const existing = new Set(db.products.map(p => p.sku.toLowerCase()))
  const rows = body.map((cells, i): ImportRow => {
    const raw = Object.fromEntries(cols.map((c, j) => [c, (cells[j] ?? '').trim()]))
    const errors: string[] = []
    const brand = db.brands.find(b => b.name.toLowerCase() === raw.brand.toLowerCase())
    const mrp = Number(raw.mrp), warranty = Number(raw.warranty_months)
    if (!raw.sku) errors.push('SKU is empty')
    if (!brand) errors.push(`Unknown brand "${raw.brand}"`)
    if (!raw.name) errors.push('Name is empty')
    if (!['tyre', 'tube'].includes(raw.kind)) errors.push('Kind must be tyre or tube')
    if (!(SEGMENTS as readonly string[]).includes(raw.segment)) errors.push(`Unknown segment "${raw.segment}"`)
    if (!raw.size) errors.push('Size is empty')
    if (!(mrp > 0)) errors.push('M.R.P. must be a number above 0')
    if (!Number.isInteger(warranty) || warranty < 0) errors.push('Warranty must be whole months')
    if (!['new', 'retread', 'refurbished'].includes(raw.condition)) errors.push('Condition must be new, retread or refurbished')
    const key = raw.sku.toLowerCase()
    const duplicate = existing.has(key) || seen.has(key)
    if (duplicate) errors.push('This SKU already exists')
    seen.add(key)
    const product: Product | null = errors.length || !brand ? null : {
      id: 'P-' + raw.sku, sku: raw.sku, brandId: brand.id, name: raw.name, pattern: raw.pattern, kind: raw.kind as Product['kind'],
      segment: raw.segment as Product['segment'], size: raw.size, load: raw.load, speed: raw.speed, construction: 'Radial', tubeless: raw.kind === 'tyre',
      season: 'All season', condition: raw.condition as Product['condition'], mrp: R(mrp), warrantyMonths: warranty, active: true, hasImages: false, compliance: false, fitment: [],
    }
    return { line: i + 2, errors, duplicate, product, raw }
  })
  return { rows, missing: [] }
}

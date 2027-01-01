/* Sample data. Every name, number and price here is made up so the screens have something to show. */
import { R, deliveryFee, distanceKm, orderCommission, orderTotal, resolvePrice, sameDayPromise } from './rules'
import type * as T from './types'

export const DB_VERSION = 9
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR

/** What a driver sees on a task, without having to read the order. */
export function taskFacts(type: T.TaskType, o: T.Order, c: T.Customer, at: { lat: number; lng: number }, p: T.Partner, items: string) {
  const fromCustomer = type === 'vehicle_pickup'
  const toCustomer = type === 'tyre_delivery' || type === 'vehicle_return'
  return {
    orderNo: o.no, contact: { name: c.name, phone: c.phone }, items,
    from: fromCustomer ? o.address : p.name, to: toCustomer ? o.address : p.name,
    point: o.location ? { lat: o.location.lat, lng: o.location.lng } : { lat: at.lat, lng: at.lng },
  }
}

export function seed(now = Date.now()): T.Db {
  let s = 20261230
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647)
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
  const pick = <X,>(a: readonly X[]) => a[Math.floor(rnd() * a.length)]

  const loc = (id: string, name: string, pin: string, lat: number, lng: number, served = true): T.Locality => ({ id, name, pin, lat, lng, served })
  const localities = [
    loc('l-civil', 'Civil Lines', '284001', 25.4484, 78.5685), loc('l-sipri', 'Sipri Bazar', '284003', 25.4560, 78.5480),
    loc('l-sadar', 'Sadar Bazar', '284001', 25.4380, 78.5560), loc('l-nagra', 'Nagra', '284003', 25.4640, 78.5380),
    loc('l-nandan', 'Nandanpura', '284003', 25.4700, 78.5520), loc('l-prem', 'Premnagar', '284003', 25.4520, 78.5300),
    loc('l-city', 'Sarafa Bazar', '284002', 25.4575, 78.5790), loc('l-talpura', 'Talpura', '284002', 25.4530, 78.5720),
    loc('l-khati', 'Khati Baba', '284003', 25.4420, 78.5300), loc('l-isai', 'Isai Tola', '284001', 25.4460, 78.5610),
    loc('l-medical', 'Medical College', '284128', 25.4600, 78.6120), loc('l-hansari', 'Hansari', '284120', 25.4300, 78.5200),
    loc('l-gumna', 'Gumnawara', '284128', 25.4780, 78.5900), loc('l-bijauli', 'Bijauli', '284135', 25.3900, 78.5900),
    loc('l-raksa', 'Raksa', '284130', 25.4420, 78.4200), loc('l-orchha', 'Orchha', '472246', 25.3520, 78.6400),
    loc('l-barua', 'Baruasagar', '284201', 25.3750, 78.7400), loc('l-babina', 'Babina', '284401', 25.2400, 78.4700, false),
  ]

  const kyc = (all = true): Record<T.KycKey, boolean> => ({ entity: true, gst: all, dealership: all, paymentKyc: all, pickupLocation: true })
  const partner = (id: string, name: string, contact: string, n: number, localityId: string, lat: number, lng: number, brandIds: string[], o: Partial<T.Partner> = {}): T.Partner => ({
    id, name, gstin: `09SAMPLE${n}234X1Z${n}`, contactName: contact, phone: `+91 90000 1${n}${n}0${n}`, address: `${localities.find(l => l.id === localityId)!.name}, Jhansi`, localityId, lat, lng,
    status: 'active', role: 'primary', brandIds, isOwn: false, kyc: kyc(), commissionPct: 8, settlementDays: 2, slaMinutes: 20, accountRef: `acc_sample_${id}`,
    warrantyNote: 'Manufacturer warranty, claim through the service partner', joinedAt: now - int(40, 200) * DAY,
    score: { acceptance: int(88, 99), confirmMins: int(6, 24), onTime: int(86, 98), stockAccuracy: int(90, 99), returnRate: int(1, 4) }, ...o,
  })
  const partners = [
    partner('sp-mrf', 'MRF Partner, Civil Lines', 'Rakesh Verma', 1, 'l-civil', 25.4490, 78.5700, ['mrf'], { isOwn: true, commissionPct: 6 }),
    partner('sp-ceat', 'Bundela Tyre Centre', 'Sunil Bundela', 2, 'l-sipri', 25.4570, 78.5470, ['ceat']),
    partner('sp-apollo', 'Jhansi Wheel House', 'Imran Khan', 3, 'l-sadar', 25.4390, 78.5570, ['apollo']),
    partner('sp-jk', 'Sharma Tyre Traders', 'Deepak Sharma', 4, 'l-city', 25.4580, 78.5780, ['jk']),
    partner('sp-bs', 'Rani Auto Tyres', 'Pooja Rani', 5, 'l-medical', 25.4590, 78.6080, ['bridgestone']),
    partner('sp-yoko', 'Orchha Road Tyres', 'Anil Yadav', 6, 'l-bijauli', 25.4050, 78.5850, ['yokohama'], { status: 'pending_review', kyc: { entity: true, gst: true, dealership: false, paymentKyc: false, pickupLocation: true }, joinedAt: now - 2 * DAY }),
    partner('sp-bk1', 'Kanpur Road Traders', 'Vikas Gupta', 7, 'l-nandan', 25.4720, 78.5530, ['ceat', 'jk'], { role: 'backup', commissionPct: 5 }),
    partner('sp-bk2', 'Highway Tyre Depot', 'Harpreet Singh', 8, 'l-raksa', 25.4430, 78.4300, ['apollo', 'bridgestone', 'mrf'], { role: 'backup', commissionPct: 5 }),
  ]

  const brand = (id: string, name: string, rank: number, p: string | null, o: Partial<T.Brand> = {}): T.Brand => ({
    id, name, rank, active: true, autoRoute: true, locked: false, primaryPartnerId: p, territory: 'Jhansi', effectiveFrom: now - 30 * DAY, preferred: 'partner',
    history: p ? [{ at: now - 30 * DAY, partnerId: p, by: 'Owner', note: 'Launch assignment' }] : [], ...o,
  })
  const brands = [
    brand('mrf', 'MRF', 1, 'sp-mrf', { locked: true }), brand('ceat', 'CEAT', 2, 'sp-ceat'), brand('apollo', 'Apollo', 3, 'sp-apollo'),
    brand('jk', 'JK Tyre', 4, 'sp-jk'), brand('bridgestone', 'Bridgestone', 5, 'sp-bs'), brand('yokohama', 'Yokohama', 6, null, { active: false }),
  ]

  // [segment, size, load, speed, base M.R.P. in rupees, pattern]
  const SIZES: [T.Segment, string, string, string, number, string][] = [
    ['two_wheeler', '80/100-17', '46', 'P', 1650, 'Street rib'], ['two_wheeler', '100/90-17', '55', 'P', 2250, 'Rear grip'], ['two_wheeler', '90/100-10', '53', 'J', 1550, 'Town block'],
    ['three_wheeler', '4.00-8', '76', 'J', 1350, 'Load rib'],
    ['passenger_car', '165/80 R14', '85', 'T', 4350, 'Touring'], ['passenger_car', '185/65 R15', '88', 'H', 5200, 'Comfort'], ['passenger_car', '215/60 R17', '96', 'H', 9400, 'Highway'],
    ['passenger_car', '235/65 R17', '108', 'V', 11800, 'All terrain'], ['scv', '145 R12 LT', '80', 'N', 3400, 'Load rib'], ['lcv', '7.00-16', '113', 'L', 7900, 'Lug'],
    ['hcv', '10.00-20', '146', 'K', 24500, 'Mixed service'], ['hcv', '295/80 R22.5', '152', 'M', 31500, 'Long haul'], ['tractor', '13.6-28', '122', 'A8', 18800, 'Field lug'],
    ['otr', '23.5-25', '185', 'B', 68500, 'Loader L3'],
  ]
  const MAKES: Record<string, { factor: number; line: string; skip: T.Segment[] }> = {
    mrf: { factor: 1.08, line: 'ZLX', skip: [] }, ceat: { factor: 1, line: 'Milaze', skip: ['otr'] }, apollo: { factor: 1.04, line: 'Amazer', skip: [] },
    jk: { factor: 0.93, line: 'Ultima', skip: ['otr', 'two_wheeler'] }, bridgestone: { factor: 1.18, line: 'Sturdo', skip: ['tractor', 'scv'] },
  }
  const products: T.Product[] = []
  const offers: T.Offer[] = []
  const netRatio = () => 0.74 + rnd() * 0.07
  const addProduct = (p: T.Product, partnerId: string) => {
    products.push(p)
    const stale = rnd() < 0.05
    offers.push({
      id: 'o-' + p.id, productId: p.id, partnerId, net: R(Math.round((p.mrp / 100) * netRatio())), qty: rnd() < 0.07 ? 0 : int(2, p.segment === 'otr' ? 4 : 36), reserved: 0,
      quarantined: rnd() < 0.03 ? int(1, 2) : 0, updatedAt: now - (stale ? int(50, 160) : int(1, 30)) * HOUR, leadHours: pick([1, 2, 2, 4, 24]), sellAtMrp: rnd() < 0.03, ownerForcesDiscount: false,
    })
  }
  for (const [bid, m] of Object.entries(MAKES)) {
    const own = partners.find(p => p.role === 'primary' && p.brandIds.includes(bid))!.id
    SIZES.forEach(([segment, size, load, speed, base, pattern], i) => {
      if (m.skip.includes(segment)) return
      const sku = `${bid.slice(0, 3).toUpperCase()}-${size.replace(/[^0-9]/g, '')}`
      addProduct({
        id: 'P-' + sku, sku, brandId: bid, name: `${m.line} ${pattern}`, pattern, kind: 'tyre', segment, size, load, speed,
        construction: segment === 'tractor' || size.includes('-') ? 'Bias' : 'Radial', tubeless: !size.includes('-') || segment === 'two_wheeler' || segment === 'three_wheeler',
        season: segment === 'otr' || segment === 'tractor' ? 'Off road' : pick(['All season', 'Rain', 'Highway', 'City']), condition: 'new',
        mrp: R(Math.round((base * m.factor) / 10) * 10), warrantyMonths: segment === 'otr' ? 24 : 60, active: true, hasImages: i % 9 !== 8, compliance: true, fitment: segment !== 'passenger_car' ? [] : size.includes('R17') ? ['Hyundai Creta', 'Tata Nexon'] : ['Maruti Swift', 'Hyundai i20'],
      }, own)
    })
    for (const [segment, size, price] of [['two_wheeler', '2.75-18', 420], ['passenger_car', 'R14', 650], ['tractor', '13.6-28', 2100], ['hcv', '10.00-20', 2600]] as [T.Segment, string, number][]) {
      if (m.skip.includes(segment)) continue
      const sku = `${bid.slice(0, 3).toUpperCase()}-TB-${size.replace(/[^0-9]/g, '')}`
      addProduct({
        id: 'P-' + sku, sku, brandId: bid, name: 'Butyl tube', pattern: 'Tube', kind: 'tube', segment, size, load: '', speed: '', construction: 'Bias', tubeless: false,
        season: 'All season', condition: 'new', mrp: R(Math.round((price * m.factor) / 10) * 10), warrantyMonths: 6, active: true, hasImages: true, compliance: true, fitment: [],
      }, own)
    }
  }
  for (const [n, segment, size, mrp, condition] of [[1, 'hcv', '10.00-20', 12500, 'retread'], [2, 'hcv', '295/80 R22.5', 15800, 'retread'], [3, 'passenger_car', '185/65 R15', 2600, 'refurbished'], [4, 'lcv', '7.00-16', 4300, 'retread']] as const) {
    const sku = `RT-${n}`
    addProduct({
      id: 'P-' + sku, sku, brandId: 'jk', name: condition === 'retread' ? 'Retread casing' : 'Refurbished tyre', pattern: 'Rebuilt tread', kind: 'tyre', segment, size, load: '', speed: '',
      construction: 'Radial', tubeless: false, season: 'All season', condition, mrp: R(mrp), warrantyMonths: 6, active: false, inactiveReason: 'Waiting for owner approval', hasImages: false, compliance: true, fitment: [],
    }, 'sp-jk')
  }

  const rule = (id: string, scope: T.PriceRule['scope'], mode: 'pct' | 'flat', value: number, o: Partial<T.PriceRule> = {}): T.PriceRule => ({
    id, scope, mode, value, effectiveFrom: now - 30 * DAY, status: 'active', createdBy: 'Owner', note: '', ...o,
  })
  const rules: T.PriceRule[] = [
    rule('r-global', 'global', 'pct', 11, { note: 'Default markup' }),
    rule('r-mrf', 'brand', 'pct', 9, { brandId: 'mrf' }),
    rule('r-bs', 'brand', 'pct', 12, { brandId: 'bridgestone' }),
    rule('r-ceat-low', 'band', 'flat', R(150), { brandId: 'ceat', min: 0, max: R(2000), note: 'Small sizes: flat amount' }),
    rule('r-jk-p', 'brand', 'pct', 14, { brandId: 'jk', status: 'pending', createdBy: 'Neha Tiwari', note: 'Raise JK for January', effectiveFrom: now + 2 * DAY }),
  ]

  const staff: T.Staff[] = [
    { id: 'u-owner', name: 'Arjun Mehta', role: 'owner', phone: '+91 90000 00001', email: 'owner@tyreit.test', active: true, mfa: true, refundLimit: R(10000000), lastSeen: now },
    { id: 'u-ops', name: 'Neha Tiwari', role: 'ops', phone: '+91 90000 00002', email: 'ops@tyreit.test', active: true, mfa: true, refundLimit: R(5000), lastSeen: now - 12 * MIN },
    { id: 'u-acc', name: 'Mohit Jain', role: 'accounts', phone: '+91 90000 00003', email: 'accounts@tyreit.test', active: true, mfa: true, refundLimit: 0, lastSeen: now - 3 * HOUR },
    { id: 'u-tech', name: 'Ramesh Kushwaha', role: 'workshop', phone: '+91 90000 00004', email: 'workshop@tyreit.test', active: true, mfa: false, refundLimit: 0, lastSeen: now - HOUR },
    { id: 'u-tech2', name: 'Salim Ansari', role: 'workshop', phone: '+91 90000 00005', email: 'workshop2@tyreit.test', active: true, mfa: false, refundLimit: 0, lastSeen: now - 26 * HOUR },
    { id: 'u-drv', name: 'Kallu Yadav', role: 'driver', phone: '+91 90000 00006', email: 'driver@tyreit.test', active: true, mfa: false, refundLimit: 0, lastSeen: now - 5 * MIN },
    { id: 'u-drv2', name: 'Santosh Pal', role: 'driver', phone: '+91 90000 00007', email: 'driver2@tyreit.test', active: true, mfa: false, refundLimit: 0, lastSeen: now - 40 * MIN },
  ]
  const drivers: T.Driver[] = [
    { id: 'd-1', staffId: 'u-drv', name: 'Kallu Yadav', phone: '+91 90000 00006', licenceNo: 'UP93 SAMPLE 1201', licenceUntil: now + 420 * DAY, vehicle: 'Car', insuredUntil: now + 180 * DAY, available: true },
    { id: 'd-2', staffId: 'u-drv2', name: 'Santosh Pal', phone: '+91 90000 00007', licenceNo: 'UP93 SAMPLE 3377', licenceUntil: now + 800 * DAY, vehicle: 'Three-wheeler', insuredUntil: now + 21 * DAY, available: true },
    { id: 'd-3', name: 'Raju Ahirwar', phone: '+91 90000 00008', licenceNo: 'UP93 SAMPLE 9012', licenceUntil: now - 4 * DAY, vehicle: 'Bike', insuredUntil: now + 90 * DAY, available: false },
  ]

  const services: T.Service[] = [
    { id: 'fitting', name: 'Tyre fitting labour', price: R(75), was: R(100), per: 'tyre', minutes: 12, active: true },
    { id: 'balancing', name: 'Wheel balancing', price: R(90), was: R(120), per: 'tyre', minutes: 10, active: true },
    { id: 'alignment', name: 'Wheel alignment', price: R(349), was: R(450), per: 'vehicle', minutes: 30, active: true },
    { id: 'nitrogen', name: 'Nitrogen fill', price: R(40), was: R(50), per: 'tyre', minutes: 4, active: true },
    { id: 'valve', name: 'New valve', price: R(30), was: R(30), per: 'tyre', minutes: 3, active: true },
  ]

  const settings: T.Settings = {
    businessName: 'Tyre It', supportPhone: '+91 90000 99999', grievanceOfficer: 'To be named before launch', whatsappNumber: '+91 90000 88888',
    sameDay: { enabled: true, bufferMin: 30, cutoffHour: 19 }, pickup: { fee: R(129), radiusKm: 15 },
    delivery: { minPerTyre: R(50), slabs: [{ km: 5, perTyre: R(50) }, { km: 10, perTyre: R(70) }, { km: 20, perTyre: R(100) }] },
    pricing: { marginFloor: R(40), gatewayPct: 2, rounding: 'x99' }, refunds: { opsLimit: R(5000) },
    sla: { confirmMin: 20, assignMin: 30, stockStaleHours: 48, holdMin: 10, ticketHours: 8 },
    returnsPolicy: 'Change, return or replacement of a tyre has no extra cost. If you change to a different size, you pay the price difference.',
    conditionsEnabled: ['new', 'retread', 'refurbished'], logo: null,
  }

  const FIRST = ['Aarav', 'Priya', 'Rohit', 'Sneha', 'Vivek', 'Anjali', 'Manish', 'Kavita', 'Sandeep', 'Ritu', 'Nitin', 'Shalini', 'Akash', 'Meena', 'Gaurav', 'Farhan', 'Divya', 'Suresh', 'Nisha', 'Yogesh']
  const LAST = ['Sharma', 'Verma', 'Yadav', 'Gupta', 'Khan', 'Mishra', 'Sahu', 'Rajput', 'Jain', 'Tiwari', 'Agarwal', 'Pandey']
  const CARS = ['Maruti Swift', 'Hyundai i20', 'Hyundai Creta', 'Tata Nexon', 'Maruti Baleno', 'Mahindra Bolero', 'Hero Splendor', 'Honda Activa', 'Tata Ace']
  const reg = () => `UP93 ${pick(['AB', 'CD', 'BK', 'M', 'T'])} ${int(1000, 9999)}`
  const customers: T.Customer[] = Array.from({ length: 80 }, (_, i) => ({
    id: 'c-' + i, name: `${pick(FIRST)} ${pick(LAST)}`, phone: `+91 90000 ${String(20000 + i * 37).slice(0, 5)}`, localityId: pick(localities.filter(l => l.served)).id, since: now - int(1, 120) * DAY,
    consent: { whatsapp: rnd() < 0.8, marketing: rnd() < 0.55 }, vehicles: [{ reg: reg(), model: pick(CARS), year: int(2012, 2026) }], firstOfferUsed: false,
  }))

  const orders: T.Order[] = [], tasks: T.Task[] = [], jobs: T.Job[] = [], ledger: T.LedgerEntry[] = [], refunds: T.Refund[] = []
  const sellable = offers.filter(o => { const p = products.find(x => x.id === o.productId)!; return p.active && o.qty > 0 && !['otr'].includes(p.segment) })
  const common = sellable.filter(o => ['passenger_car', 'two_wheeler'].includes(products.find(x => x.id === o.productId)!.segment))
  // Sample stages; 'reserved' and 'paying' are both awaiting_payment, before and after the customer opens checkout.
  const flow = ['awaiting_confirmation', 'reserved', 'paying', 'confirmed', 'in_progress', 'out_for_delivery', 'ready', 'fulfilled', 'completed']
  const COUNT = 260
  const taken = new Set<string>()
  const slot = (from: number) => {
    for (let at = from; ; at += HOUR) for (let bay = 1; bay <= 4; bay++) {
      if (!taken.has(at + '/' + bay)) { taken.add(at + '/' + bay); return { start: at, bay } }
    }
  }
  for (let i = 0; i < COUNT; i++) {
    const recent = i >= COUNT - 34
    const fresh = recent ? pick(['awaiting_confirmation', 'awaiting_confirmation', 'reserved', 'paying', 'confirmed', 'confirmed', 'in_progress', 'in_progress', 'out_for_delivery', 'ready', 'fulfilled', 'completed']) : null
    // Orders still waiting on someone are minutes old; finished ones are spread over the day.
    const createdAt = fresh === 'awaiting_confirmation' ? now - int(4, 34) * MIN : fresh === 'reserved' || fresh === 'paying' ? now - int(8, 40) * MIN
      : recent ? now - (COUNT - i) * int(9, 17) * MIN : now - ((COUNT - 34 - i) / (COUNT - 34)) * 29 * DAY - int(8, 20) * HOUR
    const fulfilment = pick<T.Fulfilment>(['partner', 'partner', 'partner', 'delivery', 'delivery', 'pickup'])
    const customer = pick(customers)
    const locality = localities.find(l => l.id === customer.localityId)!
    const offer = rnd() < 0.72 ? pick(common) : pick(sellable)
    const product = products.find(p => p.id === offer.productId)!
    const qty = product.segment === 'two_wheeler' ? int(1, 2) : pick([1, 2, 2, 4, 4])
    const price = resolvePrice(product, offer, rules, settings, now)
    const lines: T.OrderLine[] = [{ productId: product.id, offerId: offer.id, qty, unit: price.price, net: offer.net, mrp: product.mrp }]
    const stage = fresh ?? (rnd() < 0.06 ? 'cancelled' : rnd() < 0.03 ? 'refunded' : 'completed')
    const status = (stage === 'reserved' || stage === 'paying' ? 'awaiting_payment' : stage === 'refunded' ? 'cancelled'
      : stage === 'out_for_delivery' && fulfilment !== 'delivery' ? 'in_progress' : stage) as T.OrderStatus
    const near = partners.filter(p => p.status === 'active').map(p => distanceKm(locality, p))
    const km = Math.min(...near)
    const paidAt = createdAt + int(4, 18) * MIN
    const promise = sameDayPromise(paidAt, settings)
    const rank = flow.indexOf(stage)
    const paid = rank >= 3 || stage === 'refunded'
    const no = `TI-${10200 + i}`
    const o: T.Order = {
      id: 'ord-' + i, no, customerId: customer.id, createdAt, status, fulfilment, sameDay: promise.sameDay,
      promisedAt: recent && promise.sameDay ? now + int(20, 300) * MIN : promise.earliest + int(30, 200) * MIN,
      deadlineAt: status === 'awaiting_confirmation' ? createdAt + settings.sla.confirmMin * MIN : status === 'confirmed' ? now + int(-10, 40) * MIN : null,
      localityId: locality.id, address: `${int(1, 240)}, ${locality.name}, Jhansi ${locality.pin}`,
      lines, subOrders: [{ id: `${no}-A`, partnerId: offer.partnerId, lines: [0], accepted: rank >= 1 || !recent ? true : null, invoiceNo: paid && rank >= 5 ? `INV-${no.slice(3)}` : undefined }],
      fees: { delivery: fulfilment === 'delivery' ? deliveryFee(qty, km, settings) ?? R(100) * qty : 0, pickup: fulfilment === 'pickup' ? settings.pickup.fee : 0, services: rnd() < 0.3 && fulfilment !== 'delivery' ? R(349) : 0 },
      discount: 0, source: rnd() < 0.62 ? 'app' : rnd() < 0.8 ? 'web' : 'walk-in',
      payment: { status: stage === 'refunded' ? 'refunded' : paid ? 'paid' : stage === 'paying' ? 'pending' : 'none', method: pick(['UPI', 'UPI', 'UPI', 'Card', 'Net banking']), ref: `pay_sample_${i}`, paidAt: paid ? paidAt : undefined },
      timeline: [{ at: createdAt, label: 'Order placed', by: 'Customer' }],
    }
    if (rank >= 1 || stage === 'refunded') o.timeline.push({ at: createdAt + 3 * MIN, label: 'Stock confirmed and reserved', by: 'Service partner' })
    if (paid) o.timeline.push({ at: paidAt, label: 'Payment confirmed by provider', by: 'System' })
    if (rank >= 7) o.timeline.push({ at: paidAt + 3 * HOUR, label: fulfilment === 'delivery' ? 'Delivered' : 'Fitted', by: 'Staff' })
    if (status === 'completed') { o.timeline.push({ at: paidAt + 4 * HOUR, label: 'Order completed', by: 'System' }); customer.firstOfferUsed = true }
    if (status === 'cancelled') o.timeline.push({ at: createdAt + HOUR, label: 'Cancelled: customer changed plans', by: 'Operations' })
    if (rnd() < 0.25 && fulfilment !== 'partner') o.location = { lat: locality.lat + (rnd() - 0.5) / 300, lng: locality.lng + (rnd() - 0.5) / 300, source: 'whatsapp', at: createdAt }
    if (rank >= 1 && rank < 7) offers.find(x => x.id === offer.id)!.reserved += Math.min(qty, Math.max(0, offer.qty - offer.reserved))
    orders.push(o)

    if (paid) {
      const total = orderTotal(o), commission = orderCommission(o)
      const add = (type: T.LedgerType, amount: number, note: string, partnerId?: string) => amount && ledger.push({ id: `le-${ledger.length}`, at: paidAt, orderId: o.id, partnerId, type, amount, note })
      add('charge', total, 'Customer payment')
      add('partner_net', -lines[0].net * qty, 'Payable to service partner', offer.partnerId)
      add('commission', commission, 'Platform commission', offer.partnerId)
      add('delivery_income', o.fees.delivery + o.fees.pickup, 'Delivery and pickup fees')
      add('service_income', o.fees.services, 'Workshop services')
      add('gateway_fee', -Math.round((total * settings.pricing.gatewayPct) / 100), 'Payment provider fee')
      if (stage === 'refunded') {
        add('refund', -total, 'Full refund', offer.partnerId)
        refunds.push({ id: 'rf-' + i, orderId: o.id, amount: total, reason: 'Order cancelled after payment', at: createdAt + HOUR, status: 'processed', requestedBy: 'Neha Tiwari', decidedBy: 'Arjun Mehta' })
      }
    }

    if (recent && rank >= 3 && rank < 8) {
      const type: T.TaskType = fulfilment === 'delivery' ? 'tyre_delivery' : fulfilment === 'pickup' ? 'vehicle_pickup' : 'tyre_transfer'
      const st: T.TaskStatus = rank === 3 ? 'open' : rank === 4 ? 'assigned' : rank === 5 ? 'in_transit' : rank === 6 ? 'received' : 'completed'
      const facts = taskFacts(type, o, customer, locality, partners.find(p => p.id === offer.partnerId)!, `${qty} × ${product.name} ${product.size}`)
      tasks.push({ ...facts, id: 't-' + i, type, orderId: o.id, driverId: st === 'open' ? undefined : i % 2 ? 'd-1' : 'd-2', status: st, scheduledAt: now + int(-2, 6) * HOUR, localityId: locality.id, km: Math.round(km * 10) / 10, otp: String(int(1000, 9999)) })
    }
    if (fulfilment !== 'delivery' && ((recent && rank >= 3) || (i > 190 && status === 'completed' && rnd() < 0.3))) {
      const done = status === 'completed' || status === 'fulfilled'
      const wanted = done ? new Date(createdAt + 3 * HOUR).setMinutes(0, 0, 0) : new Date(now).setMinutes(0, 0, 0) + int(-2, 5) * HOUR
      jobs.push({
        id: 'j-' + i, orderId: o.id, customerId: customer.id, customer: { name: customer.name, phone: customer.phone }, ...slot(wanted), techId: pick(['u-tech', 'u-tech2']), minutes: 45,
        status: done ? 'completed' : status === 'ready' ? pick<T.JobStatus>(['checked_in', 'in_progress', 'awaiting_approval']) : 'scheduled',
        vehicle: { ...customer.vehicles[0], odometer: int(8, 90) * 1000 }, preCheck: '', fitmentChecked: done, signedOff: done,
        services: [{ serviceId: 'fitting', qty, price: R(75), free: !customer.firstOfferUsed || rnd() < 0.3, approved: true }, ...(o.fees.services ? [{ serviceId: 'alignment', qty: 1, price: R(349), free: false, approved: done ? true : null }] : [])],
      })
    }
  }

  // A few orders with open change requests (client changes 13 and 15).
  const open = orders.filter(o => ['awaiting_payment', 'confirmed', 'in_progress'].includes(o.status))
  open[0] && (open[0].request = { kind: 'modify', note: 'Please make it 4 tyres instead of 2.', at: now - 14 * MIN, status: 'open', lineIndex: 0, newQty: 4 })
  open[1] && (open[1].request = { kind: 'cancel', note: 'Bought from somewhere closer.', at: now - 40 * MIN, status: 'open' })
  const done = orders.filter(o => o.status === 'completed').slice(-3)
  done[0] && (done[0].request = { kind: 'replace', note: 'Sidewall bubble after one week.', at: now - 3 * HOUR, status: 'open', lineIndex: 0 })

  const tickets: T.Ticket[] = [
    ['Wrong size delivered', 'Wrong tyre', 'urgent', 'open', 2], ['Where is my refund?', 'Refund', 'high', 'open', 5], ['Warranty claim: sidewall crack', 'Warranty', 'high', 'waiting', 26],
    ['Change my appointment time', 'Appointment', 'normal', 'open', 1], ['Invoice not showing', 'Invoice', 'normal', 'open', 7], ['Driver did not arrive', 'Delivery', 'urgent', 'escalated', 10],
    ['Balancing charged twice', 'Billing', 'normal', 'closed', 70], ['Tyre noise after fitting', 'Workshop', 'normal', 'closed', 120],
  ].map(([subject, category, priority, status, age], i) => {
    const o = orders[orders.length - 40 - i * 3], createdAt = now - (age as number) * HOUR
    return {
      id: 'tk-' + i, no: `SUP-${410 + i}`, orderId: o.id, customerId: o.customerId, subject: subject as string, category: category as string, priority: priority as T.Ticket['priority'], status: status as T.Ticket['status'],
      createdAt, dueAt: createdAt + settings.sla.ticketHours * HOUR, assigneeId: i % 2 ? 'u-ops' : undefined, messages: [{ at: createdAt, by: 'Customer', text: `${subject}. Please help.`, internal: false }],
    }
  })

  const settlements: T.Settlement[] = []
  for (const p of partners.filter(x => x.status === 'active')) {
    const entries = ledger.filter(e => e.type === 'partner_net' && e.partnerId === p.id)
    const chunks: [T.Settlement['status'], T.LedgerEntry[], number][] = [
      ['paid', entries.filter(e => e.at < now - 6 * DAY), -4], ['processing', entries.filter(e => e.at >= now - 6 * DAY && e.at < now - 2 * DAY), 0], ['scheduled', entries.filter(e => e.at >= now - 2 * DAY), 2],
    ]
    for (const [status, list, offset] of chunks) if (list.length) settlements.push({
      id: `st-${p.id}-${status}`, partnerId: p.id, amount: -list.reduce((t, e) => t + e.amount, 0), orderIds: list.map(e => e.orderId), dueAt: now + offset * DAY, status, bankRef: status === 'paid' ? `UTR-SAMPLE-${int(100000, 999999)}` : undefined,
    })
  }
  const charged = ledger.filter(e => e.type === 'charge')
  const mismatches: T.Mismatch[] = [
    { id: 'mm-1', at: now - 5 * HOUR, orderId: charged[charged.length - 9].orderId, what: 'Gateway amount differs from ledger', gateway: charged[charged.length - 9].amount - R(12), ledger: charged[charged.length - 9].amount, status: 'open' },
    { id: 'mm-2', at: now - 28 * HOUR, orderId: charged[charged.length - 30].orderId, what: 'Payment in gateway file, no webhook received', gateway: charged[charged.length - 30].amount, ledger: 0, status: 'open' },
  ]

  const ex = (id: string, type: T.ExceptionType, title: string, detail: string, severity: T.Exception['severity'], ageMin: number, limitMin: number, link: string): T.Exception => ({
    id, type, title, detail, severity, openedAt: now - ageMin * MIN, dueAt: now - ageMin * MIN + limitMin * MIN, status: 'open', link,
  })
  const exceptions: T.Exception[] = [
    ex('ex-wrong', 'wrong_tyre', 'Wrong size delivered', `${tickets[0].no}: size does not match the order`, 'critical', 120, 240, '/customers?ticket=tk-0'),
    ex('ex-fail', 'failed_delivery', 'Delivery failed: customer not reachable', `${orders[orders.length - 12].no} needs a new time`, 'high', 55, 60, `/orders/${orders[orders.length - 12].id}`),
    ex('ex-missed', 'missed_appointment', 'Appointment missed', `${orders[orders.length - 20].no}: customer did not arrive`, 'normal', 200, 480, `/orders/${orders[orders.length - 20].id}`),
    ex('ex-mm1', 'payment_mismatch', 'Payment amounts do not match', mismatches[0].what, 'high', 300, 1440, '/finance?tab=reconciliation'),
  ]

  const banners: T.Banner[] = [
    { id: 'b-1', title: 'Free fitting on your first order', body: 'Get fitting labour free on every tyre at your service partner.', placement: 'Home top', active: true, from: now - 20 * DAY, to: now + 60 * DAY },
    { id: 'b-2', title: 'Pickup and drop at Rs 129', body: 'We collect your car within 15 km of a service partner and bring it back.', placement: 'Home middle', active: true, from: now - 5 * DAY, to: now + 30 * DAY },
    { id: 'b-3', title: 'Monsoon grip offer', body: 'Extra off on rain patterns.', placement: 'Shop', active: false, from: now - 200 * DAY, to: now - 100 * DAY },
  ]
  const coupons: T.Coupon[] = [
    { id: 'cp-first', code: 'FIRSTFIT', description: 'Free fitting on the first qualifying order', kind: 'free_fitting', value: 0, max: 5000, used: 214, funding: 'Platform', from: now - 30 * DAY, to: now + 150 * DAY, active: true, attribution: 'app-onboarding' },
    { id: 'cp-mrf', code: 'MRF200', description: 'Rs 200 off any MRF set of four', kind: 'flat', value: R(200), brandId: 'mrf', max: 100, used: 37, funding: 'Platform', from: now - 10 * DAY, to: now + 20 * DAY, active: true, attribution: 'whatsapp-dec' },
    { id: 'cp-ny', code: 'NEWYEAR5', description: '5% off in the new year week', kind: 'pct', value: 5, max: 300, used: 0, funding: 'Platform', from: now + 2 * DAY, to: now + 9 * DAY, active: false, attribution: 'instagram-ny' },
  ]

  const audit: T.Audit[] = [
    { id: 'au-1', at: now - 30 * DAY, actorId: 'u-owner', actor: 'Arjun Mehta', role: 'owner', area: 'Partners', action: 'Assigned primary partners', target: 'All launch brands', reason: 'Launch set-up' },
    { id: 'au-2', at: now - 26 * HOUR, actorId: 'u-ops', actor: 'Neha Tiwari', role: 'ops', area: 'Pricing', action: 'Proposed price rule', target: 'JK Tyre brand default', before: '11%', after: '14%' },
  ]
  return {
    claims: [
      { id: 'wc-1', no: 'WC1001', at: now - 26 * 3600000, status: 'submitted', partnerName: partners[1].name, tyre: `${products[0].name}`, size: products[0].size, weekCode: '3526', damage: 'bulge', notes: 'Bulge on the outer sidewall after two weeks.', photos: [], history: [{ at: now - 26 * 3600000, status: 'submitted' }] },
      { id: 'wc-2', no: 'WC1000', at: now - 9 * 86400000, status: 'sent_to_maker', partnerName: partners[2].name, tyre: `${products[1].name}`, size: products[1].size, damage: 'tread_separation', photos: [], history: [{ at: now - 9 * 86400000, status: 'submitted' }, { at: now - 7 * 86400000, status: 'sent_to_maker' }] },
    ],
    version: DB_VERSION, seededAt: now, staff, partners, brands, products, offers, rules, orders, refunds, exceptions, tasks, drivers, services, jobs, tickets, customers,
    localities, ledger, settlements, mismatches, banners, coupons, imports: [], settings, audit,
  }
}

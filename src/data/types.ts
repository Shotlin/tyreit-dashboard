/* Domain model. Status, segment and type names follow Tyre It Backend/contract v1.
   All money is integer paise. All times are epoch milliseconds. */
export type ID = string

export type Role = 'owner' | 'ops' | 'accounts' | 'workshop' | 'driver'
export type Staff = {
  id: ID; name: string; role: Role; phone: string; email: string; active: boolean; mfa: boolean
  refundLimit: number; lastSeen: number | null; invitedAt?: number
}

export type Segment = 'two_wheeler' | 'three_wheeler' | 'passenger_car' | 'scv' | 'lcv' | 'hcv' | 'tractor' | 'otr'
export type ProductKind = 'tyre' | 'tube'
export type Condition = 'new' | 'retread' | 'refurbished'

export type KycKey = 'entity' | 'gst' | 'dealership' | 'paymentKyc' | 'pickupLocation'
export type PartnerStatus = 'pending_review' | 'active' | 'suspended' | 'rejected'
export type Partner = {
  id: ID
  /** Legal business name. Staff only: customers only ever see "Service partner". */
  name: string
  gstin: string; contactName: string; phone: string; address: string; localityId: ID; lat: number; lng: number
  status: PartnerStatus; role: 'primary' | 'backup'; brandIds: ID[]; isOwn: boolean
  kyc: Record<KycKey, boolean>
  commissionPct: number; settlementDays: number; slaMinutes: number; accountRef: string; warrantyNote: string
  joinedAt: number
  score: { acceptance: number; confirmMins: number; onTime: number; stockAccuracy: number; returnRate: number }
}

export type Brand = {
  id: ID; name: string; rank: number; active: boolean; autoRoute: boolean; locked: boolean
  primaryPartnerId: ID | null; territory: string; effectiveFrom: number; preferred: Fulfilment
  history: { at: number; partnerId: ID | null; by: string; note: string }[]
}

export type Product = {
  id: ID; sku: string; brandId: ID; name: string; pattern: string; kind: ProductKind; segment: Segment; size: string
  load: string; speed: string; construction: 'Radial' | 'Bias'; tubeless: boolean; season: string; condition: Condition
  mrp: number; warrantyMonths: number; active: boolean; inactiveReason?: string; hasImages: boolean; compliance: boolean; fitment: string[]
}

export type Offer = {
  id: ID; productId: ID; partnerId: ID; net: number; qty: number; reserved: number; quarantined: number
  updatedAt: number; leadHours: number
  /** The partner's choice to sell this listing at M.R.P. */
  sellAtMrp: boolean
  /** The owner's override of that choice. */
  ownerForcesDiscount: boolean
}

export type PriceRule = {
  id: ID; scope: 'global' | 'brand' | 'band' | 'sku'; brandId?: ID; productId?: ID; min?: number; max?: number
  mode: 'pct' | 'flat'; value: number; effectiveFrom: number
  status: 'active' | 'pending' | 'rejected' | 'archived'; createdBy: string; note: string
}

export type Fulfilment = 'partner' | 'pickup' | 'delivery'
export type OrderStatus =
  | 'awaiting_confirmation' | 'awaiting_payment' | 'confirmed' | 'in_progress'
  | 'out_for_delivery' | 'ready' | 'fulfilled' | 'completed' | 'cancelled' | 'expired'

export type OrderLine = { productId: ID; offerId: ID; qty: number; unit: number; net: number; mrp: number }
export type SubOrder = { id: ID; partnerId: ID; lines: number[]; accepted: boolean | null; invoiceNo?: string }
export type ChangeRequest = {
  kind: 'modify' | 'cancel' | 'return' | 'replace'; note: string; at: number; status: 'open' | 'approved' | 'rejected'
  lineIndex?: number; newProductId?: ID; newQty?: number
}
export type Order = {
  id: ID; no: string; customerId: ID; createdAt: number; status: OrderStatus; fulfilment: Fulfilment
  sameDay: boolean; promisedAt: number; deadlineAt: number | null
  localityId: ID; address: string; location?: { lat: number; lng: number; source: 'whatsapp' | 'app'; at: number }
  lines: OrderLine[]; subOrders: SubOrder[]
  fees: { delivery: number; pickup: number; services: number }; discount: number
  payment: { status: 'none' | 'pending' | 'paid' | 'failed' | 'refunded' | 'part_refunded'; method: string; ref: string; paidAt?: number }
  source: 'app' | 'web' | 'walk-in'
  timeline: { at: number; label: string; by: string }[]
  request?: ChangeRequest
}

export type Refund = {
  id: ID; orderId: ID; amount: number; reason: string; at: number
  status: 'awaiting_approval' | 'processing' | 'processed' | 'rejected'; requestedBy: string; decidedBy?: string
}

export type ExceptionType =
  | 'payment_pending' | 'stale_stock' | 'missed_sla' | 'partner_rejected' | 'cancellation_refund' | 'wrong_tyre'
  | 'missed_appointment' | 'failed_delivery' | 'change_request' | 'payment_mismatch'
export type Exception = {
  id: ID; type: ExceptionType; title: string; detail: string; severity: 'critical' | 'high' | 'normal'
  openedAt: number; dueAt: number; assigneeId?: ID; status: 'open' | 'resolved'; resolution?: string; link: string
}

export type TaskType = 'tyre_transfer' | 'tyre_delivery' | 'vehicle_pickup' | 'vehicle_return'
export type TaskStatus = 'open' | 'assigned' | 'collected' | 'in_transit' | 'received' | 'completed' | 'failed'
export type Custody = { photos: number; odometer: number; fuel: string; keys: number; damage: string; acknowledged: boolean }
export type Task = {
  id: ID; type: TaskType; orderId: ID; driverId?: ID; status: TaskStatus; scheduledAt: number; localityId: ID; km: number
  otp: string; custody?: Custody; failReason?: string
}

export type Driver = {
  id: ID; staffId?: ID; name: string; phone: string; licenceNo: string; licenceUntil: number
  vehicle: 'Bike' | 'Three-wheeler' | 'Van' | 'Car'; insuredUntil: number; available: boolean
}

export type Service = { id: ID; name: string; price: number; was: number; per: 'tyre' | 'vehicle'; minutes: number; active: boolean }

export type JobStatus = 'scheduled' | 'checked_in' | 'in_progress' | 'awaiting_approval' | 'completed' | 'refused' | 'no_show'
export type Job = {
  id: ID; orderId?: ID; customerId: ID; bay: number; techId: ID; start: number; minutes: number; status: JobStatus
  vehicle: { reg: string; model: string; year: number; odometer: number }
  preCheck: string; fitmentChecked: boolean; signedOff: boolean
  services: { serviceId: ID; qty: number; price: number; free: boolean; approved: boolean | null }[]
}

export type Ticket = {
  id: ID; no: string; orderId?: ID; customerId: ID; subject: string; category: string
  priority: 'urgent' | 'high' | 'normal'; status: 'open' | 'waiting' | 'escalated' | 'closed'
  createdAt: number; dueAt: number; assigneeId?: ID
  messages: { at: number; by: string; text: string; internal: boolean }[]
}

export type Customer = {
  id: ID; name: string; phone: string; localityId: ID; since: number
  consent: { whatsapp: boolean; marketing: boolean }
  vehicles: { reg: string; model: string; year: number }[]
  firstOfferUsed: boolean
}

export type Locality = { id: ID; name: string; pin: string; lat: number; lng: number; served: boolean }

export type LedgerType = 'charge' | 'partner_net' | 'commission' | 'service_income' | 'delivery_income' | 'gateway_fee' | 'refund' | 'adjustment'
export type LedgerEntry = { id: ID; at: number; orderId: ID; partnerId?: ID; type: LedgerType; amount: number; note: string }

export type Settlement = {
  id: ID; partnerId: ID; amount: number; orderIds: ID[]; dueAt: number
  status: 'scheduled' | 'processing' | 'paid' | 'on_hold'; bankRef?: string
}
export type Mismatch = { id: ID; at: number; orderId: ID; what: string; gateway: number; ledger: number; status: 'open' | 'adjusted'; note?: string }

export type Banner = { id: ID; title: string; body: string; placement: string; active: boolean; from: number; to: number }
export type Coupon = {
  id: ID; code: string; description: string; kind: 'pct' | 'flat' | 'free_fitting'; value: number; brandId?: ID
  max: number; used: number; funding: 'Platform' | 'Service partner' | 'Brand'; from: number; to: number; active: boolean; attribution: string
}

export type ImportBatch = {
  id: ID; at: number; by: string; file: string; status: 'staged' | 'approved' | 'rolled_back'
  products: Product[]; errors: number
}

export type Settings = {
  businessName: string; supportPhone: string; grievanceOfficer: string; whatsappNumber: string
  sameDay: { enabled: boolean; bufferMin: number; cutoffHour: number }
  pickup: { fee: number; radiusKm: number }
  delivery: { minPerTyre: number; slabs: { km: number; perTyre: number }[] }
  pricing: { marginFloor: number; gatewayPct: number; rounding: 'x99' | 'x9' | 'none' }
  refunds: { opsLimit: number }
  sla: { confirmMin: number; assignMin: number; stockStaleHours: number; holdMin: number; ticketHours: number }
  returnsPolicy: string
  /** Which kinds of tyre are on sale anywhere (contract setting conditions_enabled). */
  conditionsEnabled: Condition[]
  logo: string | null
}

export type Audit = {
  id: ID; at: number; actorId: ID; actor: string; role: Role; area: string; action: string; target: string
  reason?: string; before?: string; after?: string
}

export type Db = {
  version: number; seededAt: number
  staff: Staff[]; partners: Partner[]; brands: Brand[]; products: Product[]; offers: Offer[]; rules: PriceRule[]
  orders: Order[]; refunds: Refund[]; exceptions: Exception[]; tasks: Task[]; drivers: Driver[]; services: Service[]
  jobs: Job[]; tickets: Ticket[]; customers: Customer[]; localities: Locality[]; ledger: LedgerEntry[]
  settlements: Settlement[]; mismatches: Mismatch[]; banners: Banner[]; coupons: Coupon[]; imports: ImportBatch[]
  settings: Settings; audit: Audit[]
}

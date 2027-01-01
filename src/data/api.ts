/* The one interface between the screens and the data. src/data/mock.ts implements it over sample data;
   src/data/server.ts implements it over the backend: snapshot() returns the cached collections, every command calls
   an endpoint and then reloads. */
import type * as T from './types'

export type NewPartner = Pick<T.Partner, 'name' | 'gstin' | 'contactName' | 'phone' | 'address' | 'localityId' | 'lat' | 'lng' | 'brandIds' | 'role' | 'commissionPct' | 'settlementDays' | 'slaMinutes' | 'accountRef' | 'warrantyNote' | 'kyc'>
export type NewStaff = Pick<T.Staff, 'name' | 'role' | 'phone' | 'email' | 'refundLimit'>
export type NewJob = {
  /** Sample data: an existing customer. */
  customerId?: T.ID
  /** Server: an order, or a walk-in. */
  orderNo?: string; walkIn?: { name: string; phone: string; vehicle: string }
  partnerId?: T.ID; date: string; slot: string; bay: number; techId: T.ID; tyres: number
}
export type NewAdjustment = { orderNo: string; debit: string; credit: string; partnerId?: T.ID; amount: number; reason: string }
export type ReconcileResult = { checked: number; issues: { kind: string; ref: string; detail: string }[] }
export type Challenge = { id: string; kind: 'staff' | 'phone'; devCode?: string }
/** Real sign-in. Owner, operations and accounts use a password then a code; drivers and technicians a phone code. */
export type ServerAuth = {
  /** A demo server signs office roles in at once, without the second step. */
  password(phone: string, password: string): Promise<Challenge | T.Staff>
  phoneCode(phone: string): Promise<Challenge>
  verify(challenge: Challenge, code: string): Promise<T.Staff>
}

export interface DashboardApi {
  /** True on sample data. Screens use it to hide what only one side can do. */
  readonly sample: boolean
  readonly serverAuth?: ServerAuth
  snapshot(): T.Db
  subscribe(listener: () => void): () => void
  refresh(): void
  me(): T.Staff | null
  signIn(staffId: string, code: string): Promise<T.Staff>
  signOut(): void

  /** The status changes staff can make from here. */
  steps(order: T.Order): T.OrderStatus[]
  advanceOrder(orderId: string, to: T.OrderStatus): Promise<void>
  releasePart(orderId: string, subId: string): Promise<void>
  previewModify(orderId: string, o: { productId: string; qty: number }): Promise<{ delta: number; message: string }>
  completeRequest(orderId: string, note: string): Promise<void>
  /** Sample data only: stands in for the payment provider's signed webhook. */
  simulatePayment(orderId: string): Promise<void>
  rejectSubOrder(orderId: string, subId: string, reason: string): Promise<void>
  rerouteSubOrder(orderId: string, subId: string, partnerId: string, o: { reason: string; customerApproved: boolean; quotedNet?: number }): Promise<void>
  cancelOrder(orderId: string, reason: string): Promise<void>
  modifyOrder(orderId: string, o: { productId: string; qty: number; reason: string }): Promise<void>
  decideRequest(orderId: string, approve: boolean, note: string): Promise<void>
  setOrderLocation(orderId: string, text: string): Promise<void>
  addOrderNote(orderId: string, note: string): Promise<void>

  requestRefund(orderId: string, amount: number, reason: string): Promise<void>
  decideRefund(refundId: string, approve: boolean, reason: string): Promise<void>
  processRefund(refundId: string): Promise<void>

  assignExceptions(ids: string[], staffId: string): Promise<void>
  resolveExceptions(ids: string[], note: string): Promise<void>

  createPartner(p: NewPartner): Promise<string>
  setKyc(partnerId: string, key: T.KycKey, ok: boolean): Promise<void>
  approvePartner(partnerId: string): Promise<void>
  setPartnerStatus(partnerId: string, status: T.PartnerStatus, reason: string): Promise<void>
  updatePartner(partnerId: string, patch: Partial<T.Partner>, reason: string): Promise<void>
  assignBrand(brandId: string, partnerId: string, reason: string): Promise<void>
  setAutoRoute(brandId: string, on: boolean, reason: string): Promise<void>
  rankBrand(brandId: string, dir: -1 | 1): Promise<void>

  saveProduct(p: T.Product): Promise<void>
  setProductsActive(ids: string[], active: boolean, reason: string): Promise<void>
  stageImport(file: string, products: T.Product[], errors: number): Promise<void>
  approveImport(batchId: string): Promise<void>
  rejectImport(batchId: string): Promise<void>
  rollbackImport(batchId: string, reason: string): Promise<void>

  adjustStock(offerId: string, qty: number, quarantined: number, reason: string): Promise<void>
  reconfirmStock(offerIds: string[]): Promise<void>
  /** A new listing or a partner's new net price, waiting for the owner. */
  decideOffer(offerId: string, approve: boolean, reason: string): Promise<void>

  proposeRule(rule: Omit<T.PriceRule, 'id' | 'status' | 'createdBy'>): Promise<void>
  decideRule(ruleId: string, approve: boolean, reason: string, overrideFloor?: boolean): Promise<void>
  archiveRule(ruleId: string, reason: string): Promise<void>
  setMrpChoice(offerIds: string[], patch: { sellAtMrp?: boolean; ownerForcesDiscount?: boolean }, reason: string): Promise<void>

  assignTasks(taskIds: string[], driverId: string): Promise<void>
  updateTask(taskId: string, status: T.TaskStatus, extra?: { custody?: T.Custody; failReason?: string; otp?: string; photos?: File[]; odometer?: number }): Promise<void>
  saveDriver(d: T.Driver): Promise<void>
  moveClaim(id: string, status: T.ClaimStatus, note: string): Promise<void>
  saveLocality(l: T.Locality): Promise<void>
  setLocalitiesServed(ids: string[], served: boolean): Promise<void>
  importLocalities(rows: T.Locality[]): Promise<void>

  createJob(job: NewJob): Promise<void>
  /** Free times for a day, for booking. */
  slots(date: string): Promise<string[]>
  updateJob(jobId: string, patch: Partial<Pick<T.Job, 'status' | 'fitmentChecked' | 'preCheck' | 'start' | 'bay' | 'techId'>>): Promise<void>
  addJobService(jobId: string, serviceId: string, qty: number): Promise<void>
  decideJobService(jobId: string, index: number, approved: boolean): Promise<void>
  signOffJob(jobId: string): Promise<void>
  saveService(s: T.Service): Promise<void>

  replyTicket(ticketId: string, text: string, internal: boolean): Promise<void>
  updateTicket(ticketId: string, patch: Partial<Pick<T.Ticket, 'status' | 'assigneeId' | 'priority'>>): Promise<void>

  saveBanner(b: T.Banner): Promise<void>
  saveCoupon(c: T.Coupon): Promise<void>

  setSettlement(id: string, status: T.Settlement['status'], bankRef?: string): Promise<void>
  adjustMismatch(id: string, note: string): Promise<void>
  reconcile(): Promise<ReconcileResult>
  postAdjustment(a: NewAdjustment): Promise<void>

  /** On the server, password roles get their first password and authenticator secret back once. */
  inviteStaff(s: NewStaff): Promise<{ password: string; totpSecret: string } | null>
  setStaff(id: string, patch: Partial<Pick<T.Staff, 'role' | 'active' | 'refundLimit'>>, reason: string): Promise<void>

  updateSettings(patch: Partial<T.Settings>, reason: string): Promise<void>
  resetSample(): Promise<void>
}

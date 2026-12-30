/* The one interface between the screens and the data.
   Today src/data/mock.ts implements it. When Tyre It Backend/contract/ lands, an HTTP adapter implements the same
   thing: snapshot() returns the cached collections, every command calls an endpoint and then refreshes the cache. */
import type * as T from './types'

export type NewPartner = Pick<T.Partner, 'name' | 'gstin' | 'contactName' | 'phone' | 'address' | 'localityId' | 'lat' | 'lng' | 'brandIds' | 'role' | 'commissionPct' | 'settlementDays' | 'slaMinutes' | 'accountRef' | 'warrantyNote' | 'kyc'>
export type NewStaff = Pick<T.Staff, 'name' | 'role' | 'phone' | 'email' | 'refundLimit'>

export interface DashboardApi {
  snapshot(): T.Db
  subscribe(listener: () => void): () => void
  refresh(): void
  me(): T.Staff | null
  signIn(staffId: string, code: string): Promise<T.Staff>
  signOut(): void

  advanceOrder(orderId: string, to: T.OrderStatus): Promise<void>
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
  rollbackImport(batchId: string, reason: string): Promise<void>

  adjustStock(offerId: string, qty: number, quarantined: number, reason: string): Promise<void>
  reconfirmStock(offerIds: string[]): Promise<void>

  proposeRule(rule: Omit<T.PriceRule, 'id' | 'status' | 'createdBy'>): Promise<void>
  decideRule(ruleId: string, approve: boolean, reason: string, overrideFloor?: boolean): Promise<void>
  archiveRule(ruleId: string, reason: string): Promise<void>
  setMrpChoice(offerIds: string[], patch: { sellAtMrp?: boolean; ownerForcesDiscount?: boolean }, reason: string): Promise<void>

  assignTasks(taskIds: string[], driverId: string): Promise<void>
  updateTask(taskId: string, status: T.TaskStatus, extra?: { custody?: T.Custody; failReason?: string; otp?: string }): Promise<void>
  saveLocality(l: T.Locality): Promise<void>
  setLocalitiesServed(ids: string[], served: boolean): Promise<void>
  importLocalities(rows: T.Locality[]): Promise<void>

  createJob(job: Omit<T.Job, 'id' | 'status' | 'fitmentChecked' | 'signedOff' | 'preCheck'>): Promise<void>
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

  inviteStaff(s: NewStaff): Promise<void>
  setStaff(id: string, patch: Partial<Pick<T.Staff, 'role' | 'active' | 'refundLimit'>>, reason: string): Promise<void>

  updateSettings(patch: Partial<T.Settings>, reason: string): Promise<void>
  resetSample(): Promise<void>
}

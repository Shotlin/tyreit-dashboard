import { beforeEach, describe, expect, it } from 'vitest'
import type { DashboardApi } from '../src/data/api'
import { createMockApi, DEMO_CODE } from '../src/data/mock'
import { orderTotal } from '../src/data/rules'
import type { OrderStatus } from '../src/data/types'

let api: DashboardApi
const as = (id: string) => api.signIn(id, DEMO_CODE)
const orderIn = (status: OrderStatus) => api.snapshot().orders.find(o => o.status === status && !o.request)!
const order = (id: string) => api.snapshot().orders.find(o => o.id === id)!

beforeEach(async () => {
  api = createMockApi()
  await as('u-owner')
  await api.resetSample()
})

describe('payment', () => {
  it('cannot be marked by hand; only the provider confirmation moves the order', async () => {
    const o = orderIn('awaiting_payment')
    await expect(api.advanceOrder(o.id, 'confirmed')).rejects.toThrow(/payment provider/i)
    await api.simulatePayment(o.id)
    expect(order(o.id).status).toBe('confirmed')
    expect(order(o.id).payment.status).toBe('paid')
    expect(api.snapshot().ledger.find(e => e.orderId === o.id && e.type === 'charge')?.amount).toBe(orderTotal(order(o.id)))
  })
  it('turns a cancelled paid order into a refund that needs approval', async () => {
    const o = orderIn('confirmed')
    await api.cancelOrder(o.id, 'Customer changed plans')
    const refund = api.snapshot().refunds.find(r => r.orderId === o.id)!
    expect(refund.status).toBe('awaiting_approval')
    await expect(api.processRefund(refund.id)).rejects.toThrow(/approve/i)
    await api.decideRefund(refund.id, true, 'Agreed')
    await api.processRefund(refund.id)
    expect(order(o.id).payment.status).toBe('refunded')
  })
})

describe('permissions', () => {
  it('asks for the check code', async () => {
    await expect(api.signIn('u-owner', '000000')).rejects.toThrow(/code/i)
  })
  it('keeps prices and staff with the owner', async () => {
    const pending = api.snapshot().rules.find(r => r.status === 'pending')!
    await as('u-ops')
    await expect(api.decideRule(pending.id, true, 'Looks fine')).rejects.toThrow(/role/i)
    await expect(api.inviteStaff({ name: 'X', role: 'owner', phone: '+91 90000 00099', email: 'x@tyreit.test', refundLimit: 0 })).rejects.toThrow(/role/i)
  })
  it('records who changed what, with a reason', async () => {
    const offer = api.snapshot().offers[0]
    await expect(api.adjustStock(offer.id, 3, 0, '')).rejects.toThrow(/reason/i)
    await api.adjustStock(offer.id, 3, 0, 'Counted again')
    expect(api.snapshot().audit[0]).toMatchObject({ actor: 'Arjun Mehta', reason: 'Counted again' })
  })
})

describe('onboarding and catalogue', () => {
  it('holds a new service partner until every check is done', async () => {
    const id = await api.createPartner({
      name: 'New Tyre Point', gstin: '', contactName: 'A Person', phone: '+91 90000 55555', address: '1 Road', localityId: 'l-civil', lat: 25.45, lng: 78.57,
      brandIds: ['ceat'], role: 'primary', commissionPct: 8, settlementDays: 2, slaMinutes: 20, accountRef: '', warrantyNote: '',
      kyc: { entity: true, gst: true, dealership: false, paymentKyc: true, pickupLocation: true },
    })
    await expect(api.approvePartner(id)).rejects.toThrow(/1 verification/)
    await api.setKyc(id, 'dealership', true)
    await api.approvePartner(id)
    expect(api.snapshot().partners.find(p => p.id === id)!.status).toBe('active')
  })
  it('keeps a switched-off condition off sale', async () => {
    const retread = api.snapshot().products.find(p => p.condition === 'retread')!
    await api.updateSettings({ conditionsEnabled: ['new'] }, 'Pause retreads')
    await expect(api.setProductsActive([retread.id], true, '')).rejects.toThrow(/switched off/i)
  })
})

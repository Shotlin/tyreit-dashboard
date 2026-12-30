import { describe, expect, it } from 'vitest'
import { R, contentWarnings, deliveryFee, parseLocation, pickupAllowed, refundAllowed, resolvePrice, sameDayPromise, validateImport, CSV_COLUMNS } from '../src/data/rules'
import { seed } from '../src/data/seed'
import { toCsv } from '../src/lib/format'

const db = seed()
const s = db.settings

describe('retail price', () => {
  const product = { ...db.products.find(p => p.brandId === 'ceat' && p.kind === 'tyre')!, mrp: R(5000) }
  const offer = { net: R(4000), sellAtMrp: false, ownerForcesDiscount: false }

  it('never goes above M.R.P.', () => {
    const p = resolvePrice(product, { ...offer, net: R(4900) }, db.rules, s)
    expect(p.price).toBe(R(5000))
    expect(p.capped).toBe(true)
  })
  it('sells at M.R.P. only when the partner chooses it, and the owner can override', () => {
    expect(resolvePrice(product, offer, db.rules, s).price).toBeLessThan(R(5000))
    expect(resolvePrice(product, { ...offer, sellAtMrp: true }, db.rules, s).price).toBe(R(5000))
    expect(resolvePrice(product, { ...offer, sellAtMrp: true, ownerForcesDiscount: true }, db.rules, s).price).toBeLessThan(R(5000))
  })
})

describe('pickup and delivery', () => {
  it('offers vehicle pickup only within 15 km of an active service partner', () => {
    const near = db.localities.find(l => l.id === 'l-civil')!
    expect(pickupAllowed(near, db.partners, s).ok).toBe(true)
    expect(pickupAllowed({ ...near, lat: near.lat + 0.3 }, db.partners, s).ok).toBe(false)
  })
  it('charges per tyre by distance and refuses beyond the last slab', () => {
    expect(deliveryFee(2, 3, s)).toBe(R(100))
    expect(deliveryFee(2, 500, s)).toBeNull()
  })
  it('promises same day no earlier than 30 minutes after payment', () => {
    const paid = new Date(2026, 11, 30, 10, 0).getTime()
    expect(sameDayPromise(paid, { ...s, sameDay: { ...s.sameDay, bufferMin: 5 } })).toEqual({ sameDay: true, earliest: paid + 30 * 60000 })
    expect(sameDayPromise(new Date(2026, 11, 30, 23, 0).getTime(), s).sameDay).toBe(false)
  })
})

describe('guards', () => {
  it('limits who can approve a refund', () => {
    expect(refundAllowed('owner', R(90000), 0)).toBe(true)
    expect(refundAllowed('ops', R(5000), R(5000))).toBe(true)
    expect(refundAllowed('ops', R(5001), R(5000))).toBe(false)
    expect(refundAllowed('accounts', R(1), R(5000))).toBe(false)
  })
  it('flags customer text that names a partner or says showroom', () => {
    expect(contentWarnings('Visit our showroom', db.partners)).toHaveLength(1)
    expect(contentWarnings('Fitted by Bundela Tyre Centre', db.partners)).toHaveLength(1)
    expect(contentWarnings('Fitted at your service partner', db.partners)).toHaveLength(0)
  })
  it('reads a shared WhatsApp location', () => {
    expect(parseLocation('https://maps.google.com/?q=25.4484,78.5685')).toMatchObject({ lat: 25.4484, lng: 78.5685 })
    expect(parseLocation('see you soon')).toBeNull()
  })
  it('does not let a spreadsheet run a formula from an export', () => {
    expect(toCsv(['name'], [['=HYPERLINK("x")']])).toContain('\'=HYPERLINK')
  })
  it('stages only clean rows from a catalogue import', () => {
    const good = ['NEW-1', 'MRF', 'ZLX New', 'Comfort', 'tyre', 'passenger_car', '185/65 R15', '88', 'H', '5600', '60', 'new']
    const bad = ['NEW-2', 'Nobody', 'x', 'x', 'tyre', 'car', '', '', '', '0', '-1', 'old']
    const out = validateImport([CSV_COLUMNS, good, bad].map(r => r.join(',')).join('\n'), db)
    expect(out.missing).toEqual([])
    expect(out.rows[0].errors).toEqual([])
    expect(out.rows[1].errors.length).toBeGreaterThan(2)
  })
})

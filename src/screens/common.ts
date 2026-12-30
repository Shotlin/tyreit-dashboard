import { useMemo } from 'react'
import { useDb } from '../data'
import type { Order, Product } from '../data/types'

/** Id lookups over the current snapshot. */
export function useLookups() {
  const db = useDb()
  return useMemo(() => {
    const map = <T extends { id: string }>(l: T[]) => new Map(l.map(x => [x.id, x]))
    return { db, customers: map(db.customers), partners: map(db.partners), products: map(db.products), brands: map(db.brands), offers: map(db.offers), localities: map(db.localities), drivers: map(db.drivers), staff: map(db.staff), orders: map(db.orders), services: map(db.services) }
  }, [db])
}
export type Lookups = ReturnType<typeof useLookups>

export const productName = (p: Product | undefined, l: Lookups) => (p ? `${l.brands.get(p.brandId)?.name ?? ''} ${p.name} ${p.size}` : 'Unknown product')
export const orderItems = (o: Order, l: Lookups) => o.lines.map(x => `${x.qty} × ${productName(l.products.get(x.productId), l)}`).join(', ')
export const DAY = 86400000
export const sinceDays = (days: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() - (days - 1) * DAY }

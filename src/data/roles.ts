/* Spec section 17 and ADM-14. The dashboard only hides; the backend must enforce. */
import type { Role } from './types'

export type Cap =
  | 'overview' | 'orders.view' | 'orders.act' | 'partners.view' | 'partners.manage' | 'partners.approve' | 'brands.assign'
  | 'stock.view' | 'stock.adjust' | 'catalogue.edit' | 'pricing.view' | 'pricing.propose' | 'pricing.publish'
  | 'logistics' | 'workshop' | 'customers.view' | 'customers.edit' | 'export.personal' | 'marketing'
  | 'finance.view' | 'finance.prepare' | 'refund.request' | 'reports' | 'team' | 'audit' | 'settings'
  | 'field.driver' | 'field.workshop' | 'warranty'

const OPS: Cap[] = ['overview', 'orders.view', 'orders.act', 'partners.view', 'partners.manage', 'stock.view', 'stock.adjust', 'catalogue.edit', 'pricing.view', 'pricing.propose', 'logistics', 'workshop', 'customers.view', 'customers.edit', 'marketing', 'finance.view', 'refund.request', 'reports', 'field.driver', 'field.workshop', 'warranty']
const ACCOUNTS: Cap[] = ['overview', 'orders.view', 'stock.view', 'pricing.view', 'workshop', 'customers.view', 'finance.view', 'finance.prepare', 'refund.request', 'reports']
const ALL: Cap[] = [...new Set<Cap>([...OPS, 'partners.approve', 'brands.assign', 'pricing.publish', 'export.personal', 'finance.prepare', 'team', 'audit', 'settings'])]

export const CAPS: Record<Role, Cap[]> = { owner: ALL, ops: OPS, accounts: ACCOUNTS, workshop: ['field.workshop'], driver: ['field.driver'] }
export const can = (role: Role, cap: Cap) => CAPS[role].includes(cap)
export const ROLE_NAME: Record<Role, string> = { owner: 'Owner', ops: 'Operations', accounts: 'Accounts', workshop: 'Workshop', driver: 'Driver' }
/** The backend grants some roles less than the sample rules do, so the menu must not offer those screens. */
export function applyServerRoles() {
  const without = (role: Role, ...caps: Cap[]) => { CAPS[role] = CAPS[role].filter(c => !caps.includes(c)) }
  without('ops', 'finance.view', 'marketing')
  without('accounts', 'workshop', 'customers.view')
}
export const home = (role: Role) => (role === 'driver' ? '/field/driver' : role === 'workshop' ? '/field/workshop' : '/')

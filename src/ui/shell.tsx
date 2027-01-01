import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, AlertTriangle, BadgeCheck, BarChart3, Bell, Boxes, Car, ClipboardList, FileText, Gauge, IndianRupee, LogOut, Megaphone, Menu, Package,
  Search, Settings as Cog, ShieldCheck, Store, Tags, Truck, Users, UsersRound, Wrench,
} from 'lucide-react'
import { api, useDb, useMe } from '../data'
import { can, ROLE_NAME, type Cap } from '../data/roles'
import { ago } from '../lib/format'
import { isPaid } from '../data/rules'
import { Logo } from './logo'
import { Countdown, Note } from './kit'

type Item = { to: string; label: string; icon: typeof Gauge; cap: Cap; count?: 'orders' | 'exceptions' | 'refunds' | 'tickets' | 'partners' | 'claims' }
export const NAV: [string, Item[]][] = [
  ['Today', [
    { to: '/', label: 'Overview', icon: Gauge, cap: 'overview' },
    { to: '/live', label: 'Live board', icon: Activity, cap: 'orders.view' },
    { to: '/exceptions', label: 'Exceptions', icon: AlertTriangle, cap: 'orders.view', count: 'exceptions' },
    { to: '/orders', label: 'Orders', icon: ClipboardList, cap: 'orders.view', count: 'orders' },
  ]],
  ['Supply', [
    { to: '/partners', label: 'Service partners', icon: Store, cap: 'partners.view', count: 'partners' },
    { to: '/stock', label: 'Stock', icon: Boxes, cap: 'stock.view' },
    { to: '/catalogue', label: 'Catalogue', icon: Package, cap: 'catalogue.edit' },
    { to: '/pricing', label: 'Pricing', icon: Tags, cap: 'pricing.view' },
  ]],
  ['Operations', [
    { to: '/logistics', label: 'Logistics', icon: Truck, cap: 'logistics' },
    { to: '/workshop', label: 'Workshop', icon: Wrench, cap: 'workshop' },
    { to: '/warranty', label: 'Warranty claims', icon: BadgeCheck, cap: 'warranty', count: 'claims' },
    { to: '/field/driver', label: 'Driver screen', icon: Car, cap: 'field.driver' },
    { to: '/field/workshop', label: 'Bay screen', icon: Wrench, cap: 'field.workshop' },
  ]],
  ['Business', [
    { to: '/customers', label: 'Customers', icon: Users, cap: 'customers.view', count: 'tickets' },
    { to: '/marketing', label: 'Marketing', icon: Megaphone, cap: 'marketing' },
    { to: '/finance', label: 'Finance', icon: IndianRupee, cap: 'finance.view', count: 'refunds' },
    { to: '/reports', label: 'Reports', icon: BarChart3, cap: 'reports' },
  ]],
  ['Control', [
    { to: '/team', label: 'People & roles', icon: UsersRound, cap: 'team' },
    { to: '/audit', label: 'Audit trail', icon: ShieldCheck, cap: 'audit' },
    { to: '/settings', label: 'Settings', icon: Cog, cap: 'settings' },
  ]],
]

export function useCounts() {
  const db = useDb()
  return useMemo(() => ({
    orders: db.orders.filter(o => o.status === 'awaiting_confirmation' || (o.status === 'confirmed' && isPaid(o))).length,
    exceptions: db.exceptions.filter(e => e.status === 'open').length,
    refunds: db.refunds.filter(r => r.status === 'awaiting_approval').length,
    tickets: db.tickets.filter(t => t.status === 'open' || t.status === 'escalated').length,
    partners: db.partners.filter(p => p.status === 'pending_review').length,
    claims: db.claims.filter(c => c.status === 'submitted').length,
  }), [db])
}

function Palette({ onClose }: { onClose: () => void }) {
  const db = useDb(), me = useMe()!, go = useNavigate()
  const [q, setQ] = useState(''), [at, setAt] = useState(0)
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    const match = (s: string) => t.split(/\s+/).every(w => s.toLowerCase().includes(w))
    const out: { group: string; label: string; sub: string; to: string }[] = []
    for (const [, items] of NAV) for (const i of items) if (can(me.role, i.cap) && match(i.label)) out.push({ group: 'Screens', label: i.label, sub: 'Open', to: i.to })
    if (!t) return out
    const some = <X,>(list: X[], text: (x: X) => string, make: (x: X) => (typeof out)[number]) => list.filter(x => match(text(x))).slice(0, 5).forEach(x => out.push(make(x)))
    const who = new Map(db.customers.map(c => [c.id, c]))
    if (can(me.role, 'orders.view')) some(db.orders, o => `${o.no} ${who.get(o.customerId)?.name} ${who.get(o.customerId)?.phone}`, o => ({ group: 'Orders', label: o.no, sub: who.get(o.customerId)?.name ?? '', to: `/orders/${o.id}` }))
    if (can(me.role, 'customers.view')) some(db.customers, c => `${c.name} ${c.phone} ${c.vehicles.map(v => v.reg).join(' ')}`, c => ({ group: 'Customers', label: c.name, sub: c.phone, to: `/customers?customer=${c.id}` }))
    if (can(me.role, 'catalogue.edit')) some(db.products, p => `${p.sku} ${p.name} ${p.size} ${p.brandId}`, p => ({ group: 'Products', label: `${p.name} ${p.size}`, sub: p.sku, to: `/catalogue?q=${p.sku}` }))
    if (can(me.role, 'partners.view')) some(db.partners, p => `${p.name} ${p.contactName} ${p.phone}`, p => ({ group: 'Service partners', label: p.name, sub: p.contactName, to: `/partners/${p.id}` }))
    return out
  }, [q, db, me])
  const open = (to: string) => { go(to); onClose() }
  return (
    <div className="scrim top" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search everything">
        <label><Search size={18} />
          <input autoFocus value={q} placeholder="Order number, customer, phone, SKU, partner or screen" onChange={e => { setQ(e.target.value); setAt(0) }}
            onKeyDown={e => {
              if (e.key === 'Escape') onClose()
              if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, hits.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)) }
              if (e.key === 'Enter' && hits[at]) open(hits[at].to)
            }} />
          <kbd>Esc</kbd>
        </label>
        <ul>
          {hits.map((h, i) => (
            <li key={h.group + h.to + h.label}>
              {h.group !== hits[i - 1]?.group && <h3>{h.group}</h3>}
              <button type="button" className={i === at ? 'at' : ''} onMouseEnter={() => setAt(i)} onClick={() => open(h.to)}><span>{h.label}</span><small>{h.sub}</small></button>
            </li>
          ))}
          {!hits.length && <li className="none">No match. Try an order number like TI-10450 or a phone number.</li>}
        </ul>
      </div>
    </div>
  )
}

function Alerts({ onClose }: { onClose: () => void }) {
  const db = useDb()
  const open = db.exceptions.filter(e => e.status === 'open').sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical') || a.dueAt - b.dueAt)
  return (
    <>
      <div className="catcher" onClick={onClose} />
      <div className="popover alerts">
        <h3>Needs attention <span>{open.length}</span></h3>
        <ul>
          {open.slice(0, 7).map(e => <li key={e.id}><Link to={e.link} onClick={onClose}><i className={e.severity} /><div><strong>{e.title}</strong><span>{e.detail}</span><small>{ago(e.openedAt)}</small></div><Countdown due={e.dueAt} /></Link></li>)}
          {!open.length && <li className="none">All clear.</li>}
        </ul>
        <Link className="all" to="/exceptions" onClick={onClose}>Open the exception queue</Link>
      </div>
    </>
  )
}

export function Shell() {
  const db = useDb(), me = useMe()!, counts = useCounts(), loc = useLocation()
  const [nav, setNav] = useState(false), [search, setSearch] = useState(false), [alerts, setAlerts] = useState(false), [menu, setMenu] = useState(false)
  useEffect(() => { setNav(false); scrollTo(0, 0) }, [loc.pathname])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(s => !s) } }
    addEventListener('keydown', key)
    const tick = setInterval(api.refresh, 30000)
    return () => { removeEventListener('keydown', key); clearInterval(tick) }
  }, [])
  const seesExceptions = can(me.role, 'orders.view')
  return (
    <div className={`app ${nav ? 'nav-open' : ''}`}>
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side" aria-label="Main menu">
        <div className="brand"><Logo height={34} ink="var(--butter)" /><span>Control room</span></div>
        <nav>
          {NAV.map(([group, items]) => {
            const mine = items.filter(i => can(me.role, i.cap))
            return mine.length ? (
              <div key={group}>
                <h4>{group}</h4>
                {mine.map(i => <NavLink key={i.to} to={i.to} end={i.to === '/'}><i.icon size={17} /><span>{i.label}</span>{i.count && counts[i.count] > 0 && <em>{counts[i.count]}</em>}</NavLink>)}
              </div>
            ) : null
          })}
        </nav>
        <p className="sample"><FileText size={13} />{api.sample ? 'Sample data. Nothing here is a real order or payment.' : 'Connected to the Tyre It server.'}</p>
      </aside>
      <div className="backdrop" onClick={() => setNav(false)} />
      <div className="main">
        <header className="top">
          <button type="button" className="icon-btn burger" aria-label="Open menu" onClick={() => setNav(true)}><Menu size={20} /></button>
          <button type="button" className="global-search" onClick={() => setSearch(true)}><Search size={16} /><span>Search orders, customers, products…</span><kbd>Ctrl K</kbd></button>
          <span className="grow" />
          {seesExceptions && <button type="button" className="icon-btn bell" aria-label={`Alerts, ${counts.exceptions} open`} onClick={() => setAlerts(!alerts)}><Bell size={19} />{counts.exceptions > 0 && <em>{counts.exceptions}</em>}</button>}
          <button type="button" className="me" onClick={() => setMenu(!menu)} aria-expanded={menu}><b>{me.name.split(' ').map(w => w[0]).join('')}</b><span>{me.name}<small>{ROLE_NAME[me.role]}</small></span></button>
          {alerts && <Alerts onClose={() => setAlerts(false)} />}
          {menu && (
            <>
              <div className="catcher" onClick={() => setMenu(false)} />
              <div className="popover menu"><p>{me.email || me.phone}</p><button type="button" onClick={() => api.signOut()}><LogOut size={15} />Sign out or switch account</button></div>
            </>
          )}
        </header>
        <main id="main" tabIndex={-1}>{db.problem && <Note tone="bad">{db.problem}</Note>}<Outlet /></main>
      </div>
      {search && <Palette onClose={() => setSearch(false)} />}
    </div>
  )
}

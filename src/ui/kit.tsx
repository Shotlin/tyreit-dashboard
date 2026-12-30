import { useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, CircleAlert, Clock, Inbox, X } from 'lucide-react'
import { span } from '../lib/format'
import type { OrderStatus } from '../data/types'

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'brand'

/** While a click is still saving, the button ignores further clicks, so nothing is sent twice. */
export function Button({ variant = 'soft', size, icon, children, className = '', onClick, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'soft' | 'ghost' | 'danger'; size?: 'sm'; icon?: ReactNode }) {
  const [busy, setBusy] = useState(false), lock = useRef(false)
  const click = onClick && (async (e: MouseEvent<HTMLButtonElement>) => {
    if (lock.current) return
    const result: unknown = onClick(e)
    if (!(result instanceof Promise)) return
    lock.current = true; setBusy(true)
    try { await result } finally { lock.current = false; setBusy(false) }
  })
  return <button type="button" {...p} onClick={click} disabled={disabled || busy} aria-busy={busy || undefined} className={`btn ${variant} ${size ?? ''} ${className}`}>{icon}{children}</button>
}
export const Badge = ({ tone = 'neutral', icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) => <span className={`badge ${tone}`}>{icon}{children}</span>

export const ORDER_STATUS: Record<OrderStatus, [string, Tone]> = {
  awaiting_confirmation: ['Awaiting partner', 'warn'], awaiting_payment: ['Awaiting payment', 'warn'], confirmed: ['Paid', 'brand'],
  in_progress: ['In progress', 'info'], out_for_delivery: ['Out for delivery', 'info'], ready: ['Ready', 'info'], fulfilled: ['Delivered / fitted', 'good'],
  completed: ['Completed', 'good'], cancelled: ['Cancelled', 'neutral'], expired: ['Expired', 'neutral'],
}
export const StatusBadge = ({ s }: { s: OrderStatus }) => <Badge tone={ORDER_STATUS[s][1]}>{ORDER_STATUS[s][0]}</Badge>
export const FULFIL = { partner: 'At service partner', pickup: 'Pickup & drop', delivery: 'Tyre delivery' } as const

/** Re-renders every few seconds so countdowns stay live. */
export function useNow(ms = 15000) {
  const [now, set] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}
export function Countdown({ due, done }: { due: number | null | undefined; done?: boolean }) {
  const now = useNow()
  if (!due || done) return <span className="muted">—</span>
  const left = due - now
  const tone: Tone = left < 0 ? 'bad' : left < 15 * 60000 ? 'warn' : 'neutral'
  return <Badge tone={tone} icon={left < 0 ? <AlertTriangle size={12} /> : <Clock size={12} />}>{left < 0 ? `${span(left)} late` : `${span(left)} left`}</Badge>
}

export const PageHeader = ({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) => (
  <header className="page-head">
    <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    {actions && <div className="row wrap">{actions}</div>}
  </header>
)
export const Card = ({ title, sub, actions, children, className = '', flush }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) => (
  <section className={`card ${flush ? 'flush' : ''} ${className}`}>
    {(title || actions) && <div className="card-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{actions && <div className="row wrap">{actions}</div>}</div>}
    {children}
  </section>
)
export function Stat({ label, value, hint, tone, to, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; to?: string; icon?: ReactNode }) {
  const body = <><span className="stat-label">{icon}{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</>
  return to ? <Link className={`stat ${tone ?? ''}`} to={to}>{body}</Link> : <div className={`stat ${tone ?? ''}`}>{body}</div>
}
export const Empty = ({ title, hint }: { title: string; hint?: string }) => <div className="empty"><Inbox size={28} /><strong>{title}</strong>{hint && <span>{hint}</span>}</div>
export const Field = ({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) => (
  <label className={`field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
)
export const Facts = ({ items }: { items: [string, ReactNode][] }) => <dl className="facts">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
export const Note = ({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) => <div className={`note ${tone}`}><CircleAlert size={16} /><div>{children}</div></div>
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string, number?][]; value: T; onChange: (v: T) => void }) {
  return <div className="tabs" role="tablist">{tabs.map(([id, label, n]) => <button type="button" role="tab" aria-selected={id === value} key={id} onClick={() => onChange(id)}>{label}{n ? <em>{n}</em> : null}</button>)}</div>
}
export const Switch = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} disabled={disabled} className="switch" onClick={e => { e.stopPropagation(); onChange(!on) }}><i /></button>
)

export function Modal({ title, onClose, children, footer, side, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; side?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('button,[href],input,select,textarea') ?? [])].filter(e => !e.hasAttribute('disabled'))
    ;(ref.current?.querySelector<HTMLElement>('[autofocus],input,select,textarea') ?? items()[0])?.focus()
    const key = (e: KeyboardEvent) => {
      const all = document.querySelectorAll('.modal')
      if (all[all.length - 1] !== ref.current) return
      if (e.key === 'Escape') close.current()
      if (e.key === 'Tab') {
        const f = items(), first = f[0], last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
    }
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key); before?.focus() }
  }, [])
  return createPortal(
    <div className={`scrim ${side ? 'drawer' : ''}`} onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" ref={ref}>
        <div className="modal-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* Small global store for toasts and confirm-with-reason dialogs. */
type Toast = { id: number; text: string; bad: boolean }
type Ask = { title: string; body?: ReactNode; confirm: string; reason?: string; danger?: boolean; done: (v: string | null) => void }
let toasts: Toast[] = [], question: Ask | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach(s => s())
const subscribe = (l: () => void) => { subs.add(l); return () => void subs.delete(l) }

export function toast(text: string, bad = false) {
  const id = Date.now() + Math.random()
  toasts = [...toasts, { id, text, bad }]; emit()
  setTimeout(() => { toasts = toasts.filter(t => t.id !== id); emit() }, bad ? 6000 : 3200)
}
/** Runs a command and says what happened. Returns true on success. */
export async function run(p: Promise<unknown>, ok?: string) {
  try { await p; if (ok) toast(ok); return true } catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong. Try again.', true); return false }
}
/** Resolves with the reason typed (or "" when none is asked), or null when cancelled. */
export const ask = (q: Omit<Ask, 'done'>) => new Promise<string | null>(done => { question?.done(null); question = { ...q, done }; emit() })

function AskDialog({ q }: { q: Ask }) {
  const [text, setText] = useState('')
  const end = (v: string | null) => { question = null; emit(); q.done(v) }
  const blocked = !!q.reason && text.trim().length < 3
  return (
    <Modal title={q.title} onClose={() => end(null)} footer={<><Button variant="ghost" onClick={() => end(null)}>Keep as is</Button><Button variant={q.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => end(text.trim())}>{q.confirm}</Button></>}>
      {q.body && <div className="stack">{q.body}</div>}
      {q.reason && <Field label={q.reason} hint="Saved in the audit trail."><textarea autoFocus rows={3} value={text} onChange={e => setText(e.target.value)} /></Field>}
    </Modal>
  )
}
export function Overlays() {
  const t = useSyncExternalStore(subscribe, () => toasts)
  const q = useSyncExternalStore(subscribe, () => question)
  return (
    <>
      {q && <AskDialog key={q.title} q={q} />}
      <div className="toasts" role="status" aria-live="polite">{t.map(x => <div key={x.id} className={x.bad ? 'bad' : ''}>{x.bad ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}{x.text}</div>)}</div>
    </>
  )
}

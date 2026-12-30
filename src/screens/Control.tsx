import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { api, useDb, useMe } from '../data'
import { CAPS, ROLE_NAME, type Cap } from '../data/roles'
import type { Role, Settings as S, Staff } from '../data/types'
import { ago, cap, dateTime, inr } from '../lib/format'
import { Badge, Button, Card, Facts, Field, Modal, Note, PageHeader, Switch, ask, run } from '../ui/kit'
import { DataTable } from '../ui/table'
import { Logo } from '../ui/logo'

const ROLES: Role[] = ['owner', 'ops', 'accounts', 'workshop', 'driver']
const MATRIX: [string, Cap[]][] = [
  ['See all partners’ stock and prices', ['stock.view']], ['Publish retail prices', ['pricing.publish']], ['Propose price changes', ['pricing.propose']], ['Act on orders', ['orders.act']], ['Change brand assignment', ['brands.assign']],
  ['Approve partners', ['partners.approve']], ['Request refunds', ['refund.request']], ['Ledger and payouts', ['finance.prepare']], ['Workshop job cards', ['workshop']], ['Driver tasks', ['field.driver']],
  ['Export customer data', ['export.personal']], ['Change roles', ['team']], ['Read the audit trail', ['audit']], ['Change settings', ['settings']],
]

export function Team() {
  const db = useDb(), me = useMe()!
  const [edit, setEdit] = useState<Staff | null>(null), [invite, setInvite] = useState(false)
  return (
    <>
      <PageHeader title="People and roles" sub="Each person sees only what their job needs." actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setInvite(true)}>Invite</Button>} />
      <Card flush><div className="table-scroll"><table>
        <thead><tr><th>Person</th><th>Role</th><th className="hide-sm">Extra sign-in check</th><th className="num hide-sm">Refund limit</th>{api.sample && <th className="hide-md">Last seen</th>}<th>Access</th><th /></tr></thead>
        <tbody>{db.staff.map(s => (
          <tr key={s.id}><td><strong>{s.name}</strong>{s.id === me.id && <span className="muted"> (you)</span>}<span className="sub">{[s.email, s.phone].filter(Boolean).join(' · ')}</span></td><td><Badge tone={s.role === 'owner' ? 'brand' : 'neutral'}>{ROLE_NAME[s.role]}</Badge></td>
            <td className="hide-sm">{s.mfa ? <Badge tone="good">On</Badge> : <span className="muted">Not required</span>}</td><td className="num hide-sm">{s.role === 'owner' ? 'No limit' : inr(s.refundLimit)}</td>
            {api.sample && <td className="hide-md">{s.lastSeen ? ago(s.lastSeen) : 'Invited, not yet'}</td>}<td><Badge tone={s.active ? 'good' : 'bad'}>{s.active ? 'Active' : 'Disabled'}</Badge></td>
            <td className="num">{s.id !== me.id && <Button size="sm" onClick={() => setEdit(s)}>Manage</Button>}</td></tr>
        ))}</tbody>
      </table></div></Card>
      <Card title="What each role can do" sub="The backend must enforce this too; hiding a button is not enough." flush>
        <div className="table-scroll"><table>
          <thead><tr><th>Capability</th>{ROLES.map(r => <th key={r}>{ROLE_NAME[r]}</th>)}</tr></thead>
          <tbody>{MATRIX.map(([label, caps]) => <tr key={label}><td>{label}</td>{ROLES.map(r => <td key={r}>{caps.every(c => CAPS[r].includes(c)) ? <Badge tone="good">Yes</Badge> : <span className="muted">No</span>}</td>)}</tr>)}</tbody>
        </table></div>
      </Card>
      {invite && <Invite onClose={() => setInvite(false)} />}
      {edit && <Manage s={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function Invite({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState({ name: '', role: 'ops' as Role, phone: '', email: '', refundLimit: 0 })
  const [secret, setSecret] = useState<{ password: string; totpSecret: string } | null>(null)
  const add = () => run((async () => {
    const r = await api.inviteStaff(v)
    if (r) setSecret(r)
    else onClose()
  })(), api.sample ? 'Added (no real invite is sent yet)' : 'Person added')
  if (secret) return (
    <Modal title={`Sign-in details for ${v.name}`} onClose={onClose} footer={<Button variant="primary" onClick={onClose}>I have passed them on</Button>}>
      <Note tone="warn">Shown only once. Give them to {v.name} in person or over a private channel.</Note>
      <Facts items={[['Phone', v.phone], ['Password', <code className="secret">{secret.password}</code>], ['Authenticator app key', <code className="secret">{secret.totpSecret}</code>]]} />
    </Modal>
  )
  return (
    <Modal title="Invite a person" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!v.name.trim() || !v.phone.trim()} onClick={add}>Add person</Button></>}>
      <div className="form">
        <Field label="Name"><input value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Role"><select value={v.role} onChange={e => setV({ ...v, role: e.target.value as Role })}>{ROLES.map(r => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</select></Field>
        {api.sample && <Field label="Email"><input type="email" value={v.email} onChange={e => setV({ ...v, email: e.target.value })} /></Field>}
        <Field label="Phone"><input value={v.phone} onChange={e => setV({ ...v, phone: e.target.value })} /></Field>
        {v.role === 'ops' && api.sample && <Field label="Refund approval limit (₹)"><input type="number" min={0} value={v.refundLimit / 100} onChange={e => setV({ ...v, refundLimit: Math.round(+e.target.value * 100) })} /></Field>}
      </div>
    </Modal>
  )
}

function Manage({ s, onClose }: { s: Staff; onClose: () => void }) {
  const [role, setRole] = useState(s.role), [limit, setLimit] = useState(s.refundLimit / 100), [active, setActive] = useState(s.active), [reason, setReason] = useState('')
  const patch = { ...(role !== s.role && { role }), ...(active !== s.active && { active }), ...(Math.round(limit * 100) !== s.refundLimit && { refundLimit: Math.round(limit * 100) }) }
  return (
    <Modal title={s.name} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!Object.keys(patch).length || reason.trim().length < 3} onClick={async () => (await run(api.setStaff(s.id, patch, reason), 'Access updated')) && onClose()}>Save access</Button></>}>
      <div className="form">
        <Field label="Role"><select value={role} onChange={e => setRole(e.target.value as Role)}>{ROLES.map(r => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</select></Field>
        <Field label="Refund approval limit (₹)"><input type="number" min={0} value={limit} disabled={role === 'owner'} onChange={e => setLimit(+e.target.value)} /></Field>
        <label className="row wide"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} />Account is active. Unticking signs them out and blocks sign-in.</label>
        <Field label="Reason" wide><input value={reason} onChange={e => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

export function Audit() {
  const db = useDb()
  const rows = useMemo(() => db.audit, [db])
  return (
    <>
      <PageHeader title="Audit trail" sub="Who changed money, prices, permissions, sellers, stock or settings, and why. Entries cannot be edited or deleted." />
      <Card flush>
        <DataTable id="audit" rows={rows} rowKey={a => a.id} exportName="tyreit-audit" empty="Nothing recorded yet" pageSize={30}
          filters={[
            { key: 'area', label: 'Area', options: [...new Set(rows.map(a => a.area))].map(a => [a, a]), get: a => a.area },
            { key: 'actor', label: 'Person', options: db.staff.map(s => [s.id, s.name]), get: a => a.actorId },
          ]}
          columns={[
            { key: 'at', label: 'Time', value: a => a.at, render: a => dateTime(a.at) },
            { key: 'actor', label: 'Who', value: a => a.actor, render: a => <>{a.actor}<span className="sub">{ROLE_NAME[a.role as Role] ?? a.role}</span></> },
            { key: 'action', label: 'Did', value: a => `${a.area} ${a.action}`, render: a => <><strong>{a.action}</strong><span className="sub">{a.area}</span></> },
            { key: 'target', label: 'To', value: a => a.target },
            { key: 'change', label: 'Change', value: a => [a.before && `from ${a.before}`, a.after && `to ${a.after}`].filter(Boolean).join(' '), render: a => <span className="small" style={{ overflowWrap: 'anywhere' }}>{a.before && <span className="strike">{a.before} </span>}{a.after}</span>, hide: 'md' },
            { key: 'reason', label: 'Reason', value: a => a.reason ?? '—', hide: 'sm' },
          ]} />
      </Card>
    </>
  )
}

export function Settings() {
  const db = useDb()
  const s = db.settings
  const [v, setV] = useState<S>(s)
  const changed = (Object.keys(v) as (keyof S)[]).filter(k => JSON.stringify(v[k]) !== JSON.stringify(s[k]))
  const save = async () => {
    const r = await ask({ title: 'Save settings', confirm: 'Save', reason: 'Why is this changing?' })
    if (r) run(api.updateSettings(Object.fromEntries(changed.map(k => [k, v[k]])) as Partial<S>, r), 'Settings saved')
  }
  const num = (label: string, value: number, set: (n: number) => void, hint?: string) => <Field key={label} label={label} hint={hint}><input type="number" min={0} value={value} onChange={e => set(+e.target.value)} /></Field>
  return (
    <>
      <PageHeader title="Settings" sub="Business rules used by every app. Changes are logged with your reason."
        actions={<><Button variant="ghost" disabled={!changed.length} onClick={() => setV(s)}>Undo changes</Button><Button variant="primary" disabled={!changed.length} onClick={save}>Save changes</Button></>} />
      <div className="two">
        <div className="stack">
          <Card title="Same-day delivery" actions={api.sample ? <Switch label="Same-day delivery" on={v.sameDay.enabled} onChange={enabled => setV({ ...v, sameDay: { ...v.sameDay, enabled } })} /> : undefined}>
            <div className="form">
              {num('Earliest after payment (minutes)', v.sameDay.bufferMin, bufferMin => setV({ ...v, sameDay: { ...v.sameDay, bufferMin } }), 'Never under 30.')}
              {api.sample && num('Last same-day hour (24h)', v.sameDay.cutoffHour, cutoffHour => setV({ ...v, sameDay: { ...v.sameDay, cutoffHour } }))}
            </div>
          </Card>
          <Card title="Pickup and delivery">
            <div className="form">
              {num('Pickup and drop price (₹)', v.pickup.fee / 100, n => setV({ ...v, pickup: { ...v.pickup, fee: Math.round(n * 100) } }))}
              {num('Pickup radius (km)', v.pickup.radiusKm, radiusKm => setV({ ...v, pickup: { ...v.pickup, radiusKm } }))}
              {v.delivery.slabs.map((x, i) => num(`Tyre delivery up to ${x.km} km (₹ per tyre)`, x.perTyre / 100, n => setV({ ...v, delivery: { ...v.delivery, slabs: v.delivery.slabs.map((y, j) => (j === i ? { ...y, perTyre: Math.round(n * 100) } : y)) } })))}
              <Field label="WhatsApp number for location sharing"><input value={v.whatsappNumber} onChange={e => setV({ ...v, whatsappNumber: e.target.value })} /></Field>
            </div>
          </Card>
          <Card title="Prices and money">
            <div className="form">
              {num('Minimum margin per unit (₹)', v.pricing.marginFloor / 100, n => setV({ ...v, pricing: { ...v.pricing, marginFloor: Math.round(n * 100) } }))}
              {api.sample && num('Estimated payment fee (%)', v.pricing.gatewayPct, gatewayPct => setV({ ...v, pricing: { ...v.pricing, gatewayPct } }))}
              {api.sample && <Field label="Price endings"><select value={v.pricing.rounding} onChange={e => setV({ ...v, pricing: { ...v.pricing, rounding: e.target.value as S['pricing']['rounding'] } })}><option value="x99">Ends in 99</option><option value="x9">Ends in 9</option><option value="none">No rounding</option></select></Field>}
              {num(api.sample ? 'Operations refund limit (₹)' : 'Refunds above this wait for the owner (₹)', v.refunds.opsLimit / 100, n => setV({ ...v, refunds: { opsLimit: Math.round(n * 100) } }), api.sample ? 'Used for new people; set each person in People.' : undefined)}
            </div>
          </Card>
        </div>
        <div className="stack">
          <Card title="Time limits">
            <div className="form">
              {num('Partner must confirm (minutes)', v.sla.confirmMin, confirmMin => setV({ ...v, sla: { ...v.sla, confirmMin } }))}
              {api.sample && num('Assign a driver within (minutes)', v.sla.assignMin, assignMin => setV({ ...v, sla: { ...v.sla, assignMin } }))}
              {num('Stock is stale after (hours)', v.sla.stockStaleHours, stockStaleHours => setV({ ...v, sla: { ...v.sla, stockStaleHours } }))}
              {num('Hold a reservation for (minutes)', v.sla.holdMin, holdMin => setV({ ...v, sla: { ...v.sla, holdMin } }))}
              {api.sample && num('Answer a ticket within (hours)', v.sla.ticketHours, ticketHours => setV({ ...v, sla: { ...v.sla, ticketHours } }))}
            </div>
          </Card>
          <Card title="Customer-facing text">
            <div className="form">
              {api.sample && <Field label="Business name"><input value={v.businessName} onChange={e => setV({ ...v, businessName: e.target.value })} /></Field>}
              <Field label="Support phone"><input value={v.supportPhone} onChange={e => setV({ ...v, supportPhone: e.target.value })} /></Field>
              <Field label="Grievance officer" wide><input value={v.grievanceOfficer} onChange={e => setV({ ...v, grievanceOfficer: e.target.value })} /></Field>
              <Field label="Change, return and replacement wording" wide><textarea rows={3} value={v.returnsPolicy} onChange={e => setV({ ...v, returnsPolicy: e.target.value })} /></Field>
            </div>
          </Card>
          {api.sample && <Card title="Logo" sub="Replace when the Speedway artwork arrives. PNG, SVG or WebP under 300 KB.">
            <div className="row wrap">
              <span style={{ background: 'var(--butter)', padding: 12, borderRadius: 10 }}>{v.logo ? <img src={v.logo} alt="New logo" style={{ height: 34 }} /> : <Logo height={34} />}</span>
              <input type="file" accept="image/png,image/svg+xml,image/webp" aria-label="Upload a logo" style={{ maxWidth: 240 }} onChange={e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 300_000) return void run(Promise.reject(new Error('Keep the logo under 300 KB.'))); const r = new FileReader(); r.onload = () => setV(x => ({ ...x, logo: String(r.result) })); r.readAsDataURL(f) }} />
              {v.logo && <Button size="sm" onClick={() => setV({ ...v, logo: null })}>Use the Tyre It logo</Button>}
            </div>
          </Card>}
          <Card title="Retread and refurbished" sub="Switching a type off hides it in every app. The requirements spec asks for specialist, legal and insurer sign-off before these are sold.">
            {([['retread', 'Retread tyres'], ['refurbished', 'Refurbished tyres']] as const).map(([c, label]) => (
              <div key={c} className="check-row"><span className="grow">{label}</span><Switch label={label} on={v.conditionsEnabled.includes(c)} onChange={on => setV({ ...v, conditionsEnabled: on ? [...v.conditionsEnabled, c] : v.conditionsEnabled.filter(x => x !== c) })} /></div>
            ))}
          </Card>
          {api.sample && <Card title="Sample data">
            <p className="muted" style={{ marginBottom: 10 }}>Puts every screen back to the starting sample. Your changes here are lost.</p>
            <Button variant="danger" onClick={async () => { const r = await ask({ title: 'Reset sample data', confirm: 'Reset', danger: true, body: <p>All changes you made in this browser are removed. Last change: {db.audit[0] ? `${cap(db.audit[0].action.toLowerCase())}, ${dateTime(db.audit[0].at)}` : 'none'}.</p> }); if (r !== null) run(api.resetSample(), 'Sample data reset') }}>Reset sample data</Button>
          </Card>}
        </div>
      </div>
    </>
  )
}

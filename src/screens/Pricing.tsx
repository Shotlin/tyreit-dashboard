import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { api, useMe } from '../data'
import { can } from '../data/roles'
import { R, currentPrice, resolvePrice } from '../data/rules'
import type { PriceRule } from '../data/types'
import { date, dayInput, dayStart, inr } from '../lib/format'
import { Badge, Button, Card, Empty, Field, Modal, Note, PageHeader, Stat, Tabs, ask, run } from '../ui/kit'
import { DataTable } from '../ui/table'
import { productName, useLookups, type Lookups } from './common'

const LEVEL = { sku: 'Product override', band: 'Brand price band', brand: 'Brand default', global: 'Global default' } as const
const RANK = { sku: 0, band: 1, brand: 2, global: 3 } as const
const ruleTarget = (r: PriceRule, l: Lookups) => r.scope === 'global' ? 'Everything' : r.scope === 'sku' ? productName(l.products.get(r.productId!), l) : `${l.brands.get(r.brandId!)?.name}${r.scope === 'band' ? ` · net ${inr(r.min ?? 0)} to ${inr(r.max ?? 0)}` : ''}`
const markup = (r: PriceRule) => (r.mode === 'pct' ? `+${r.value}%` : `+${inr(r.value)}`)

export default function Pricing() {
  const l = useLookups(), { db } = l, me = useMe()!
  const [tab, setTab] = useState<'prices' | 'rules' | 'approvals'>('prices')
  const [adding, setAdding] = useState(false), [calc, setCalc] = useState<string | null>(null)
  const publish = can(me.role, 'pricing.publish'), propose = can(me.role, 'pricing.propose')
  const rows = useMemo(() => db.offers.filter(o => l.products.has(o.productId)).map(o => { const p = l.products.get(o.productId)!; return { o, p, x: currentPrice(p, o, db.rules, db.settings) } }), [db])
  const pending = db.rules.filter(r => r.status === 'pending')
  const low = rows.filter(r => r.x.belowFloor).length

  const mrp = async (ids: string[], patch: { sellAtMrp?: boolean; ownerForcesDiscount?: boolean }, title: string, clear: () => void) => {
    const r = await ask({ title, confirm: title, reason: 'Reason' })
    if (r && (await run(api.setMrpChoice(ids, patch, r), 'Prices updated'))) clear()
  }
  return (
    <>
      <PageHeader title="Pricing" sub="Only the owner publishes retail prices. Partners send net prices; customers see M.R.P. and the lower price."
        actions={propose && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>New rule</Button>} />
      <div className="stats">
        <Stat label="Listings priced" value={rows.length} />
        <Stat label="Below margin floor" value={low} hint={`Floor ${inr(db.settings.pricing.marginFloor)} per unit after payment fee`} tone={low ? 'bad' : undefined} />
        <Stat label="Sold at M.R.P." value={rows.filter(r => r.x.atMrp).length} hint="Partner’s choice" />
        <Stat label="Average discount shown" value={`${Math.round(rows.reduce((t, r) => t + r.x.discountPct, 0) / Math.max(1, rows.length))}%`} hint="Off M.R.P." />
        <Stat label="Waiting for approval" value={pending.length} tone={pending.length ? 'warn' : undefined} />
      </div>
      <Tabs tabs={[['prices', 'Published prices'], ['rules', 'Markup rules'], ['approvals', 'Approvals', pending.length]]} value={tab} onChange={setTab} />
      {tab === 'prices' && (
        <Card flush>
          <DataTable id="prices" rows={rows} rowKey={r => r.o.id} onRow={r => setCalc(r.o.id)} exportName="tyreit-prices"
            filters={[
              { key: 'brand', label: 'Brand', options: db.brands.map(b => [b.id, b.name]), get: r => r.p.brandId },
              { key: 'flag', label: 'Flag', options: [['floor', 'Below floor'], ['mrp', 'At M.R.P.'], ['cap', 'Capped at M.R.P.'], ['override', 'Owner override']], get: r => [r.x.belowFloor ? 'floor' : '', r.x.atMrp ? 'mrp' : '', r.x.capped ? 'cap' : '', r.o.ownerForcesDiscount || r.o.override != null ? 'override' : ''] },
            ]}
            bulk={(api.sample ? propose : publish) ? (ids, clear) => (
              <>
                <Button size="sm" onClick={() => mrp(ids, { sellAtMrp: true }, 'Partner sells at M.R.P.', clear)}>Partner sells at M.R.P.</Button>
                <Button size="sm" onClick={() => mrp(ids, { sellAtMrp: false }, 'Back to discounted price', clear)}>Back to discount</Button>
                {publish && api.sample && <Button size="sm" variant="primary" onClick={() => mrp(ids, { ownerForcesDiscount: true }, 'Force discounted price', clear)}>Owner: force discount</Button>}
                {publish && api.sample && <Button size="sm" onClick={() => mrp(ids, { ownerForcesDiscount: false }, 'Remove override', clear)}>Remove override</Button>}
              </>
            ) : undefined}
            columns={[
              { key: 'product', label: 'Product', value: r => `${productName(r.p, l)} ${r.p.sku}`, render: r => <><strong>{productName(r.p, l)}</strong><span className="sub">{r.p.sku}</span></> },
              { key: 'net', label: 'Partner net', num: true, value: r => r.x.net / 100, render: r => inr(r.x.net), hide: 'sm' },
              { key: 'mrp', label: 'M.R.P.', num: true, value: r => r.x.mrp / 100, render: r => <span className={r.x.atMrp ? '' : 'strike'}>{inr(r.x.mrp)}</span> },
              { key: 'price', label: 'Customer price', num: true, value: r => r.x.price / 100, render: r => <><strong>{inr(r.x.price)}</strong><span className="sub">{r.x.atMrp ? 'At M.R.P.' : `${r.x.discountPct}% off`}</span></> },
              { key: 'spread', label: 'Commission', num: true, value: r => r.x.spread / 100, render: r => inr(r.x.spread) },
              { key: 'net2', label: 'After fee', num: true, value: r => r.x.contribution / 100, render: r => inr(r.x.contribution), hide: 'md' },
              { key: 'flags', label: 'Flags', value: r => [r.x.belowFloor && 'Below floor', r.x.capped && 'Capped', r.o.ownerForcesDiscount && 'Override'].filter(Boolean).join(', ') || '—', render: r => <span className="row wrap">{r.x.belowFloor && <Badge tone="bad">Below floor</Badge>}{r.x.capped && <Badge tone="warn">Capped</Badge>}{r.o.ownerForcesDiscount && <Badge tone="brand">Override</Badge>}</span>, hide: 'sm' },
            ]} />
        </Card>
      )}
      {tab === 'rules' && (
        <>
          <Note>The most specific rule wins: product override, then brand price band, then brand default, then global default. Prices are rounded to end in {['x9', 'near9'].includes(db.settings.pricing.rounding) ? '9' : db.settings.pricing.rounding === 'x99' ? '99' : 'the exact amount'} and never pass M.R.P.</Note>
          <Card flush><div className="table-scroll"><table>
            <thead><tr><th>Level</th><th>Applies to</th><th className="num">Markup</th><th className="num hide-sm">Listings</th><th className="hide-sm">From</th><th /></tr></thead>
            <tbody>{db.rules.filter(r => r.status === 'active').sort((a, b) => RANK[a.scope] - RANK[b.scope]).map(r => (
              <tr key={r.id}><td><Badge>{LEVEL[r.scope]}</Badge></td><td><strong>{ruleTarget(r, l)}</strong>{r.note && <span className="sub">{r.note}</span>}</td><td className="num">{markup(r)}</td>
                <td className="num hide-sm">{rows.filter(x => x.x.ruleId === r.id).length}</td><td className="hide-sm">{date(r.effectiveFrom)}{r.effectiveFrom > Date.now() && <span className="sub">Not yet started</span>}</td>
                <td className="num">{publish && <Button size="sm" variant="ghost" onClick={async () => { const why = await ask({ title: 'Archive this rule', confirm: 'Archive', danger: true, reason: 'Reason' }); if (why) run(api.archiveRule(r.id, why), 'Rule archived') }}>Archive</Button>}</td></tr>
            ))}</tbody>
          </table></div></Card>
        </>
      )}
      {tab === 'approvals' && (pending.length ? pending.map(r => <Approval key={r.id} r={r} />) : <Card><Empty title="Nothing waiting for approval" /></Card>)}
      {adding && <NewRule onClose={() => setAdding(false)} onDone={direct => { setAdding(false); setTab(direct ? 'rules' : 'approvals') }} />}
      {calc && <Calc id={calc} onClose={() => setCalc(null)} />}
    </>
  )
}

/** Old price against new price for every listing a rule would touch. */
function Preview({ rule }: { rule: PriceRule }) {
  const l = useLookups(), { db } = l
  const changes = useMemo(() => {
    const at = Math.max(Date.now(), rule.effectiveFrom)
    const next = [...db.rules.filter(r => r.id !== rule.id), { ...rule, status: 'active' as const, effectiveFrom: at }]
    return db.offers.filter(o => l.products.has(o.productId)).map(o => { const p = l.products.get(o.productId)!; return { o, p, was: resolvePrice(p, o, db.rules, db.settings, at), now: resolvePrice(p, o, next, db.settings, at) } }).filter(x => x.now.ruleId === rule.id)
  }, [db, rule])
  const moved = changes.filter(c => c.was.price !== c.now.price), low = changes.filter(c => c.now.belowFloor)
  return (
    <div className="stack">
      <div className="row wrap"><Badge>{changes.length} listings use it</Badge><Badge tone="info">{moved.length} prices change</Badge><Badge tone={low.length ? 'bad' : 'good'}>{low.length} below floor</Badge></div>
      {moved.length > 0 && <div className="table-scroll" style={{ maxHeight: 260 }}><table className="plain">
        <thead><tr><th>Product</th><th className="num">Now</th><th className="num">New</th><th className="num">Commission</th></tr></thead>
        <tbody>{moved.slice(0, 40).map(c => <tr key={c.o.id}><td>{productName(c.p, l)}</td><td className="num">{inr(c.was.price)}</td><td className="num"><strong>{inr(c.now.price)}</strong></td><td className="num" style={c.now.belowFloor ? { color: 'var(--red-deep)' } : undefined}>{inr(c.now.spread)}</td></tr>)}</tbody>
      </table></div>}
    </div>
  )
}

function Approval({ r }: { r: PriceRule }) {
  const l = useLookups(), me = useMe()!
  const low = l.db.offers.filter(o => l.products.has(o.productId)).some(o => { const x = resolvePrice(l.products.get(o.productId)!, o, l.db.rules.map(a => (a.id === r.id ? { ...a, status: 'active' as const } : a)), l.db.settings, Math.max(Date.now(), r.effectiveFrom)); return x.ruleId === r.id && x.belowFloor })
  const decide = async (approve: boolean, override = false) => {
    const why = await ask({ title: override ? 'Publish below the margin floor' : approve ? 'Publish this rule' : 'Reject this rule', confirm: approve ? 'Publish' : 'Reject', danger: !approve || override, reason: 'Reason' })
    if (why) run(api.decideRule(r.id, approve, why, override), approve ? 'Rule published' : 'Rule rejected')
  }
  return (
    <Card title={`${LEVEL[r.scope]}: ${ruleTarget(r, l)} ${markup(r)}`} sub={`${r.createdBy ? `Proposed by ${r.createdBy} · s` : 'S'}tarts ${date(r.effectiveFrom)}${r.note ? ` · ${r.note}` : ''}`}
      actions={can(me.role, 'pricing.publish') ? <><Button variant="danger" onClick={() => decide(false)}>Reject</Button>{low && api.sample ? <Button onClick={() => decide(true, true)}>Override floor and publish</Button> : <Button variant="primary" onClick={() => decide(true)}>Publish</Button>}</> : <Badge tone="warn">Waiting for the owner</Badge>}>
      {low && !api.sample && <Note tone="warn">Some listings would fall below the margin floor. The server takes those off sale.</Note>}
      <Preview rule={r} />
    </Card>
  )
}

function NewRule({ onClose, onDone }: { onClose: () => void; onDone: (direct: boolean) => void }) {
  const l = useLookups(), { db } = l, me = useMe()!
  // The server publishes the owner's own rule at once; everyone else's waits for the owner.
  const direct = !api.sample && me.role === 'owner'
  const [scope, setScope] = useState<PriceRule['scope']>('brand'), [brandId, setBrand] = useState(db.brands[0]?.id ?? ''), [productId, setProduct] = useState(db.products[0]?.id ?? '')
  const [mode, setMode] = useState<'pct' | 'flat'>('pct'), [value, setValue] = useState('10'), [min, setMin] = useState('0'), [max, setMax] = useState('5000'), [from, setFrom] = useState(dayInput(Date.now())), [note, setNote] = useState('')
  const draft: PriceRule = {
    id: 'draft', scope, mode, value: mode === 'pct' ? +value : R(+value), effectiveFrom: from === dayInput(Date.now()) ? Date.now() : dayStart(from), status: 'pending', createdBy: '', note,
    brandId: scope === 'brand' || scope === 'band' ? brandId : undefined, productId: scope === 'sku' ? productId : undefined, min: scope === 'band' ? R(+min) : undefined, max: scope === 'band' ? R(+max) : undefined,
  }
  return (
    <Modal title="New markup rule" wide onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!value} onClick={async () => { const { id: _i, status: _s, createdBy: _c, ...rule } = draft; if (await run(api.proposeRule(rule), direct ? 'Rule published' : 'Sent for approval')) onDone(direct) }}>{direct ? 'Publish now' : 'Send for approval'}</Button></>}>
      <div className="form">
        <Field label="Level"><select value={scope} onChange={e => setScope(e.target.value as PriceRule['scope'])}>{Object.entries(LEVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {(scope === 'brand' || scope === 'band') && <Field label="Brand"><select value={brandId} onChange={e => setBrand(e.target.value)}>{db.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
        {scope === 'sku' && <Field label="Product"><select value={productId} onChange={e => setProduct(e.target.value)}>{db.products.map(p => <option key={p.id} value={p.id}>{p.sku} · {productName(p, l)}</option>)}</select></Field>}
        {scope === 'band' && <><Field label="Net price from (₹)"><input type="number" value={min} onChange={e => setMin(e.target.value)} /></Field><Field label="Net price up to (₹)"><input type="number" value={max} onChange={e => setMax(e.target.value)} /></Field></>}
        <Field label="Markup type"><select value={mode} onChange={e => setMode(e.target.value as 'pct' | 'flat')}><option value="pct">Percentage</option><option value="flat">Fixed amount</option></select></Field>
        <Field label={mode === 'pct' ? 'Markup (%)' : 'Markup (₹ per unit)'}><input type="number" min={0} value={value} onChange={e => setValue(e.target.value)} /></Field>
        <Field label="Starts on"><input type="date" min={dayInput(Date.now())} value={from} onChange={e => setFrom(e.target.value || dayInput(Date.now()))} /></Field>
        <Field label="Note"><input value={note} onChange={e => setNote(e.target.value)} /></Field>
      </div>
      <Preview rule={draft} />
    </Modal>
  )
}

function Calc({ id, onClose }: { id: string; onClose: () => void }) {
  const l = useLookups(), o = l.offers.get(id)!, p = l.products.get(o.productId)!, x = currentPrice(p, o, l.db.rules, l.db.settings)
  return (
    <Modal title="How this price was reached" onClose={onClose}>
      <p><strong>{productName(p, l)}</strong><span className="sub">{p.sku} · {l.partners.get(o.partnerId)?.name}</span></p>
      <ol style={{ paddingLeft: 18, margin: 0, lineHeight: 2 }}>{x.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <Note tone={x.belowFloor ? 'bad' : 'good'}>Customer pays <strong>{inr(x.price)}</strong> (M.R.P. {inr(x.mrp)}). Commission {inr(x.spread)}, about {inr(x.contribution)} after the payment fee. Tax basis is still to be confirmed by the CA.</Note>
    </Modal>
  )
}

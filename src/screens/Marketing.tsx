import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { api, useDb } from '../data'
import { contentWarnings } from '../data/rules'
import type { Banner, Coupon } from '../data/types'
import { date, dayInput, dayStart, exportCsv, inr } from '../lib/format'
import { Badge, Button, Card, Field, Modal, Note, PageHeader, Switch, Tabs, run } from '../ui/kit'

const PLACES = ['Home top', 'Home middle', 'Shop', 'Cart', 'Order tracking']
const live = (x: { active: boolean; from: number; to: number }) => (!x.active ? <Badge>Off</Badge> : x.from > Date.now() ? <Badge tone="info">Scheduled</Badge> : x.to && x.to < Date.now() ? <Badge tone="warn">Ended</Badge> : <Badge tone="good">Live</Badge>)

export default function Marketing() {
  const db = useDb()
  const [tab, setTab] = useState<'banners' | 'offers' | 'shop'>('banners')
  const [banner, setBanner] = useState<Banner | null>(null), [coupon, setCoupon] = useState<Coupon | null>(null)
  const brands = [...db.brands].sort((a, b) => a.rank - b.rank)
  const newBanner = (): Banner => ({ id: 'b-' + Date.now(), title: '', body: '', placement: api.sample ? PLACES[0] : '', active: !api.sample, from: Date.now(), to: Date.now() + 30 * 86400000 })
  const newCoupon = (): Coupon => ({ id: 'cp-' + Date.now(), code: '', description: '', kind: 'flat', value: 10000, max: 100, used: 0, funding: 'Platform', from: Date.now(), to: Date.now() + 14 * 86400000, active: false, attribution: '' })
  return (
    <>
      <PageHeader title="Marketing" sub="Banners, offers and what the shop shows first."
        actions={tab === 'banners' ? <Button variant="primary" icon={<Plus size={16} />} onClick={() => setBanner(newBanner())}>New banner</Button> : tab === 'offers' ? <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCoupon(newCoupon())}>New offer</Button> : undefined} />
      <Tabs tabs={[['banners', 'Banners'], ['offers', 'Offers and coupons'], ['shop', 'Shop order']]} value={tab} onChange={setTab} />
      {tab === 'banners' && (
        <>
          <Note>Customers must never read a partner’s name or the word “showroom”. Banners and replies are checked before they are saved.{!api.sample && ' Switching a banner off removes it.'}</Note>
          <div className="three">
            {db.banners.map(b => (
              <Card key={b.id} title={b.title} sub={api.sample ? `${b.placement} · ${date(b.from)} to ${date(b.to)}` : b.placement || 'No link'} actions={live(b)}>
                <p>{b.body}</p>
                <div className="row" style={{ marginTop: 12 }}><Button size="sm" onClick={() => setBanner(b)}>Edit</Button><span className="grow" /><Switch label={`${b.title} on`} on={b.active} onChange={v => run(api.saveBanner({ ...b, active: v }), v ? 'Banner switched on' : 'Banner switched off')} /></div>
              </Card>
            ))}
          </div>
        </>
      )}
      {tab === 'offers' && (
        <Card flush actions={<Button size="sm" variant="ghost" onClick={() => exportCsv('tyreit-offers', ['code', 'description', 'used', 'limit', 'funded by', 'attribution'], db.coupons.map(c => [c.code, c.description, c.used, c.max, c.funding, c.attribution]))}>Export CSV</Button>} title="Offers">
          <div className="table-scroll"><table>
            <thead><tr><th>Code</th><th>Gives</th><th className="hide-sm">Brand</th><th className="num">Used</th><th className="hide-md">Paid by</th><th className="hide-md">Campaign link</th><th>State</th><th /></tr></thead>
            <tbody>{db.coupons.map(c => (
              <tr key={c.id} className={api.sample ? 'click' : ''} tabIndex={api.sample ? 0 : undefined} onClick={() => api.sample && setCoupon(c)} onKeyDown={e => api.sample && e.key === 'Enter' && e.target === e.currentTarget && setCoupon(c)}>
                <td><strong>{c.code}</strong><span className="sub">{c.description}</span></td>
                <td>{c.kind === 'free_fitting' ? 'Free fitting' : c.kind === 'pct' ? `${c.value}% off` : `${inr(c.value)} off`}</td>
                <td className="hide-sm">{db.brands.find(b => b.id === c.brandId)?.name ?? 'All'}</td>
                <td className="num">{c.used} of {c.max}</td><td className="hide-md">{c.funding}</td><td className="hide-md">{c.attribution ? `?src=${c.attribution}` : '—'}</td><td>{live(c)}</td>
                <td onClick={e => e.stopPropagation()}><Switch label={`${c.code} on`} on={c.active} disabled={!api.sample && !c.active} onChange={v => run(api.saveCoupon({ ...c, active: v }), v ? 'Offer switched on' : 'Offer switched off')} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}
      {tab === 'shop' && (
        <Card title="Brand order in the shop" sub="The top brand is shown first. The client asked for MRF first.">
          {brands.map((b, i) => (
            <div key={b.id} className="check-row">
              <strong style={{ width: 28 }}>{i + 1}</strong><span className="grow">{b.name}{!b.active && <span className="sub">Not live yet</span>}</span>
              <Button size="sm" aria-label={`Move ${b.name} up`} disabled={i === 0} icon={<ArrowUp size={14} />} onClick={() => run(api.rankBrand(b.id, -1))} />
              <Button size="sm" aria-label={`Move ${b.name} down`} disabled={i === brands.length - 1} icon={<ArrowDown size={14} />} onClick={() => run(api.rankBrand(b.id, 1))} />
            </div>
          ))}
        </Card>
      )}
      {banner && <BannerEditor b={banner} onClose={() => setBanner(null)} />}
      {coupon && <CouponEditor c={coupon} onClose={() => setCoupon(null)} />}
    </>
  )
}

function BannerEditor({ b, onClose }: { b: Banner; onClose: () => void }) {
  const db = useDb()
  const [v, setV] = useState(b)
  const warn = contentWarnings(`${v.title} ${v.body}`, db.partners)
  return (
    <Modal title="Banner" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" disabled={!v.title.trim() || warn.length > 0} onClick={async () => (await run(api.saveBanner(v), 'Banner saved')) && onClose()}>Save banner</Button></>}>
      <Field label="Title"><input value={v.title} maxLength={60} onChange={e => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Text"><textarea rows={3} value={v.body} maxLength={160} onChange={e => setV({ ...v, body: e.target.value })} /></Field>
      {warn.map(w => <Note key={w} tone="bad">{w}</Note>)}
      <div className="form">
        {api.sample
          ? <Field label="Where"><select value={v.placement} onChange={e => setV({ ...v, placement: e.target.value })}>{PLACES.map(p => <option key={p}>{p}</option>)}</select></Field>
          : <Field label="Link (optional)"><input value={v.placement} onChange={e => setV({ ...v, placement: e.target.value })} /></Field>}
        <label className="row"><input type="checkbox" checked={v.active} onChange={e => setV({ ...v, active: e.target.checked })} />Switched on</label>
        {api.sample && <Field label="From"><input type="date" value={dayInput(v.from)} onChange={e => e.target.value && setV({ ...v, from: dayStart(e.target.value) })} /></Field>}
        {api.sample && <Field label="Until"><input type="date" value={dayInput(v.to)} onChange={e => e.target.value && setV({ ...v, to: dayStart(e.target.value) })} /></Field>}
      </div>
      <div className="note" style={{ background: 'var(--maroon)', color: 'var(--butter)' }}><div><strong style={{ fontSize: 18 }}>{v.title || 'Title'}</strong><div>{v.body || 'Text'}</div></div></div>
    </Modal>
  )
}

function CouponEditor({ c, onClose }: { c: Coupon; onClose: () => void }) {
  const db = useDb()
  const [v, setV] = useState(c)
  return (
    <Modal title={c.code || 'New offer'} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Keep as is</Button><Button variant="primary" onClick={async () => (await run(api.saveCoupon(v), 'Offer saved')) && onClose()}>Save offer</Button></>}>
      <div className="form">
        <Field label="Code"><input value={v.code} onChange={e => setV({ ...v, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></Field>
        <Field label="Type"><select value={v.kind} onChange={e => setV({ ...v, kind: e.target.value as Coupon['kind'], value: e.target.value === 'pct' ? 5 : e.target.value === 'flat' ? 10000 : 0 })}><option value="flat">Amount off</option><option value="pct">Percentage off</option>{api.sample && <option value="free_fitting">Free fitting</option>}</select></Field>
        {v.kind !== 'free_fitting' && <Field label={v.kind === 'pct' ? 'Percent' : 'Amount (₹)'}><input type="number" value={v.kind === 'pct' ? v.value : v.value / 100} onChange={e => setV({ ...v, value: v.kind === 'pct' ? +e.target.value : Math.round(+e.target.value * 100) })} /></Field>}
        <Field label="Brand"><select value={v.brandId ?? ''} onChange={e => setV({ ...v, brandId: e.target.value || undefined })}><option value="">All brands</option>{db.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        <Field label="Description" wide><input value={v.description} onChange={e => setV({ ...v, description: e.target.value })} /></Field>
        <Field label="Most redemptions"><input type="number" value={v.max} onChange={e => setV({ ...v, max: +e.target.value })} /></Field>
        {api.sample && <Field label="Who pays"><select value={v.funding} onChange={e => setV({ ...v, funding: e.target.value as Coupon['funding'] })}><option>Platform</option><option>Service partner</option><option>Brand</option></select></Field>}
        <Field label="From"><input type="date" value={dayInput(v.from)} onChange={e => e.target.value && setV({ ...v, from: dayStart(e.target.value) })} /></Field>
        <Field label="Until"><input type="date" value={dayInput(v.to)} onChange={e => e.target.value && setV({ ...v, to: dayStart(e.target.value) })} /></Field>
        <Field label="Campaign tag for links" wide><input value={v.attribution} onChange={e => setV({ ...v, attribution: e.target.value.replace(/[^a-z0-9-]/g, '') })} /></Field>
        {api.sample && <label className="row wide"><input type="checkbox" checked={v.active} onChange={e => setV({ ...v, active: e.target.checked })} />Switched on</label>}
      </div>
    </Modal>
  )
}

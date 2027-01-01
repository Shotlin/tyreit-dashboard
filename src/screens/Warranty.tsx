/* Warranty claims dealers send in. The office moves each one on; the dealer is told. */
import { useState } from 'react'
import { api, useDb } from '../data'
import { CLAIM_NEXT } from '../data/rules'
import type { Claim, ClaimStatus } from '../data/types'
import { cap, dateTime, when } from '../lib/format'
import { Badge, Button, Card, Facts, Field, Modal, PageHeader, run, type Tone } from '../ui/kit'
import { DataTable } from '../ui/table'

const STATE: Record<ClaimStatus, [string, Tone]> = {
  submitted: ['New', 'warn'], reviewing: ['Being checked', 'info'], sent_to_maker: ['With the tyre maker', 'info'],
  approved: ['Approved', 'good'], rejected: ['Not accepted', 'bad'], closed: ['Closed', 'neutral'],
}
const MOVE: Record<ClaimStatus, string> = { submitted: '', reviewing: 'Start checking', sent_to_maker: 'Send to tyre maker', approved: 'Approve', rejected: 'Do not accept', closed: 'Close' }
const words = (s: string) => cap(s.replaceAll('_', ' '))

export default function Warranty() {
  const db = useDb()
  const [open, setOpen] = useState('')
  const claim = db.claims.find(c => c.id === open)
  return (
    <>
      <PageHeader title="Warranty claims" sub="Sent in by service partners. Each change is shown to the partner." />
      <Card flush>
        <DataTable id="warranty" rows={db.claims} rowKey={c => c.id} onRow={c => setOpen(c.id)} exportName="tyreit-warranty-claims" empty="No warranty claims"
          filters={[{ key: 'state', label: 'State', options: Object.entries(STATE).map(([k, v]) => [k, v[0]]), get: c => c.status }]}
          columns={[
            { key: 'no', label: 'Claim', value: c => c.no, render: c => <><strong>{c.no}</strong><span className="sub">{when(c.at)}</span></> },
            { key: 'tyre', label: 'Tyre', value: c => `${c.tyre} ${c.size ?? ''}`, render: c => <>{c.tyre}<span className="sub">{c.size}</span></> },
            { key: 'damage', label: 'Damage', value: c => words(c.damage), hide: 'sm' },
            { key: 'partner', label: 'Service partner', value: c => c.partnerName, hide: 'md' },
            { key: 'state', label: 'State', value: c => STATE[c.status][0], render: c => <Badge tone={STATE[c.status][1]}>{STATE[c.status][0]}</Badge> },
          ]} />
      </Card>
      {claim && <ClaimDrawer key={claim.id} c={claim} onClose={() => setOpen('')} />}
    </>
  )
}

function ClaimDrawer({ c, onClose }: { c: Claim; onClose: () => void }) {
  const [note, setNote] = useState('')
  const next = CLAIM_NEXT[c.status]
  const move = async (to: ClaimStatus) => { if (await run(api.moveClaim(c.id, to, note.trim()), STATE[to][0])) setNote('') }
  return (
    <Modal title={`Claim ${c.no}`} side onClose={onClose}
      footer={next.length ? <>{next.map(to => <Button key={to} variant={to === 'rejected' ? 'danger' : 'primary'} disabled={to === 'rejected' && note.trim().length < 3} onClick={() => move(to)}>{MOVE[to]}</Button>)}</> : undefined}>
      <p><Badge tone={STATE[c.status][1]}>{STATE[c.status][0]}</Badge></p>
      <Facts items={[
        ['Tyre', [c.tyre, c.size].filter(Boolean).join(' ')], ['Damage', words(c.damage)], ['Week code', c.weekCode ?? '—'], ['Serial', c.serial ?? '—'],
        ['Order', c.orderNo ?? '—'], ['Service partner', c.partnerName], ['Customer', [c.customer?.name, c.customer?.phone].filter(Boolean).join(' · ') || '—'], ['Partner’s notes', c.notes ?? '—'],
      ]} />
      {!!c.photos.length && <div className="row wrap">{c.photos.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Photo ${i + 1}`} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8 }} /></a>)}</div>}
      <ul className="timeline">{[...c.history].reverse().map((h, i) => <li key={i}>{STATE[h.status][0]}{h.note && `: ${h.note}`}<small>{dateTime(h.at)}</small></li>)}</ul>
      {!!next.length && <Field label="Note to the service partner" hint="Needed when a claim is not accepted."><textarea rows={3} value={note} onChange={e => setNote(e.target.value)} /></Field>}
    </Modal>
  )
}

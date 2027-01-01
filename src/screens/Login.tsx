import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { api, useDb } from '../data'
import { DEMO_CODE } from '../data/mock'
import { home, ROLE_NAME } from '../data/roles'
import type { Challenge } from '../data/api'
import { Button, Field, Tabs, run } from '../ui/kit'
import { Logo } from '../ui/logo'

export default function Login() {
  return api.serverAuth ? <ServerLogin /> : <SampleLogin />
}

function ServerLogin() {
  const auth = api.serverAuth!, go = useNavigate()
  const [kind, setKind] = useState<'office' | 'field'>('office')
  const [phone, setPhone] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState('')
  const [sent, setSent] = useState<Challenge | null>(null), [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    if (!sent) await run((async () => {
      const r = await (kind === 'office' ? auth.password(phone, password) : auth.phoneCode(phone))
      if ('role' in r) go(home(r.role))
      else setSent(r)
    })())
    else await run((async () => { const u = await auth.verify(sent, code); go(home(u.role)) })())
    setBusy(false)
  }
  const restart = () => { setSent(null); setCode('') }
  return (
    <div className="login">
      <LoginArt />
      <form onSubmit={submit}>
        <h1>Sign in</h1>
        <Tabs tabs={[['office', 'Office'], ['field', 'Driver or workshop']]} value={kind} onChange={k => { setKind(k); restart() }} />
        <Field label="Mobile number"><input inputMode="tel" autoComplete="username" value={phone} disabled={!!sent} onChange={e => setPhone(e.target.value)} placeholder="10-digit number" /></Field>
        {kind === 'office' && !sent && <Field label="Password"><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>}
        {sent && (
          <Field label={kind === 'office' ? '6-digit code from your authenticator' : 'Sign-in code'} hint={import.meta.env.DEV && sent.devCode && <>Test server code: <button type="button" className="link" onClick={() => setCode(sent.devCode!)}>{sent.devCode} (fill it in)</button></>}>
            <input inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={8} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        <Button variant="primary" type="submit" icon={<ShieldCheck size={16} />} disabled={busy || phone.replace(/\D/g, '').length < 10 || (sent ? code.length < 4 : kind === 'office' && !password)}>{sent ? 'Sign in' : 'Continue'}</Button>
        {sent && <Button variant="ghost" onClick={restart}>Start again</Button>}
      </form>
    </div>
  )
}

const LoginArt = () => <div className="login-art"><Logo height={76} ink="var(--butter)" /><p>Every order, every partner, every rupee. One calm screen.</p></div>

function SampleLogin() {
  const db = useDb(), go = useNavigate()
  const [id, setId] = useState('u-owner'), [code, setCode] = useState('')
  const who = db.staff.find(s => s.id === id)!
  return (
    <div className="login">
      <LoginArt />
      <form onSubmit={async e => { e.preventDefault(); if (await run(api.signIn(id, code))) go(home(who.role)) }}>
        <h1>Sign in</h1>
        <p className="muted">Sample accounts. No server is connected.</p>
        <Field label="Account">
          <select value={id} onChange={e => { setId(e.target.value); setCode('') }}>
            {db.staff.filter(s => s.active).map(s => <option key={s.id} value={s.id}>{s.name} · {ROLE_NAME[s.role]}</option>)}
          </select>
        </Field>
        {who.mfa && (
          <Field label="6-digit check code" hint={<>Demo code: <button type="button" className="link" onClick={() => setCode(DEMO_CODE)}>{DEMO_CODE} (fill it in)</button></>}>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        <Button variant="primary" type="submit" icon={<ShieldCheck size={16} />} disabled={who.mfa && code.length !== 6}>Sign in</Button>
      </form>
    </div>
  )
}

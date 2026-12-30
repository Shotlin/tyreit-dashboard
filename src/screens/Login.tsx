import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { api, useDb } from '../data'
import { DEMO_CODE } from '../data/mock'
import { home, ROLE_NAME } from '../data/roles'
import { Button, Field, run } from '../ui/kit'
import { Logo } from '../ui/logo'

export default function Login() {
  const db = useDb(), go = useNavigate()
  const [id, setId] = useState('u-owner'), [code, setCode] = useState('')
  const who = db.staff.find(s => s.id === id)!
  return (
    <div className="login">
      <div className="login-art"><Logo height={76} ink="var(--butter)" /><p>Every order, every partner, every rupee. One calm screen.</p></div>
      <form onSubmit={async e => { e.preventDefault(); if (await run(api.signIn(id, code))) go(home(who.role)) }}>
        <h1>Sign in</h1>
        <p className="muted">Sample accounts. The real sign-in comes with the backend.</p>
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

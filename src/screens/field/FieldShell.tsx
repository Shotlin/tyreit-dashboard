import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, useMe } from '../../data'
import { can } from '../../data/roles'
import { Button } from '../../ui/kit'
import { Logo } from '../../ui/logo'

/** Phone-first frame for people on the road or in the bay. */
export function FieldShell({ title, children }: { title: string; children: ReactNode }) {
  const me = useMe()!, go = useNavigate()
  return (
    <div className="field-app">
      <header className="field-top">
        <Logo height={26} ink="var(--butter)" />
        <span><strong>{title}</strong><small>{me.name}</small></span>
        {can(me.role, 'overview') ? <Button size="sm" onClick={() => go('/')}>Dashboard</Button> : <Button size="sm" onClick={() => api.signOut()}>Sign out</Button>}
      </header>
      <main className="field-main">{children}</main>
    </div>
  )
}

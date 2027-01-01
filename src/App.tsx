import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { api, useDb, useMe } from './data'
import { can, home, type Cap } from './data/roles'
import { Card, Empty, Overlays } from './ui/kit'
import { Shell } from './ui/shell'
import Login from './screens/Login'
import Overview from './screens/Overview'
import Live from './screens/Live'
import Exceptions from './screens/Exceptions'
import Orders from './screens/Orders'
import OrderDetail from './screens/OrderDetail'
import Partners, { PartnerDetail } from './screens/Partners'
import Stock from './screens/Stock'
import Catalogue from './screens/Catalogue'
import Pricing from './screens/Pricing'
import Logistics from './screens/Logistics'
import Workshop from './screens/Workshop'
import Customers from './screens/Customers'
import Warranty from './screens/Warranty'
import Marketing from './screens/Marketing'
import Finance from './screens/Finance'
import Reports from './screens/Reports'
import { Audit, Settings, Team } from './screens/Control'

const Driver = lazy(() => import('./screens/field/Driver'))
const Bay = lazy(() => import('./screens/field/Bay'))

/** A screen the role may not open says so, instead of rendering. */
function Guard({ cap, children }: { cap: Cap; children: ReactNode }) {
  const me = useMe()!
  return can(me.role, cap) ? children : <Card><Empty title="Your role cannot open this screen" hint="Ask the owner if you need it." /></Card>
}

export default function App() {
  const me = useMe(), db = useDb()
  const g = (cap: Cap, el: ReactNode) => <Guard cap={cap}>{el}</Guard>
  return (
    <BrowserRouter>
      {!me ? <Login /> : !api.sample && !db.ready ? <Empty title="Loading…" /> : (
        <Suspense fallback={<Empty title="Loading…" />}>
          <Routes>
            <Route path="field/driver" element={g('field.driver', <Driver />)} />
            <Route path="field/workshop" element={g('field.workshop', <Bay />)} />
            {home(me.role) !== '/' ? <Route path="*" element={<Navigate to={home(me.role)} replace />} /> : (
              <Route element={<Shell />}>
                <Route index element={g('overview', <Overview />)} />
                <Route path="live" element={g('orders.view', <Live />)} />
                <Route path="exceptions" element={g('orders.view', <Exceptions />)} />
                <Route path="orders" element={g('orders.view', <Orders />)} />
                <Route path="orders/:id" element={g('orders.view', <OrderDetail />)} />
                <Route path="partners" element={g('partners.view', <Partners />)} />
                <Route path="partners/:id" element={g('partners.view', <PartnerDetail />)} />
                <Route path="stock" element={g('stock.view', <Stock />)} />
                <Route path="catalogue" element={g('catalogue.edit', <Catalogue />)} />
                <Route path="pricing" element={g('pricing.view', <Pricing />)} />
                <Route path="logistics" element={g('logistics', <Logistics />)} />
                <Route path="workshop" element={g('workshop', <Workshop />)} />
                <Route path="warranty" element={g('warranty', <Warranty />)} />
                <Route path="customers" element={g('customers.view', <Customers />)} />
                <Route path="marketing" element={g('marketing', <Marketing />)} />
                <Route path="finance" element={g('finance.view', <Finance />)} />
                <Route path="reports" element={g('reports', <Reports />)} />
                <Route path="team" element={g('team', <Team />)} />
                <Route path="audit" element={g('audit', <Audit />)} />
                <Route path="settings" element={g('settings', <Settings />)} />
                <Route path="*" element={<Card><Empty title="Page not found" /></Card>} />
              </Route>
            )}
          </Routes>
        </Suspense>
      )}
      <Overlays />
    </BrowserRouter>
  )
}

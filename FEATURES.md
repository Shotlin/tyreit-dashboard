# Tyre It Dashboard: feature list

The master admin web app, plus the driver and workshop screens.
Written 2026-12-30 from the requirements spec (v1.0, 18 Dec 2026) and the client's three handwritten pages.

**Source:** `Spec` = requirements PDF (with its ID) · `Client #n` = item n in `../coordination/client-changes.md` · `Added` = not asked for, included because a marketplace control room needs it.

**Priority:** `P0` = needed for launch · `P1` = after the pilot.

## 1. See what is happening

| Feature | What it does | Source | P |
|---|---|---|---|
| Executive overview | Orders today, pending confirmations, unfulfilled tasks, completed sales, sales value (GMV), commission earned and settled, refunds, service visits, visible exceptions | Spec ADM-01 | P0 |
| Trends and mix | 14-day orders and sales value, sales by brand, by vehicle segment and by fulfilment choice, order funnel | Added | P0 |
| Live operations board | Every open order in stage columns with a countdown to its deadline; same-day orders pinned first | Added | P0 |
| Exception queue with time limits | Payment pending, stale stock, missed deadline, rejected by partner, cancellation, wrong tyre, missed appointment, failed delivery. Each has an owner, a time limit and an escalation state | Spec AT-15, §1; time limits Added | P0 |
| Alerts | Bell with unread count, grouped by urgency, links to the record | Added | P0 |
| Daily owner summary | One screen to review yesterday and today's exceptions | Spec §11 "semi-passive operations" | P0 |
| KPI targets | Confirmation time, seller acceptance, stock accuracy, refund rate, service attach, repeat rate, contribution per order | Spec §22 | P0 |

## 2. Service partners and brands

| Feature | What it does | Source | P |
|---|---|---|---|
| Onboard a new service partner | Step-by-step: business, KYC documents, location, brands, commercial terms, settlement account, review | Client #16, Spec §3 | P0 |
| Partner records | KYC approval, terms, account restrictions, settlement set-up, warranty information, public contact number | Spec ADM-03, Client #7 | P0 |
| Brand assignment | One primary partner per brand and territory, effective date, preferred fulfilment, history, open orders affected shown before a change | Spec ADM-02 | P0 |
| MRF lock | MRF orders route to the MRF partner first; override needs the owner and a reason | Spec §3, AT-01 | P0 |
| Backup directory | Private alternate sources with cost, verification and terms | Spec §3 | P0 |
| Partner scorecard | Acceptance rate, time to confirm, on-time rate, stock accuracy, returns | Spec ADM-03 | P0 |
| Name protection | Staff see the business name; every customer-facing preview says only "Service partner" | Client #8, #12 | P0 |

## 3. Catalogue, stock and price

| Feature | What it does | Source | P |
|---|---|---|---|
| Product master | Brand, pattern, size, load, speed, construction, tube/tubeless, segment, season, images, warranty; duplicate check | Spec ADM-06, CAT-01 | P0 |
| All segments, tyres and tubes | Bike, scooter, car, SUV, small, light and heavy commercial, tractor, off-road (OTR) | Client #4 | P0 |
| Condition types | New, retread and refurbished kept visibly distinct | Spec §9, AT-13 | P0 |
| Retread and refurbished section | Own section, always labelled; each listing is switched on by the owner and each type can be switched off. Spec §9 asks for specialist, legal and insurer sign-off first; the user chose full ordering (see `../coordination/user-app.md`) | Client #9 | P0 |
| CSV import and export | Row checks, duplicate detection, preview, staged approval, rollback | Spec CAT-06 | P0 |
| Deactivate unsafe items | With reason, logged | Spec ADM-06 | P0 |
| Private inventory | All partners' stock, reservations, stale stock, damaged/quarantined, net price, retail price, margin; export by brand and size | Spec ADM-04, ORD-02/03 | P0 |
| Price rules | Product override > brand + price band > brand > global; fixed or percentage; charm rounding | Spec ADM-05, PRI-02 | P0 |
| Preview before publishing | Every affected product with old price, new price and margin | Spec ADM-05 | P0 |
| Margin floor | Blocks publishing below the floor; owner override is logged | Spec PRI-04 | P0 |
| M.R.P. and discounted price | Every listing shows M.R.P. and the lower price; price never above M.R.P. | Client #3 | P0 |
| Sell at M.R.P. | The partner's per-listing choice, which the owner can override | Client #3 (working default) | P0 |
| Approvals and effective dates | A change waits for approval and starts on its date | Spec ADM-05 | P0 |
| Price calculator | Shows how one product's price was reached, rule by rule | Added | P0 |

## 4. Orders

| Feature | What it does | Source | P |
|---|---|---|---|
| Orders console | All orders and partner sub-orders; approve, auto-route, override, reject, assign pickup, monitor deadline, refund | Spec ADM-07 | P0 |
| State machine | Awaiting partner → awaiting payment → paid → in progress → out for delivery or ready → delivered or fitted → completed, plus cancelled, expired and refunds (names follow the backend contract) | Spec ORD-04 | P0 |
| Backup sourcing | Choose a verified alternate partner; new cost; customer approval recorded when price or seller changes | Spec ADM-08, AT-05 | P0 |
| Price snapshot | The frozen price, partner net, commission, tax and seller for the order | Spec PRI-05 | P0 |
| Modify order | Queue of change requests; staff change quantity, size, slot or address and see the difference to pay or refund | Client #15 | P0 |
| Cancel order | With reason and refund preview | Client #15, Spec ORD-04 | P0 |
| Return, change, replacement | No charge, except the price difference when the size changes, stated clearly | Client #13 | P0 |
| Same-day delivery | Promise time at least 30 minutes after payment; countdown; cut-off time; on/off | Client #2 | P0 |
| Three fulfilment choices | Delivery at the service partner, pickup and drop, tyre-only delivery | Spec §9, Client #7 | P0 |
| WhatsApp location | Paste or receive a shared location; it is attached to the order and opens in Maps | Client #18 | P0 |

## 5. Delivery and workshop

| Feature | What it does | Source | P |
|---|---|---|---|
| Logistics console | Pickup, showroom transfer, home delivery, vehicle pickup and return tasks; driver assignment; status | Spec ADM-09, LOG-01 | P0 |
| Driver records | Licence, vehicle type, insurance, availability | Spec LOG-04 | P0 |
| Custody evidence | Condition photos, odometer, fuel, keys, damage notes, one-time code | Spec LOG-03/05/06 | P0 |
| Pickup price and radius | Rs 129, only within 15 km of a service partner | Client #5, #6 | P0 |
| Delivery price | Minimum Rs 50 per tyre plus distance slabs | Spec LOG-02 | P0 |
| Localities and areas | Add, edit, switch off and import localities with PIN and distance | Client #17 | P0 |
| Service area map | Partners, 15 km circles and localities | Added | P0 |
| Appointments and bays | Slots, technicians, blackout times, capacity, reschedule | Spec ADM-10, SVC-02 | P0 |
| Job cards | Vehicle, odometer, pre-check, estimate, customer approval, technician, times, fitment check | Spec SVC-03/04 | P0 |
| Service catalogue and free fitting | Prices, discounts, first-order free fitting with duplicate block | Spec SVC-01/05/06 | P0 |
| **Driver screens** (phone) | My tasks, call, navigate, checklist, photos, one-time code, failed-delivery reason | Spec §14 | P0 |
| **Workshop screens** (phone/tablet) | Today's bay queue, start job, fitment check, extra-work approval, sign-off | Spec §15 | P0 |

## 6. Customers, money and growth

| Feature | What it does | Source | P |
|---|---|---|---|
| Customer records | Contact, consent, vehicles, orders, promo eligibility, repeat status; export restricted | Spec ADM-11 | P0 |
| Support tickets | Order-linked, priority, time limit, replies, escalation, grievance contact | Spec ADM-11, CUS-13 | P0 |
| Ledger | By order and seller: commission, service income, gateway fees, tax, refunds | Spec ADM-12 | P0 |
| Payouts and settlements | State per partner, due date, bank reference | Spec ADM-12, PAY-04 | P0 |
| Refund approvals | Limits by role; above the limit needs the owner | Spec PAY-06, §17 | P0 |
| Reconciliation | Gateway vs ledger vs bank mismatches; fixed by adjustment entries only | Spec PAY-07 | P0 |
| Invoices | Partner tyre invoice, commission invoice, service invoice, credit notes | Spec PAY-05, AT-10 | P0 |
| Banners and content | With a check that warns if text names a partner or says "showroom" | Spec ADM-13; check from Client #8, #12 | P0 |
| Offers and coupons | First-order offer, brand campaigns, limits, funding party, attribution links | Spec ADM-13, PRI-06/07 | P0 |
| MRF first | Brand order in the shop, MRF at the top | Client #10 | P0 |
| Reports | SKU and brand sales, partner reliability, order profit, finance, deliveries, workshop, support; date filter; CSV and PDF | Spec ADM-15 | P0 |
| Advanced insights | Campaign cost, return on ad spend, cohorts, abandoned carts, demand forecast | Spec ADM-16 | P1 (not built) |

## 7. Control and safety

| Feature | What it does | Source | P |
|---|---|---|---|
| Roles | Owner, Operations, Accounts, Workshop, Driver; each sees only their screens and data | Spec ADM-14, §17 | P0 |
| Invite, disable, offboard | With role and approval limit | Spec ADM-14 | P0 |
| Extra sign-in check (MFA) | Required for Owner, Operations and Accounts | Spec SEC-01 | P0 |
| Audit trail | Money, price, permission, seller, stock and invoice changes: who, when, before, after, reason; no edit or delete | Spec SEC-03 | P0 |
| Reason on every override | Required text, saved to the audit trail | Spec AT-12 | P0 |
| Pause automatic routing | By brand or area | Spec §11 | P0 |
| Settings | Business details, delivery and pickup, returns wording, time limits, approval limits | Spec §11 navigation | P0 |
| Logo | One place to replace the logo when the client's Speedway artwork arrives | Client #1 | P0 |

## 8. Speed and ease

| Feature | Source |
|---|---|
| Global search (Ctrl+K) across orders, customers, products, partners and screens | Added |
| Bulk actions on selected rows | Spec ADM-05 (prices); Added elsewhere |
| Saved views (filters and search) | Added |
| CSV export from every table, PDF from reports | Spec ADM-15; Added elsewhere |
| Keyboard access, clear errors, safe retry states | Spec NFR-04 |
| Works on phone, tablet and computer | Added |

## Not in this app

- Customer app, dealer app, backend: separate folders.
- Alignment history and reminders (Spec §16): later phase, deliberately not shown.
- Real payments, OTP, SMS, maps and file storage: the backend connects these. The dashboard runs on sample data, or on the backend with `npm run dev:live`.
- Permissions are only *mirrored* here. The backend must enforce them (Spec §17).

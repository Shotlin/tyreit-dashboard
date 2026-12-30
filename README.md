# Tyre It Dashboard

The master admin web app for Tyre It, with the driver and workshop-bay screens. React and TypeScript.

It runs on **sample data kept in the browser**. No order, payment, message or partner in it is real.

## Run it

```
npm install
npm run dev
```

Open http://localhost:5200. Pick an account on the sign-in screen. Owner, operations and accounts also need the demo code `246810`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 5200 |
| `npm test` | Rule and permission tests |
| `npm run build` | Type check and production build into `dist/` |

To start the sample again: Settings, then "Reset sample data".

## Where things are

- `FEATURES.md`: what the dashboard does and where each requirement comes from.
- `src/data/api.ts`: the one interface between the screens and the data.
- `src/data/mock.ts`, `seed.ts`: the sample implementation and sample data.
- `src/data/rules.ts`: pricing, delivery, same-day, refund and content rules.
- `src/screens/`: one file per area. Driver and bay screens are in `screens/field/`.
- `../coordination/dashboard.md`: decisions, and what is still needed from the backend.

## Connecting the real backend

Status, segment and type names already follow `Tyre It Backend/contract` v1. The HTTP adapter is **not written yet**: it will implement `DashboardApi` in place of the mock (chosen in `src/data/index.ts`), turn `...Paise` fields and ISO times into the shapes in `types.ts`, and hide actions the server has no endpoint for.

Permission checks here only shape the screens. The server must enforce them.

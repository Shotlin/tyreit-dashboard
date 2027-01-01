# Tyre It Dashboard

**To install the whole system on a server, follow [DEPLOY.md in tyreit-backend](https://github.com/Shotlin/tyreit-backend/blob/main/docs/DEPLOY.md).** It is a test system today; [LAUNCH.md](https://github.com/Shotlin/tyreit-backend/blob/main/docs/LAUNCH.md) lists what real orders still need.

The master admin web app for Tyre It, with the driver and workshop-bay screens. React and TypeScript.

It runs two ways: on **sample data kept in the browser** (no server needed), or **connected to Tyre It Backend**. No order, payment, message or partner in either is real.

## Run it on sample data

```
npm install
npm run dev
```

Open http://localhost:5200. Pick an account on the sign-in screen. Owner, operations and accounts also need the demo code `246810`.

| Command | What it does |
|---|---|
| `npm run dev` | Sample data, port 5200 |
| `npm run dev:live` | Connected to the backend in `.env.live`, port 5200 |
| `npm test` | Rule and permission tests |
| `npm run build` | Type check and production build on sample data into `dist/` |
| `npm run build:live` | The same, connected to the backend in `.env.live` |

To start the sample again: Settings, then "Reset sample data".

## Where things are

- `FEATURES.md`: what the dashboard does and where each requirement comes from.
- `src/data/api.ts`: the one interface between the screens and the data.
- `src/data/mock.ts`, `seed.ts`: the sample implementation and sample data.
- `src/data/server.ts`, `http.ts`: the backend implementation.
- `src/data/rules.ts`: pricing, delivery, same-day, refund and content rules.
- `src/screens/`: one file per area. Driver and bay screens are in `screens/field/`.
- `../coordination/dashboard.md`: decisions, and what is still needed from the backend.

## Run it connected to the backend

Start `Tyre It Backend` (port 4400, its own README says how), then `npm run dev:live` and open http://localhost:5200. Office roles sign in with phone, password and authenticator code; drivers and technicians with phone and a one-time code. A development backend shows the codes on the sign-in screen. Its test accounts are in the backend's seed script.

The server decides what each role may do, so some screens offer less than on sample data: fields and buttons the server has no endpoint for are hidden. `src/data/server.ts` turns server records into the shapes in `types.ts`. Change `.env.live` to point somewhere else.

## Put it on Vercel

`vercel.json` holds the build, the single-page rewrite and the security headers; search engines are told to stay out. Before building:

- Set `VITE_API_URL` in the Vercel project to the backend's https address. The build stops without it, because it would otherwise publish the sample data. Changing it needs a new build.
- Add the dashboard's web address to the backend's `CORS_ORIGINS`.

`npm run build:live` then `npm run preview` tries the built app and its headers against the local backend.

Permission checks here only shape the screens. The server must enforce them.

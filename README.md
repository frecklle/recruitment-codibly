# Smart Charging — Codibly IT Academy 2026

Full-stack app for the Codibly IT Academy 2026 recruitment task. It has three tabs:

1. **Miks energii** — the average energy mix of the UK for today, tomorrow and the day after.
2. **Najlepsze okno** — the cleanest 1–6 hour window for charging an EV in the next two days.
3. **Rezerwacje** — pick a charger, book it, see all bookings and cancel them.

On top of the task requirements I added one thing of my own: while booking, the form shows **how much clean energy the chosen slot has**, so the user can decide on their own whether that percentage is good enough for them. Details in [My own addition](#my-own-addition--clean-energy--for-a-chosen-slot).

The backend asks the [Carbon Intensity API](https://carbon-intensity.github.io/api-definitions/?shell#get-generation-from-to) for the energy data and PostgreSQL for the reservations. The frontend only talks to our backend, never to the external API.

> There is no live version right now. The app runs locally, and it will be deployed as a fresh Vercel project later.

---

## How to run it locally

You need **Node.js 20+** and a **PostgreSQL** database (Neon, Supabase or a local Postgres — any of them works).

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env        # then put your real DATABASE_URL in .env
```

Fill in `backend/.env`:

```env
PORT=3001
DATABASE_URL=postgresql://user:password@host:5432/dbname?sslmode=require
```

### 2. Create the tables

```bash
npm run db:schema
```

That runs `db/schema.sql` with `psql`. If you do not have `psql`, just paste the contents of [db/schema.sql](backend/db/schema.sql) into the SQL editor of your database provider.

### 3. Add the sample chargers

**Without this the booking form has an empty charger list.** There is no admin screen, so the chargers come from one script:

```bash
npm run db:seed
```

That runs [db/seed.sql](backend/db/seed.sql), which adds these five chargers:

| Name | Location |
| :--- | :--- |
| 10 Clipstone Street (Shell Recharge) | Clipstone Street, London |
| London - Canary Wharf Supercharger | Canada Square, London |
| London-Westfield Supercharger | Ariel Way, London |
| North Greenwich Supercharger | Waterview Drive, London |
| TotalEnergies | Southwood Lawn Road, London |

The script checks the name first, so you can run it as many times as you want and it never creates duplicates (the second run reports `INSERT 0 0`). Reservations are not touched.

If you do not have `psql`, paste [db/seed.sql](backend/db/seed.sql) into the SQL editor of your provider instead.

> Both `db:schema` and `db:seed` read `$DATABASE_URL` from your shell, not from `.env`. Put the URL in single quotes, otherwise the `&` inside it breaks the command:
>
> ```bash
> export DATABASE_URL='postgresql://user:password@host:5432/dbname?sslmode=require&channel_binding=require'
> ```

### 4. Start both apps

```bash
# terminal 1
cd backend
npm run dev        # http://localhost:3001

# terminal 2
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Open <http://localhost:5173>.

The frontend uses `http://localhost:3001` by default. To point it to another backend, create `frontend/.env`:

```env
VITE_API_URL=https://your-backend.example.com
```

---

## Endpoints

Everything lives under `/api`. All times are ISO-8601 in **UTC**.

| Method | Endpoint | What it returns |
| :--- | :--- | :--- |
| `GET` | `/api/health` | `{ "status": "ok" }` |
| `GET` | `/api/energy-mix` | Average fuel shares for three days. |
| `GET` | `/api/best-window?hours=1..6` | The cleanest charging window(s). `400` on a bad `hours`. |
| `GET` | `/api/clean-share?from=...&hours=1..6` | Clean share of one chosen time frame (`clean: null` when there is no forecast yet). |
| `GET` | `/api/chargers` | All chargers. |
| `GET` | `/api/reservations` | All reservations, earliest first. |
| `POST` | `/api/reservations` | Create one. `201` ok, `400` bad input, `404` unknown charger, `409` already booked. |
| `DELETE` | `/api/reservations/:id` | Cancel one. `204` ok, `404` not found. |

Example — `GET /api/energy-mix` (a real answer, one of the three days):

```json
[
  {
    "date": "2026-12-07",
    "intervals": 48,
    "fuels": {
      "biomass": 8.1,
      "coal": 0,
      "imports": 3.4,
      "gas": 53.6,
      "nuclear": 11.5,
      "other": 2.6,
      "hydro": 2.3,
      "solar": 1.1,
      "wind": 17.5
    },
    "clean": 40.5
  }
]
```

Every fuel from the API is returned, so the numbers add up to 100%. `clean` is only the five clean ones (`8.1 + 11.5 + 2.3 + 1.1 + 17.5 = 40.5`).

Example — `GET /api/best-window?hours=2`:

```json
{
  "hours": 2,
  "intervals": 96,
  "from": "2026-12-08 00:00 UTC",
  "to": "2026-12-10 00:00 UTC",
  "missing": 0,
  "windows": [
    {
      "start": "2026-12-09T04:30Z",
      "end": "2026-12-09T06:30Z",
      "startLabel": "2026-12-09 04:30 UTC",
      "endLabel": "2026-12-09 06:30 UTC",
      "clean": 81.7
    }
  ]
}
```

Example — `POST /api/reservations`:

```json
{
  "chargerId": "4231faf3-9cbd-4414-b4f4-5c0f57123e1a",
  "startTime": "2026-12-09T10:00:00.000Z",
  "durationHours": 2
}
```

The client sends a start and a number of hours. The backend calculates the end itself, so the two can never disagree.

---

## How the three tasks work

### 1. Energy mix

The API answers in **half-hour intervals** (48 per day). For every day the backend:

- adds up each fuel's `perc` over all intervals of that day,
- divides by the number of intervals **that day actually got** (so an incomplete day still adds up to 100%),
- rounds to **one decimal place**,
- sums the five clean fuels (`biomass`, `nuclear`, `hydro`, `wind`, `solar`) into `clean`.

The response also says how many intervals each day had, so you can see when the data was incomplete.

### 2. Best charging window

- `hours` must be a whole number from 1 to 6 — anything else is a `400`.
- Only **tomorrow and the day after** are searched, joined into one flat list, so a window may cross midnight.
- Every possible start is tried. A window's score is the **average clean share of its intervals**.
- Comparisons use the rounded value, so `74.68` and `74.72` count as the same (`74.7`).
- On a tie, **all** equally clean windows are returned (`windows` is always an array).
- The API sends the interval that ends exactly at the requested start, and keeps ones that start exactly at the requested end. Both are filtered out, otherwise the average would silently be wrong.

### 3. Charger reservations

- A reservation is a charger + a start time + **1–6 whole hours** (no half hours).
- The start cannot be in the past.
- The user picks any free slot; it does not have to be the cleanest window.
- Reservations are stored in PostgreSQL.
- There are no user accounts, so `GET /api/reservations` returns **all** reservations and anybody can cancel any of them — that is what the task asks for.
- While the form is being filled in, the app shows the clean share of the chosen time frame — that is my own addition, described [below](#my-own-addition--clean-energy--for-a-chosen-slot).
- The booking form uses local browser time (`datetime-local`). It is converted with `toISOString()` before sending, so the backend always gets UTC.

**Overlap rule.** Two reservations of the same charger clash only when they really share time:

```sql
SELECT id FROM reservations
 WHERE charger_id = $1
   AND start_time < $3   -- existing start is before the new end
   AND end_time   > $2;  -- existing end is after the new start
```

Because both comparisons are strict, `10:00–11:00` and `11:00–12:00` do **not** clash — the charger is free again at 11:00. Different chargers may be booked at the same time.

---

## My own addition — clean energy % for a chosen slot

The task says a reservation does **not** have to match the cleanest window. That is fine, but then the user has no idea what they are buying — they only see free/busy. So I added one small thing that the task does not ask for: the booking form tells you **what percentage of the energy in your chosen slot is clean**.

The task had the data and the calculation already, so this is just reusing them for one specific time frame instead of "the best one".

**How you see it.** In the reservation form, every time you change the date or the number of hours, a green box under the button says:

> **60.6% czystej energii** w tym terminie (4 z 4 interwałów półgodzinnych).

It refreshes by itself — there is no "check" button. If the chosen date is too far away it says instead:

> Brak danych o czystej energii dla tego terminu — API podaje prognozę tylko na około 48 godzin do przodu.

**Why it helps.** The user is not forced into the "best" window, but they are no longer choosing blind. If 25% is fine for them (night charging, they just want the car full by morning) they book it; if they want the greenest hour, they can see that this slot is worse and pick another. The decision stays with the user, only now it is an informed one.

**How it works.** `GET /api/clean-share?from=2026-12-09T10:00:00Z&hours=2` (a real answer):

```json
{ "from": "2026-12-09T10:00:00Z", "hours": 2, "intervals": 4, "expected": 4, "clean": 60.6 }
```

- `intervals` is how many half-hour intervals the API actually returned, `expected` is how many the slot needs (`hours × 2`). When they differ, the number is an average of less data — the UI shows `4 z 4`, so nothing is hidden.
- The start is rounded **down** to the nearest half hour, because the API only knows full and half hours.
- `clean` is `null` (not `0`!) when the API has no forecast for that time yet. Zero would look like "dirty energy" and that would be a lie.
- The clean fuels, the averaging and the one-decimal rounding are the **same functions** as in [task 1](#1-energy-mix) and [task 2](#2-best-charging-window), so `60.6%` in the reservation form means exactly the same as `60.6%` anywhere else.

It is also the only place where the app asks the backend a question based on what the user is typing, instead of what the page needs on load. That is why it is tested from both sides (see [Tests](#tests)): the backend for the rounding and the boundaries of the slot (`bestChargingWindow.test.ts`), the frontend for the box itself — `60.6%` shown, "no data" shown, and an error shown (`Reservations.test.tsx`).

---

## Database

Two tables, created by [backend/db/schema.sql](backend/db/schema.sql):

- `chargers` — `id`, `name`, `location`.
- `reservations` — `id`, `charger_id`, `start_time`, `end_time`, plus `CHECK (end_time > start_time)`.

The five sample chargers come from [backend/db/seed.sql](backend/db/seed.sql) (`npm run db:seed`). It inserts only the names that are not there yet, so running it twice is harmless and your own chargers are never removed.

The "no overlap" rule is checked in the backend before the `INSERT`, not by the database. That is simple and enough for this task, but two requests arriving in the same millisecond could still double-book. The production fix is a PostgreSQL exclusion constraint (`EXCLUDE USING gist` with `btree_gist`).

---

## Project structure

```text
.
├── backend/
│   ├── db/
│   │   ├── schema.sql             # the two tables
│   │   └── seed.sql               # sample chargers
│   ├── src/
│   │   ├── index.ts               # Express app, all endpoints
│   │   ├── energyMix.ts           # task 1
│   │   ├── bestChargingWindow.ts  # task 2
│   │   └── chargerReservations.ts # task 3
│   └── tests/                     # all backend tests
├── frontend/
│   ├── src/
│   │   ├── App.tsx                # the three tabs
│   │   ├── api.ts                 # the only file that knows the backend URL
│   │   ├── EnergyMix.tsx
│   │   ├── BestWindow.tsx
│   │   └── Reservations.tsx
│   └── tests/                     # all frontend tests
└── README.md
```

`src/` holds only the code that ships, and every test lives in `tests/`, so the production build never has to filter test files out.

---

## Tests

Both sides use [Vitest](https://vitest.dev). The backend runs in Node, the frontend in `jsdom` with React Testing Library.

```bash
cd backend  && npm test      # 47 tests, 4 files
cd frontend && npm test      # 22 tests, 2 files
```

Nothing touches the real Carbon Intensity API or the real database: `fetch` is replaced by a stub, `pg` by a fake pool, and the frontend `api.ts` by mocks. The whole suite runs in about a second.

### What is tested, and why

The rule I followed: **test what is easy to get subtly wrong and expensive when wrong**, and skip code that only moves data from A to B.

| Test file | What it covers | Why it matters |
| :--- | :--- | :--- |
| `backend/tests/reservationRules.test.ts` | `hours` = 1…6 accepted, `0/7/-1/2.5/NaN` rejected; start exactly "now" allowed, a minute ago not; overlap in both directions, touching slots are **not** an overlap | A wrong comparison blocks a free charger or double-books a busy one — the two things users complain about |
| `backend/tests/chargerReservations.test.ts` | with a mocked `pg`: `400` without touching the DB, `409` when a clash exists (and no `INSERT`), exact SQL parameters, `23503`/`22P02` → `404`, `true`/`false` from `rowCount` | "This slot is already booked" is decided in code, not by the schema, so it needs its own test |
| `backend/tests/bestChargingWindow.test.ts` | the two API boundaries (interval ending at `from`, interval starting at the window end), `hours=6` → 12 intervals, `clean: null` when there is no forecast, ties, window at the end of day two; plus `getCleanShare` — start rounded down to the half hour, the same boundaries, `hours=6` → 12 intervals, `null` for a date the API does not cover, `502` bubbling up | A wrong filter does not throw — it silently shifts the average and recommends the wrong window, and the same happens to the % shown in the booking form |
| `backend/tests/energyMix.test.ts` | dividing by the intervals actually received (47 vs 48), rounding to one decimal, `clean` from only the five clean fuels, days sorted even if the API sends them shuffled | These are silent wrong numbers on a dashboard |
| `frontend/tests/api.test.ts` | URL and query building, `POST` body and headers, `409/400/404` becoming `{ ok: false, status }` | It is the only file that knows the backend contract; a bug here breaks every screen |
| `frontend/tests/Reservations.test.tsx` | clean-share preview (`40.6%` and `clean: null`), list refresh after booking and cancelling, every error message, cancel asks for confirmation and "no" calls nothing | These are the places where a bug changes what the user does |

### What is not tested, on purpose

- **The endpoints in `index.ts`.** Each one reads a query, calls a function and picks a status code — a test would just repeat the code. They were checked by hand with `curl` and in the browser.
- **The real Carbon Intensity API.** A test that depends on somebody else's server fails for reasons unrelated to this code. Fixed fixtures are used instead.
- **Two `POST`s at the same millisecond.** It needs a real PostgreSQL and would only prove the trade-off described above.

Sanity check: I broke the code on purpose (`<` → `<=` in the overlap rule and in the "interval starts at the window end" filter) and exactly three tests failed, then went back to green after reverting.

---

## Commands

| Where | Command | What it does |
| :--- | :--- | :--- |
| `backend/` | `npm run dev` | Server with auto-reload |
| `backend/` | `npm run db:schema` | Creates the tables |
| `backend/` | `npm run db:seed` | Adds the five sample chargers (safe to repeat) |
| `backend/` | `npm test` | Backend tests |
| `backend/` | `npx tsc --noEmit` | Type-check only |
| `frontend/` | `npm run dev` | Dev server |
| `frontend/` | `npm test` | Frontend tests |
| `frontend/` | `npm run build` | Type-check + production build |
| `frontend/` | `npm run lint` | ESLint |

---

## Not done yet

- **Deployment.** The app only runs locally for now; a new Vercel project is the next step.
- **User accounts.** Everybody sees and can cancel everybody's reservations.
- **A database-level overlap constraint**, as explained above.
- **The forecast is short.** The Carbon Intensity API holds roughly the next 48 hours. If the last interval of the third day is missing, windows that would need it are skipped; the response reports the analysed range (`from`, `to`) and `missing`, and the UI shows a note only when `missing > 0`. Missing data is never filled with a made-up value.

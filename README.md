# StockPilot

**AI-assisted sales, stock and inventory management for resilient retail operations.**

StockPilot combines a fast, offline-capable POS with strict role-based access control, PIN-protected owner analytics, exact financial reporting, and a natural-language assistant that answers questions against your live database — without sending business data to an external AI provider.

> Default owner PIN: **5588** — change it in **Settings → Security** before going live.

---

## Table of contents

- [What it does](#what-it-does)
- [Screens](#screens)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [Scripts](#scripts)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Money & data model](#money--data-model)
- [Security model](#security-model)
- [API map](#api-map)
- [Reporting definitions](#reporting-definitions)
- [Offline POS](#offline-pos)
- [AI assistant](#ai-assistant)
- [PostgreSQL deployment (Neon / Supabase)](#postgresql-deployment-neon--supabase)
- [Deploying to Render](#deploying-to-render)
- [Production checklist](#production-checklist)
- [Smoke-testing](#smoke-testing)

---

## What it does

- **POS terminal** with product search by name, SKU or barcode, category filters, cart quantities, discounts, cash/tendered/change, bank transfer and card payments, printable receipts, and offline sale queuing.
- **Inventory management** with cost price, selling price, category, unit, reorder level, live stock status, automatic margins, stock adjustments and a complete movement history.
- **Operating expense log** by category and date, with an impact preview showing how each entry reduces net profit.
- **Owner analytics** for week, month, year or a custom range: revenue, COGS, gross profit, expenses, net profit, stock value, margins, payment mix, expense breakdown, top-5 products, low-stock watchlist and a paginated sales ledger with void + reprint.
- **AI weekly briefing** that highlights revenue drivers, margin movement, expense pressure, slow movers and concrete restock recommendations.
- **Ask-your-data assistant** for plain-English questions about profit, revenue, stock, expenses, best sellers, payment mix and individual products.
- **Team management** with owner, manager and cashier roles, account suspension, password resets and protected owner accounts.
- **Business settings** for name, address, contact details, currency, receipt footer and admin auto-lock window.
- **Backups** as a portable JSON export (owner PIN hash excluded).

### Role matrix

| Capability | Owner | Manager | Cashier |
|---|---|---|---|
| POS sales, receipts, offline queue | ✅ | ✅ | ✅ |
| See cost prices, margins, stock value | ✅ after PIN | ✅ after PIN | ❌ never returned by the API |
| Inventory & stock adjustments | ✅ after PIN | ✅ after PIN | ❌ |
| Expenses | ✅ after PIN | ✅ after PIN | ❌ |
| Analytics, sales ledger, AI assistant | ✅ after PIN | ✅ after PIN | ❌ |
| Void a completed sale | ✅ after PIN | ❌ | ❌ |
| Business settings, PIN, team, backup | ✅ after PIN | ❌ | ❌ |

---

## Screens

| Route | Purpose |
|---|---|
| `/login` | Split-screen sign-in with one-click demo accounts |
| `/pos` | Catalogue, search, cart, payment, receipts, offline queue |
| `/inventory` | Product table, stock badges, margins, adjustments, history |
| `/expenses` | Monthly expense log, category breakdown, CSV export |
| `/analytics` | KPIs, revenue/profit chart, payment mix, top products, briefing, ledger |
| `/assistant` | Chat-style natural-language analysis over live data |
| `/settings` | Business profile, security, team and data export (owner only) |

Admin areas are wrapped in a PIN gate. The owner view auto-locks after 15 minutes of inactivity (configurable 5–60 minutes).

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS 3, Recharts, Lucide icons |
| Backend | Node.js, Express 4, `node:sqlite` (built-in SQLite driver), JWT, scrypt |
| Database | SQLite in WAL mode (local) · PostgreSQL (Neon/Supabase) schema included |
| Auth | 12-hour employee session JWT + short-lived PIN-verified admin JWT |
| Offline | IndexedDB queue with localStorage fallback and client UUID idempotency |
| AI | Deterministic SQL-backed intent engine, no external API keys |

---

## Quick start

### Prerequisites

- **Node.js 22.5+** (required for the built-in `node:sqlite` module; Node 24 recommended)
- npm 10+

### Development

```bash
cd stockpilot
npm install
npm run dev
```

- Web app: `http://localhost:5173`
- API: `http://localhost:4000`
- Vite proxies `/api` to the API.

The database and deterministic demo data are created automatically on first boot: 26 products and roughly 4,600 sales across the previous 365 days, plus 12 months of expenses.

### Production build

```bash
npm run build
$env:NODE_ENV="production"      # PowerShell
$env:JWT_SECRET="<at least 32 random characters>"
npm start
```

The API serves the compiled SPA from `dist/` on a single origin. Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Environment

Copy `.env.example` to `.env`:

| Variable | Purpose |
|---|---|
| `PORT` | API port (default `4000`) |
| `JWT_SECRET` | **Required in production**, 32+ random characters |
| `DATABASE_URL` | Neon/Supabase/Postgres connection string; empty = local SQLite |
| `DATABASE_SSL` | Set `disable` only for plain-text local Postgres (default: SSL on) |
| `DATABASE_POOL_MAX` | API connection pool size (default `5`) |
| `DATABASE_CONNECT_TIMEOUT_MS` | First-connection timeout; Neon cold starts take 15–45s (default `60000`) |
| `DATABASE_DRIVER` | Force `sqlite` or `postgres` regardless of `DATABASE_URL` |
| `DATABASE_PATH` | Optional SQLite file path |
| `SEED_ON_BOOT` | Seed demo data when the database is empty (default `true`) |
| `ADMIN_SESSION_MINUTES` | Default owner auto-lock window |
| `CLIENT_ORIGIN` | Comma-separated allowed CORS origins in production |
| `VITE_API_URL` | Optional API base URL for a separately hosted client |

### Deploying to Render

The repository includes a [`render.yaml`](render.yaml) blueprint:

1. Push this repo to GitHub, then in Render choose **New → Blueprint** and select it (or **New → Web Service** and point it at the repo).
2. Render builds with `npm ci && npm run build` and starts with `npm start`; `/api/health` is the health check.
3. After the first deploy, open **Environment** and set **`DATABASE_URL`** to your Neon (or Supabase) connection string (`sync: false` in the blueprint, so it is never committed). `JWT_SECRET` is generated automatically.
4. Set **`CLIENT_ORIGIN`** to your `*.onrender.com` URL if you ever host the SPA separately — same-origin serving needs no CORS entry.
5. Redeploy. On first boot against an empty database the API creates the schema and seeds demo data in the background (the app is reachable immediately; wait a few seconds for the 4,600 seeded sales to appear).

Render's free tier has an ephemeral disk, which is why the database lives in hosted Postgres (Neon) rather than `data/stockpilot.db`.

---

## Demo accounts

| Role | Email | Password | Access |
|---|---|---|---|
| Owner | `owner@stockpilot.app` | `owner1234` | Everything |
| Manager | `manager@stockpilot.app` | `manager123` | Operations + analytics, no settings/staff |
| Cashier | `cashier@stockpilot.app` | `cashier123` | POS only; API strips cost fields |

Owner PIN: **5588**

Changing the PIN in Settings invalidates every existing owner admin token and immediately re-locks admin screens.

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | API + Vite dev server concurrently |
| `npm run dev:api` | API only, with file watching |
| `npm run dev:web` | Vite only |
| `npm run build` | Type-check (`tsc --noEmit`) then production build |
| `npm start` | Serve API + built SPA |
| `npm run seed` | **Destructive reset** with fresh deterministic demo data |
| `npm run test` | Vitest suite |

---

## Architecture

```text
┌──────────────────────────── Browser ────────────────────────────┐
│  React 18 + Tailwind + Recharts                                 │
│  ├── AuthContext: session restore, PIN unlock, idle auto-lock    │
│  ├── api.ts: session/admin token injection, expiry events        │
│  └── offline.ts: IndexedDB sale queue + catalog cache            │
└───────────────────────────────┬──────────────────────────────────┘
                                │ /api (JSON, Bearer JWT)
┌───────────────────────────────▼──────────────────────────────────┐
│  Express API                                                     │
│  ├── auth middleware: session scope / admin scope + PIN version   │
│  ├── routes: auth, products, sales, expenses, analytics, ai,      │
│  │           settings, staff, backup                              │
│  ├── services: analytics SQL, assistant intent engine            │
│  └── SQLite (WAL): users, products, sales, sale_items, expenses,  │
│      stock_movements, settings, audit_logs                       │
└─────────────────────────────────────────────────────────────────┘
```

### Two-token authentication

1. **Session token** — 12-hour JWT issued by `/api/auth/login`. Carries the employee identity and role. Cashiers only ever use this token.
2. **Admin token** — short-lived JWT issued only after `POST /api/auth/admin/unlock` verifies the 4-digit PIN. It carries `scope: "admin"` and the current `admin_pin_version`.

Admin routes (`/api/analytics`, `/api/sales` ledger, `/api/expenses`, staff/settings, backups) require the admin token. Product serialization also checks the scope: cost, margin and stock-value fields are **omitted entirely** for session-token requests. The admin token is refreshed on activity and auto-locks after the configured idle window.

---

## Project structure

```text
stockpilot/
├── server/
│   ├── config.js                 # env, paths, JWT secret handling
│   ├── index.js                  # Express app, security headers, SPA serving
│   ├── db/
│   │   ├── index.js              # node:sqlite helpers + transactions
│   │   ├── schema.sql            # SQLite schema
│   │   └── seed.js               # deterministic demo data
│   ├── lib/
│   │   ├── dates.js              # timezone-aware ranges
│   │   ├── http.js               # ApiError + async handler
│   │   ├── jwt.js                # session/admin signing + verification
│   │   ├── money.js              # minor-unit helpers
│   │   ├── password.js           # scrypt hashing + timing-safe verify
│   │   ├── rate-limit.js         # in-memory fixed-window limiter
│   │   └── validate.js           # input validation primitives
│   ├── middleware/auth.js        # requireEmployee / requireAdmin / requireOwner
│   ├── routes/                   # auth, products, sales, expenses, analytics,
│   │                             # assistant, settings
│   └── services/
│       ├── analytics.js          # dashboards, series, top products, ledger
│       └── assistant.js          # intent parser + weekly briefing
├── src/
│   ├── components/
│   │   ├── analytics/            # WeeklyBriefingCard, SalesLedger
│   │   ├── charts/               # RevenueProfitChart, TopProductsPie
│   │   ├── expenses/             # ExpenseFormModal
│   │   ├── inventory/            # product/stock modals
│   │   ├── layout/               # shell, sidebar, topbar, AdminGate
│   │   ├── pos/                  # cart, payment, receipt
│   │   └── ui/                   # buttons, fields, cards, badges, modals…
│   ├── context/                  # AuthContext, ToastContext
│   ├── hooks/                    # useMoney, usePendingSales
│   ├── lib/                      # api, money, dates, CSV, IndexedDB, offline
│   ├── pages/                    # Login, POS, Inventory, Expenses, Analytics,
│   │                             # Assistant, Settings
│   ├── App.tsx                   # routes
│   ├── main.tsx
│   └── types.ts                  # shared API types
├── supabase/
│   └── schema.sql                # PostgreSQL tables, RLS, RPCs, admin views
├── data/                         # SQLite database + local JWT secret (git-ignored)
├── dist/                         # production build
└── .env.example
```

---

## Money & data model

**All money is stored and transported as integer minor units** (kobo, cents). There are no floating-point calculations on stored values:

- `priceCents`, `costCents`, `totalCents`, `discountCents`, `cogsCents`, `profitCents`, `amountCents`, `stockValueCents`.
- Formatting happens only at the edge (`Intl.NumberFormat`, always two decimals).
- Parsing user input rounds half-up to the nearest minor unit (`parseAmountToMinor`).
- A discount cannot exceed the subtotal; stock cannot go negative.

### Core tables

| Table | Purpose |
|---|---|
| `users` | Name, email, scrypt password hash, role, staff code, active flag |
| `settings` | Business profile, currency, receipt footer, admin PIN hash/version |
| `products` | Identity, category, cost/price, quantity, reorder level, unit |
| `sales` | Receipt, staff snapshot, payment method, totals, COGS, profit, status |
| `sale_items` | Immutable line snapshots (name, SKU, price, cost at sale time) |
| `expenses` | Category, description, amount, date, creator |
| `stock_movements` | Signed stock delta with balance-after and reference |
| `audit_logs` | Login, unlock, settings, staff, sale and stock audit trail |

Sales store **price and cost snapshots** in `sale_items`, so later product price changes never rewrite history. Voiding a sale returns stock, writes `void` movements, marks the receipt `voided` and excludes it from revenue — it does not delete history.

---

## Security model

- Passwords and PINs are hashed with **scrypt** and verified in constant time.
- Session and admin tokens are signed HS256 JWTs. The admin token embeds `pv` (PIN version); changing the PIN immediately invalidates old admin tokens.
- The client stores the session in `localStorage` and the admin token in `sessionStorage`. Closing the tab clears owner access.
- Idle auto-lock runs in the browser and is backed by token expiry server-side. Admin tokens are refreshed at most every two minutes while the owner is active.
- Login and PIN unlock endpoints are rate-limited (production limits: 12 logins / 15 min, 8 PIN attempts / 10 min).
- The API sets `X-Content-Type-Options`, `X-Frame-Options: DENY`, a strict referrer policy, a restrictive permissions policy and HSTS in production.
- Cost and margin fields are removed at the serializer boundary for cashier-scoped requests — not merely hidden in the UI.
- CORS is closed by default in production unless `CLIENT_ORIGIN` is set.
- Sensitive actions (login, PIN changes, staff changes, voided sales, settings updates) are written to the audit log.
- Backups exclude the owner PIN hash.

> The PIN is an **owner-view gate**, not a replacement for the account password. Use a strong password for the owner account as well.

---

## API map

All routes are prefixed with `/api`. `Session` = any signed-in employee; `Admin` = valid PIN-unlocked admin token (owner/manager); `Owner` = owner role + PIN.

### Auth

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/auth/login` | public | Sign in, returns session token + user + settings |
| GET | `/auth/me` | Session | Restore account and settings |
| POST | `/auth/admin/unlock` | Session (owner/manager) | Verify 4-digit PIN, issue admin token |
| POST | `/auth/admin/refresh` | Admin | Slide the admin session |
| POST | `/auth/admin/lock` | Admin | Audit and end the admin session |
| POST | `/auth/admin/change-pin` | Owner | Change PIN, revoke all admin tokens |

### Products & stock

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/products` | Session | Search/filter catalogue; costs only for admin scope |
| GET | `/products/categories` | Session | Category list with counts |
| GET | `/products/:id/movements` | Admin | Stock movement history |
| POST | `/products` | Admin | Create product |
| PATCH | `/products/:id` | Admin | Edit product |
| DELETE | `/products/:id` | Admin | Deactivate product |
| POST | `/products/:id/stock` | Admin | Restock / adjustment with audit movement |

### Sales

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/sales` | Session | Create sale (idempotent via `clientUuid`) |
| GET | `/sales/recent` | Session | Recent receipts for POS reprint |
| GET | `/sales` | Admin | Paginated ledger with search/payment/status filters |
| GET | `/sales/:id` | Session | Receipt; costs only for admin scope |
| POST | `/sales/:id/void` | Owner | Void sale, restore stock, write movements |

### Expenses

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/expenses` | Admin | List by date range |
| GET | `/expenses/categories` | Admin | Categories with totals |
| POST | `/expenses` | Admin | Create expense |
| PATCH | `/expenses/:id` | Admin | Update expense |
| DELETE | `/expenses/:id` | Admin | Delete expense |

### Analytics & AI

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/analytics/dashboard` | Admin | KPIs, deltas, series, top products, payment mix, expenses, low stock |
| POST | `/ai/query` | Admin | Natural-language question → answer/table/follow-ups |
| GET | `/ai/briefing` | Admin | Automated last-7-days briefing |

Dashboard query parameters: `period=week|month|year|custom`, `from`, `to`, `tz` (minutes east of UTC).

### Settings, staff & data

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/settings` | Session | Business profile + default-PIN warning for owner |
| PATCH | `/settings` | Owner | Update profile, currency, receipt footer, auto-lock |
| GET | `/staff` | Owner | Team list |
| POST | `/staff` | Owner | Create cashier/manager |
| PATCH | `/staff/:id` | Owner | Edit, reset password, suspend/restore |
| GET | `/admin/backup` | Owner | Download JSON backup |

---

## Reporting definitions

For the selected period:

```text
Gross revenue   = Σ completed sale totals
COGS            = Σ cost snapshot × quantity sold
Gross profit    = revenue − COGS
Expenses        = Σ operating expense entries in the date range
Net profit      = revenue − COGS − expenses
Gross margin    = gross profit ÷ revenue
Net margin      = net profit ÷ revenue
Expense ratio   = expenses ÷ revenue
```

- Voided sales are excluded from revenue, COGS and count.
- Deltas use a like-for-like previous window: month-to-date vs. the same number of days in the previous month, year-to-date vs. the same number of days last year. If the prior window has no activity, the delta is shown as unavailable rather than a misleading 100%.
- Stock value is a **current snapshot**, independent of the selected reporting period.
- Chart granularity adapts: daily for weeks and months, monthly for years. Future buckets (for example, the rest of the current month) are trimmed from the series.

---

## Offline POS

1. On load, the catalogue is cached in IndexedDB (with a localStorage fallback).
2. If a sale cannot reach the API, it is queued locally with a **client UUID** and unguessable receipt preview.
3. The UI clearly marks offline receipts and shows the pending count in the top bar and POS.
4. When connectivity returns, queued sales sync automatically/manual. The server uses the UUID for idempotency, so retries never create duplicates.
5. Rejected sales (for example, insufficient stock) remain in the queue with a **failed** status and an actionable error; they can be reviewed or removed.
6. Stock levels are revalidated server-side at sync time — offline trading cannot silently oversell.

Online/offline detection uses browser events plus request failures; a failed network request never discards the cart.

---

## AI assistant

The assistant is deliberately deterministic:

- A rule-based intent parser resolves the time period (today, yesterday, this/last week, this/last month, this year, custom ranges) and the intent (profit, margin, revenue, expenses, top products, stock value, low stock, payments, product lookup, weekly summary).
- Every answer is computed from the same SQL-backed analytics service used by the dashboards, so numbers match exactly.
- Responses include a short explanation, bullet highlights, an optional table, the reporting period, suggested follow-up questions and a confidence score.
- The weekly briefing runs the same metrics for the trailing seven days and adds restock and margin recommendations.
- **No prompts or business data leave your infrastructure.** No API keys are required.

Example questions:

- “What was our net profit last month?”
- “Which items are low on stock?”
- “Show me this week’s expenses.”
- “What are my top 5 products this year?”
- “How did customers pay this month?”
- “Do we have Coca-Cola and how much is it?”
- “Give me the weekly business summary.”

---

## PostgreSQL deployment (Neon / Supabase)

StockPilot ships **two interchangeable database drivers** behind one data-access layer:

| Driver | Selected when | Use case |
|---|---|---|
| SQLite (`server/db/sqlite.js`) | `DATABASE_URL` is empty and `DATABASE_DRIVER` is unset | Zero-config local development |
| PostgreSQL (`server/db/postgres.js`) | `DATABASE_URL` is set | Neon / Supabase / Render production |

`DATABASE_DRIVER=sqlite|postgres` forces either engine regardless of `DATABASE_URL`, which is handy for running locally against `./data/stockpilot.db` while `.env` still targets production.

The server exposes the same async API (`all`, `get`, `run`, `transaction`) from both, so routes and services never branch on the engine. On Postgres the adapter:

- rewrites `:name` placeholders to `$n` (repeating a name reuses one parameter),
- converts SQLite-isms used by the query layer: `strftime(…, 'now')` → `now()`, `date(datetime(col, :shift))` → the `app_date()` helper, `COLLATE NOCASE` → `lower(...)`, `LIKE` → `ILIKE`,
- **quotes camelCase output aliases** (`AS revenueCents` → `AS "revenueCents"`), because PostgreSQL folds unquoted identifiers to lowercase and would otherwise return `revenuecents`; alias references in `ORDER BY`/`GROUP BY` are quoted to match,
- appends `RETURNING id` to inserts so `lastInsertRowid` keeps working,
- retries dropped connections (`ECONNRESET`, DNS blips, cold-start timeouts) with backoff outside transactions,
- normalises `int8`/`numeric` to JS numbers and timestamps to ISO-8601 strings so responses are byte-identical on both engines,
- runs the schema in [`server/db/postgres-schema.sql`](server/db/postgres-schema.sql) automatically at boot (idempotent `create table if not exists`).

### Steps (Neon — recommended)

1. Create a free Neon project; copy the **direct** connection string from **Connect → Drivers** (not the `-pooler` endpoint — the API holds a long-lived pool).
2. Append `?sslmode=require&channel_binding=require` if it is not already there, then set it as `DATABASE_URL`.
3. Deploy (see [Deploying to Render](#deploying-to-render)). The API creates its own tables on first boot; an empty database seeds demo data in the background (`SEED_ON_BOOT=false` to skip).
4. Neon scales to zero after ~5 minutes idle, so the **first** request after a quiet period wakes it (the driver retries for up to 60s via `DATABASE_CONNECT_TIMEOUT_MS`). Free tier has no automated backups — schedule the Settings → **Backup** JSON export monthly.

### Steps (Supabase)

1. Create a Supabase project.
2. In **Project Settings → Database**, copy the **URI** connection string. Prefer the **Transaction Pooler** (`port 6543`, `?sslmode=require`) for a hosted Node service; the Session Pooler (`port 5432`) also works.
3. Set it as `DATABASE_URL` (see [Environment](#environment)). The API creates its own tables on first boot — no manual migration is needed.
4. Deploy (see [Deploying to Render](#deploying-to-render)); the first boot seeds demo data in the background when the database is empty (`SEED_ON_BOOT=false` to skip).

> Use a **server-side** connection string (the `postgres` user password or service-role key), never the anon key. The API owns authentication (password hashes + JWTs) and enforces RBAC itself, so RLS is intentionally not enabled on these tables.

### Optional: native Supabase Auth path

[`supabase/schema.sql`](supabase/schema.sql) is a separate, optional architecture where **Supabase Auth** owns credentials and RLS/RPCs (`create_sale`, `void_sale`, `adjust_stock`, `dashboard_summary`) enforce access from the browser. It maps `auth.users` → `public.profiles` and adds column-level grants so cashiers cannot read cost columns.

**Do not apply it to the same project** as the Node API schema above — both create `public.products`, `public.sales`, etc. with different shapes. Use one path or the other:

- **Node API + Postgres** (default, what `render.yaml` deploys): run nothing manually.
- **Browser → Supabase directly**: run `supabase/schema.sql`, create users in **Authentication → Users** with `app_metadata.role`, store the PIN hash in `business_settings`, and set the `admin_unlocked` claim from an Edge Function after PIN verification.

---

## Production checklist

- [ ] Set `NODE_ENV=production` and a strong `JWT_SECRET` (32+ characters).
- [ ] Point `DATABASE_URL` at Neon or Supabase and confirm `/api/health` reports `database: "postgres"`.
- [ ] Change the owner PIN from `5588`.
- [ ] Change all demo passwords or delete demo accounts.
- [ ] Set `CLIENT_ORIGIN` if the SPA is hosted separately.
- [ ] Put the API behind HTTPS (reverse proxy or platform TLS).
- [ ] Back up the database: Neon/Supabase backups (or the Settings → **Backup** JSON export on Neon's free tier), or `data/stockpilot.db` for SQLite.
- [ ] Verify currency, receipt footer and business address in Settings.
- [ ] Review reorder levels and run a stocktake before trading.
- [ ] Restrict database file permissions to the service account (SQLite only).
- [ ] Monitor the audit log and failed login/PIN rate limits.

---

## Smoke-testing

```bash
# health
curl http://localhost:4000/api/health

# owner login
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@stockpilot.app","password":"owner1234"}'

# unlock owner view (use the session token from above)
curl -X POST http://localhost:4000/api/auth/admin/unlock \
  -H "Authorization: Bearer <session-token>" \
  -H "Content-Type: application/json" \
  -d '{"pin":"5588"}'

# dashboard (use the admin token)
curl "http://localhost:4000/api/analytics/dashboard?period=month&tz=-300" \
  -H "Authorization: Bearer <admin-token>"
```

Expected security checks:

- Cashier product responses contain no `costCents`, `marginCents` or `marginPct`.
- Cashier analytics requests return `401` with `code: "ADMIN_LOCKED"`.
- Replaying the same sale `clientUuid` returns `duplicate: true` instead of creating a second sale.
- A void restores stock and excludes the receipt from analytics.

---

## License

Private project scaffold. Add your preferred license before distribution.

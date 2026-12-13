# MarketHub

Amazon-inspired marketplace built as an internship exercise. Bun 1.4.3 monorepo.

| Layer | Tech |
|---|---|
| Runtime / package manager | Bun 1.4.3 (workspaces) |
| Frontend `apps/web` | Next.js 16.3, React 19, Tailwind CSS v4, shadcn/ui, next-intl (th default, en) |
| API `apps/api` | Elysia 1.4.30, Better Auth |
| Worker `apps/worker` | BullMQ on Redis 8, outbox dispatcher, email over SMTP |
| Database `packages/db` | Drizzle ORM + PostgreSQL 18 |
| Object storage | S3 API: RustFS in development, Cloudflare R2 in production |
| Tests | `bun test` (unit), Playwright (E2E) |
| Deploy | Docker, GitHub Actions, Coolify |

```
apps/
  web/        Next.js UI                         → http://localhost:3000
  api/        Elysia API, every route under /api → http://localhost:4000
  worker/     BullMQ workers + outbox dispatcher → health http://localhost:4001/health
packages/
  auth/       Better Auth setup + role helpers
  config/     env validation (TypeBox)
  contracts/  request/response schemas, money helpers (shared by api and web)
  db/         Drizzle schema, migrations, client
  queue/      queue names, job payload schemas, outbox routing
  storage/    S3 client (R2/RustFS), presigned URLs
  ui/         shared UI utilities
```

The browser only talks to `http://localhost:3000`: Next rewrites `/api/*` to Elysia, so auth cookies stay on one origin.

## Project docs

- `docs/master-prompt.md`: requirements (source of truth)
- `docs/roadmap.md`: approved phase plan and status
- `docs/memory-bank/`: handoff memory for AI agents and reviewers (start with `activeContext.md`)
- `AGENTS.md` / `CLAUDE.md`: rules every AI agent follows in this repo

## Getting started

```bash
bun install
cp .env.example .env     # then set BETTER_AUTH_SECRET, MOCK_PAYMENT_SECRET and INTERNAL_JOB_SECRET (openssl rand -base64 32)
bun run infra:up         # Postgres 18, Redis 8, RustFS, Mailpit + creates the bucket
bun run db:migrate
bun run db:seed          # sample catalog (63 products, generated SVG images), store coupons + Thai address areas; safe to re-run
bun run dev              # web + api + worker
```

Or one at a time: `bun run dev:web`, `bun run dev:api`, `bun run dev:worker`.

| Dev service | URL |
|---|---|
| Site | http://localhost:3000 (Thai) · http://localhost:3000/en |
| API health | http://localhost:3000/api/health |
| Mailpit (caught emails) | http://localhost:8025 |
| RustFS console (files) | http://localhost:9001 (keys from `.env`) |
| Postgres | `localhost:15432` |

> Postgres uses host port **15432** because Windows/Hyper-V often reserves 5432.
> Check with `netsh interface ipv4 show excludedportrange protocol=tcp`.

**Accounts:** sign-up sends a verification email (open it in Mailpit); sign-in is blocked until the link is clicked. Auth endpoints are rate limited per client IP, read from `x-forwarded-for` behind the proxies listed in `AUTH_TRUSTED_PROXIES` (CIDRs). In production set it to your reverse proxy's addresses, or every visitor shares one limit.

**Cart:** guests get an httpOnly `mh.cart` cookie (30 days); signing in merges that cart into the member's cart. The worker's `maintenance` queue deletes expired guest carts daily at 03:00 UTC.

**Checkout and mock payment:** checkout needs a signed-in user with a saved address. "Place order" reserves stock for 15 minutes and opens the simulated payment page (`/pay/mock/…`, marked as simulated; no money moves). Choosing "succeeded" or "failed" goes API → outbox → worker (`payments` queue), which posts a webhook signed with `MOCK_PAYMENT_SECRET` back to `/api/payments/webhook/mock`, so the worker must be running. The `maintenance` queue releases expired reservations every minute and cancels orders left unpaid for an hour past their deadline. Env: `PAYMENT_PROVIDER=mock` (the only provider so far) and `MOCK_PAYMENT_SECRET` (at least 32 characters); in Docker the worker reaches the API through `API_INTERNAL_URL`.

**Selling (Seller Center):** a verified user applies at `/sell`; an admin approves at `/admin/seller-applications`, which creates the store and makes the user a `seller`. Make the first admin with:

```bash
bun run user:role you@example.com admin   # customer | seller | admin, written to audit_logs
```

For a demo (dev only), `bun run demo:accounts` makes verified `demo-customer`, `demo-seller` (owner of the seeded store Siam Style) and `demo-admin` @markethub.test accounts with the password in `DEMO_PASSWORD`; the walkthrough is `docs/demo-script.md`.

Sellers manage their store, products, variants, prices and stock at `/seller`. Products start as drafts; the seller submits one for review (needs a variant on sale and a picture) and it goes on sale once an admin approves it at `/admin/products`. Pictures upload straight to storage with a presigned PUT; the worker's `media` queue (sharp) writes a 400px WebP thumbnail, so run the worker.

**CSV import** (`/seller/imports`, template download on the page): UTF-8, one row per variant, at most 1,000 rows, columns `handle,title,category,brand,description,sku,color,size,price,compare_at,stock`. Rows with the same `handle` form one product (an existing handle of yours updates it); `category` is a sub-category slug such as `men-clothing`; prices are in baht (`199.50`); `stock` sets the stock count. Bad cells are reported per row with an `errors.csv` download; good rows are still saved, new products as drafts. The worker's `imports` queue asks the API to run the import through `/api/internal/jobs/catalog-import`, signed with `INTERNAL_JOB_SECRET` (at least 32 characters, same value for api and worker).

**After-sales and store money:** a buyer can cancel one store's items before the store packs them (refunded at once), the store can cancel until it ships, and a buyer can ask to return items within 7 days of delivery (store approves → buyer ships back with a tracking number → store confirms → refund). Buyers review items they received; the store replies once. Every paid store order books its sale and the platform fee (`COMMISSION_RATE_BPS`, default `500` = 5% of items after discounts) into a "pending" balance; the `maintenance` queue's hourly `ledger.release` job moves it to "available" once the return window has passed (`/api/internal/jobs/ledger-release`, signed with `INTERNAL_JOB_SECRET`). `/seller/finance` shows both balances and a CSV report; no money is transferred by the system.

**Admin** (`/admin`, role `admin`): a dashboard (net sales, paid orders, new customers, platform fees, a daily chart and a to-do list), product review, stores (suspend/reinstate; a suspended store's products leave the store front but its paid orders must still ship), users (change role, ban, which signs them out everywhere), read-only orders, payments, refunds and stock, returns a store left waiting (an admin may act after 3 days without an answer, or 7 days after the parcel was sent back), reviews (hide/show), the audit log, and job queues (counts, schedules, failed jobs with retry). **Payouts** are recorded, not sent: after paying a store outside the system, the admin records the amount and the transfer reference on the store's page (at most its available balance).

**Store settings (admin):** categories (two levels, popular ones for the home page), brands and attributes (delete only while unused) · the home page (switch sections on/off and reorder them, banners with an uploaded picture and a time window, featured products; shoppers see changes within a minute) · flash deals (a lower price for one SKU over a time window of up to 31 days, never overlapping) · store coupons (disable one with a reason; the store sees it and can't turn it back on) · the platform fee (new orders only) and the default shipping methods; VAT 7% is shown, not edited · CSV reports (orders, payments, refunds, store balances, stock movements, audit log) for up to 366 days.

Send a test email through the whole chain (API → outbox → BullMQ → worker → Mailpit):

```bash
curl -X POST localhost:3000/api/dev/test-email -H "Content-Type: application/json" -d '{"to":"me@example.test"}'
```

## Database

Schemas live in `packages/db/src/schema/`. After changing one:

```bash
bun run db:generate   # create SQL migration
bun run db:migrate    # apply it
bun run db:studio     # browse data
```

`auth.ts` is generated by the Better Auth CLI (npm package `auth`; the old `@better-auth/cli` no longer installs). Regenerate it when changing Better Auth plugins or fields, then run `bun run db:generate`:

```bash
# once, outside the repo: bun add auth@1.7.30 --ignore-scripts
cd apps/api && bun --bun --env-file=../../.env <path>/node_modules/auth/dist/index.mjs generate \
  --config src/lib/auth.ts --output ../../packages/db/src/schema/auth.ts --yes
```

Sample store coupons from the seed (valid for a year from seeding): `SIAM10` (Siam Style, 10% up to ฿200, min ฿500), `GADGET100` (Gadget Hub, ฿100 off, min ฿1,000, once per buyer), `BAANSUK50` (Baan Suk, ฿50 off, min ฿300, 3 per buyer).

Thai administrative areas (provinces/districts/subdistricts + postal codes) are imported by `bun run db:seed`, or alone with `bun run db:seed:geo` (idempotent). Source and licence: `packages/db/src/geo/README.md`. ER diagram: `docs/er-diagram.md`.

## Checks

```bash
bun run typecheck
bun run --filter web lint
bun run test          # unit tests
bun run test:integration  # API tests on a fresh <db>_test database (migrated + seeded)
bun run e2e           # Playwright; needs `bun run infra:up` + `bun run db:seed`, starts dev servers if they are not running
                      # E2E_BASE_URL=http://localhost:3000 runs against an already running build (e.g. Docker) instead
bun run build
```

First Playwright run on a machine: `cd apps/web && node node_modules/@playwright/test/cli.js install chromium`

## UI components

```bash
cd apps/web && bunx --bun shadcn@latest add card input dialog
```

Brand name, logo text and company details: `apps/web/src/config/brand.ts`. Colours and shadows: tokens at the top of `apps/web/src/app/globals.css`.

## Docker & deploy

```bash
docker compose --profile app up --build   # full stack: web, api, worker + infra
```

CI (`.github/workflows/ci.yml`): checks + unit tests, integration tests and the Playwright suite run in parallel; on `main` only when all pass, the api/worker/web images go to GHCR and Coolify is triggered.

Production: `docker-compose.prod.yml` (migrate one-shot → api, worker, web) on Coolify with Cloudflare R2. Step by step, including R2, GitHub variables/secrets, first admin, backups and rollback: [docs/deploy.md](docs/deploy.md).

```bash
bun run storage:check   # proves the bucket works as the site uses it (CORS, presigned upload, public URL)
```

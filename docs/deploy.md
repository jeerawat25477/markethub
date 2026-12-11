# Deploy: GitHub → GHCR → Coolify, with Cloudflare R2

How MarketHub goes to production (ADR-007, ADR-058, ADR-059). Three images built by CI (`api`, `worker`, `web`), run by Coolify from `docker-compose.prod.yml`. The site and the API share one origin: only `web` is public and it proxies `/api/*` to Elysia.

```
browser ── https ──► Traefik (Coolify) ──► web :3000 ──/api/*──► api :4000 ──► postgres, redis
                                                                worker ──────► postgres, redis, SMTP
browser ── presigned PUT / GET public/* ──► Cloudflare R2
```

## 1. Cloudflare R2
1. R2 → **Create bucket** (e.g. `markethub`), location automatic.
2. Bucket → Settings → **Public access**: connect a custom domain (e.g. `img.example.com`), or allow the `r2.dev` URL for testing. This address is `STORAGE_PUBLIC_URL`. Only keys under `public/` are linked from the site; everything else is reached with signed URLs only.
3. R2 → **Manage API tokens** → create a token with *Object Read & Write* on this bucket. Its access key and secret are `STORAGE_ACCESS_KEY_ID` / `STORAGE_SECRET_ACCESS_KEY`; the S3 endpoint `https://<account-id>.r2.cloudflarestorage.com` is `STORAGE_ENDPOINT`. Leave `STORAGE_PUBLIC_ENDPOINT` empty (browsers upload straight to the R2 endpoint).
4. Bucket → Settings → **CORS policy** (or run `bun run storage:init` with the production env, which sets the same rule):
   ```json
   [{ "AllowedOrigins": ["https://shop.example.com"], "AllowedMethods": ["GET", "PUT", "HEAD"], "AllowedHeaders": ["*"], "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
   ```
5. Check it from your machine with the production storage values in a local env file (never commit it):
   ```
   bun --env-file=.env.r2 scripts/check-storage.ts
   ```
   It writes, reads and deletes an object, runs the browser's CORS preflight from `APP_URL`, uploads through a presigned URL, reads it back from `STORAGE_PUBLIC_URL`, and confirms that keys outside `public/` are not public.

## 2. GitHub
- Push the repo; CI (`.github/workflows/ci.yml`) runs typecheck → lint → unit → build, integration tests (Postgres + Redis services) and the Playwright suite against the Docker stack. On `main` it then pushes `ghcr.io/<owner>/<repo>-{api,worker,web}` tagged `latest` and `sha-<short>`.
- The web image fixes some values at build time (rewrites, CSP origins, HSTS). Set them as **repository variables** (Settings → Secrets and variables → Actions → Variables): `APP_URL`, `STORAGE_PUBLIC_URL`, `STORAGE_ENDPOINT` (and `STORAGE_PUBLIC_ENDPOINT` if you use one). They are public values, not secrets.
- To deploy automatically, add the **secrets** `COOLIFY_WEBHOOK` (Coolify → resource → Webhooks → Deploy webhook) and `COOLIFY_TOKEN` (Coolify → Keys & Tokens → API token). Without them the deploy job is skipped.
- GHCR packages are private by default: either make them public, or give Coolify a registry login (GitHub token with `read:packages`).

## 3. Coolify
1. New resource → **Docker Compose** → this repository, compose file `docker-compose.prod.yml`.
2. Environment variables (all listed in `.env.example`; the compose file refuses to start without the required ones):
   - `IMAGE_PREFIX=ghcr.io/<owner>/<repo>` (lowercase), `IMAGE_TAG=latest` (or a `sha-…` tag to pin/roll back)
   - `APP_URL=https://shop.example.com`
   - `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `MOCK_PAYMENT_SECRET`, `INTERNAL_JOB_SECRET`: long random values (`openssl rand -base64 48`)
   - R2: `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_URL`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`
   - Mail: `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` (a real SMTP provider; there is no Mailpit in production)
   - `AUTH_TRUSTED_PROXIES`: the default trusts the private ranges where Traefik and the web container live. Narrow it to Coolify's network (e.g. `10.0.1.0/24,172.16.0.0/12`) if you know it. If it is wrong, every visitor shares one rate-limit bucket (ADR-021, ADR-055).
3. Domain: set it on the **web** service only (port 3000); Coolify issues the HTTPS certificate. Leave api, worker, postgres and redis without domains.
4. Deploy. Order on every deploy: postgres/redis healthy → `migrate` applies new migrations and exits → api → worker and web. A failed migration stops the deploy before the new API starts.

## 4. First start
Run these once in the Coolify terminal of the **api** container:
```
bun dist/ops/seed-geo.js                    # Thai provinces/districts/subdistricts (safe to re-run)
```
Then sign up on the site with your own email, confirm it, and make yourself admin:
```
bun dist/ops/user-role.js you@example.com admin
```
The demo catalog (`bun run db:seed`) is for development only; real stores apply at `/sell`.

## 5. Operations
- **Health:** `GET /api/health` checks database, Redis, storage and that a worker is listening (503 when any fails); `/api/health/live` is the container liveness probe. The worker answers on `:4001/health` inside the network.
- **Backups:** Coolify → postgres service → Backups (scheduled `pg_dump`, e.g. daily, keep 14) to S3/R2. Restore by `pg_restore` into a fresh volume, then deploy. Redis holds only queues and rate-limit counters (the outbox in Postgres re-sends lost jobs).
- **Rollback:** set `IMAGE_TAG=sha-<previous>` and redeploy. Migrations only move forward: a rollback across a migration needs a new migration, not an older image.
- **Logs:** Coolify shows each container's stdout. Rate-limit fail-open (`rate limit … skipped`) means Redis is slow or down.

## Try it locally
The same compose file with locally built images, RustFS instead of R2 and Mailpit instead of SMTP:
```
# .env.prod.local (gitignored): IMAGE_PREFIX=markethub-local, WEB_PORT=3100, APP_URL=http://localhost:3100,
# STORAGE_ENDPOINT=http://storage:9000, STORAGE_PUBLIC_ENDPOINT=http://localhost:9100,
# STORAGE_PUBLIC_URL=http://localhost:9100/markethub, SMTP_HOST=mailpit, SMTP_PORT=1025, plus random secrets
docker compose -p markethub-prod -f docker-compose.prod.yml -f docker-compose.prod.local.yml --env-file .env.prod.local up --build -d --wait
STORAGE_ENDPOINT=http://localhost:9100 bun --env-file=.env.prod.local scripts/init-storage.ts
STORAGE_ENDPOINT=http://localhost:9100 bun --env-file=.env.prod.local scripts/check-storage.ts
```
Site at http://localhost:3100, mail at http://localhost:8125, Postgres on localhost:15433 (for seeding a demo catalog). Point Playwright at it with `E2E_BASE_URL=http://localhost:3100 E2E_MAILPIT=http://localhost:8125 E2E_DATABASE_URL=postgres://…@localhost:15433/markethub bun run e2e`.

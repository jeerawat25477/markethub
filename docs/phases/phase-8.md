# Phase 8: Hardening + Deploy

> แผนที่อนุมัติแล้ว (2026-12-11) ตามด้วย "สิ่งที่ต่างจากแผนตอนลงมือ" ท้ายไฟล์


## Context
Phase 7B commit แล้ว (`d7b28fb`) ฟีเจอร์ตาม Master Prompt ครบ เหลือ Phase สุดท้ายของ roadmap: ทำให้ระบบปลอดภัยและพร้อม deploy ตาม ADR-007 (rate limit login/checkout, security headers, Docker 3 image, GitHub Actions → GHCR → Coolify)

**มีอยู่แล้ว:** `ci.yml` (typecheck → lint → unit → build → push GHCR 3 image → Coolify webhook ถ้ามี secret) · Dockerfile api/worker (`APP=`) และ web (standalone) · rate limit ของ Better Auth ใน DB (ADR-021) · `proxy.ts` ตั้ง `no-store` ให้หน้า private · metadata 66 หน้า, JSON-LD บน PDP · trigram index สำหรับค้นหา · worker มี graceful shutdown + `/health`

**ยังขาด:** security headers/CSP · rate limit ของ checkout/สั่งซื้อ/endpoint เขียนที่เสี่ยง · `sitemap.xml`/`robots.txt` · integration + E2E ใน CI · การรัน migration ตอน deploy (ตอนนี้ใช้ drizzle-kit ที่ไม่อยู่ใน image) · compose สำหรับ prod · ตรวจ a11y แบบอัตโนมัติ · ตรวจกับ R2 จริง · git remote

**ตัดสินใจกับผู้ใช้แล้ว (2026-12-11)**
- มี **GitHub repo** แล้ว ยังไม่มี R2 และ Coolify → CI รันจริงบน GitHub ส่วน R2/Coolify เตรียมสคริปต์ตรวจ + คู่มือให้ครบ แล้วตรวจกับของจริงเมื่อมีบัญชี (สถานะ Phase 8 = ✅ ส่วนโค้ด, R2/Coolify จดเป็นงานค้างใน progress)
- **CSP คงที่** ใน header (ไม่ใช้ nonce เพื่อให้ cache หน้าสาธารณะทำงานต่อ)
- **CI ครบทุกชั้น:** unit + integration + E2E (desktop+mobile กับ docker compose) ก่อน build/push
- **Rate limit ใน Redis** (auth ยังใช้ของ Better Auth)

**ค่าเริ่มต้นที่ผมเลือก (แก้ได้ตอนอนุมัติแผน)**
- Rate limit (ต่อ IP ที่ผ่าน `AUTH_TRUSTED_PROXIES`, และต่อ user เมื่อ login): สร้างออเดอร์/Buy Now 10 ครั้ง/นาที · จ่ายเงิน (mock) 20/นาที · เพิ่มตะกร้า 60/นาที · presign อัปโหลด 30/นาที · รีวิว/คำขอคืน 10/นาที · ค้นหา 120/นาที · ตอบ 429 + `Retry-After` · Redis ล่ม = ปล่อยผ่าน (fail-open, log warn) เพื่อไม่ให้ร้านล่มตาม · ปิดได้ใน test ด้วย env
- Headers: HSTS (prod เท่านั้น), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors 'none'` · CSP: `default-src 'self'`, `img-src 'self' data: blob: <STORAGE_PUBLIC_URL>`, `connect-src 'self' <storage endpoint สำหรับ presigned PUT>`, `script-src 'self' 'unsafe-inline'` (+`'unsafe-eval'` เฉพาะ dev), `style-src 'self' 'unsafe-inline'`, `form-action 'self'`, `object-src 'none'`, `base-uri 'self'` · API (Elysia) ตอบ JSON จึงใส่แค่ `nosniff` + `no-store` ใน route ที่มีข้อมูลส่วนตัว
- Migration ตอน deploy: bundle `migrate` (drizzle-orm migrator) เข้า image api เป็นคำสั่ง `bun dist/migrate.js` + ไฟล์ `drizzle/` → service `migrate` แบบ one-shot ใน prod compose (api รอให้จบ) · ใช้ advisory lock กันรันซ้อน
- SEO: `sitemap.xml` (หน้าแรก, หมวด, สินค้า active, th + en alternates) และ `robots.txt` (ห้าม `/account`, `/cart`, `/checkout`, `/seller`, `/admin`, `/api`) · ตรวจ `canonical`/`hreflang` ทุกหน้าสาธารณะ
- a11y: เพิ่ม `@axe-core/playwright` (dev dependency ใหม่, ไม่กระทบ pin) ตรวจหน้าหลักทั้ง 2 project ไม่ให้มี violation ระดับ serious/critical · ตรวจคีย์บอร์ด (skip link, focus trap ใน dialog, focus-visible)

**ไม่อยู่ใน 8:** สร้างบัญชี R2/Coolify/โดเมนให้ · payment provider จริง · monitoring ภายนอก (Sentry ฯลฯ) · CDN cache tuning

---

## ขั้นที่ 1: Rate limit (Redis)
- `apps/api/src/lib/rate-limit.ts`: `rateLimit({ name, limit, windowSec, key: "ip"|"user"|"ip+user" })` เป็น Elysia plugin/`beforeHandle` ใช้ `INCR` + `EXPIRE NX` (Lua 1 รอบ) key `rl:<name>:<id>:<window>` · IP จาก helper เดียวกับ Better Auth (`AUTH_TRUSTED_PROXIES`) · 429 `{ code: "rate_limited", retryAfter }`
- ใช้กับ: `checkout` place/buy-now, `pay` mock, `cart` add/update, `uploads` presign (seller+admin), `reviews`, `returns`, `search`
- env `RATE_LIMIT_ENABLED` (ค่าเริ่มต้น true, integration test ตั้งตามเคส) → `.env.example`
- เว็บ: แปลง 429 เป็นข้อความ th/en "ทำรายการบ่อยเกินไป ลองใหม่ใน N วินาที" ใน `client-api.ts`

## ขั้นที่ 2: Security headers + CSP
- `apps/web/next.config.ts` `headers()` สร้าง CSP จาก `STORAGE_PUBLIC_URL`/`STORAGE_PUBLIC_ENDPOINT` (build-time arg แบบเดียวกับ `API_INTERNAL_URL`)
- Elysia: `onAfterHandle` ใส่ `X-Content-Type-Options` · ตรวจว่า `/api/*` ที่เป็นข้อมูลส่วนตัวตอบ `Cache-Control: private, no-store`
- Better Auth: ยืนยัน cookie `Secure` + `SameSite=Lax` ใน prod และ `trustedOrigins` = `APP_URL`

## ขั้นที่ 3: SEO + performance การค้นหา
- `app/sitemap.ts` (อ่านจาก `/api/catalog/sitemap` ใหม่: slug + updatedAt ของสินค้า/หมวด active, revalidate 1 ชม.) และ `app/robots.ts`
- ตรวจ metadata: title/description/canonical/hreflang/OG ทุกหน้าสาธารณะ · หน้า private `noindex`
- EXPLAIN ANALYZE คำค้นหลัก (ค้นคำ, กรองหมวด/ราคา/แบรนด์, เรียง, หน้า 2+) บนข้อมูล seed ขยาย (~5,000 สินค้าด้วยสคริปต์ชั่วคราวใน DB `_test`) · เพิ่ม index ที่ขาดผ่าน `db:generate` · บันทึกผลใน techContext

## ขั้นที่ 4: a11y + responsive
- `e2e/a11y.spec.ts` (axe): หน้าแรก, ค้นหา, PDP, ตะกร้า, checkout, sign-in, บัญชี, seller dashboard, admin dashboard · แก้ violation ที่พบ
- คีย์บอร์ด: skip link "ข้ามไปเนื้อหา", focus กลับปุ่มเดิมหลังปิด dialog, ลำดับ tab ใน header/เมนูมือถือ
- ตรวจด้วยตา 375/768/1280 หน้าที่ยังไม่เคยตรวจ (dialog payout, audit ข้อมูลเยอะ)

## ขั้นที่ 5: Production Docker
- `apps/api/src/migrate.ts` + build ลง image (คัดลอก `packages/db/drizzle`) · `scripts/user-role.ts` และ geo import ใช้ได้จาก image (`bun dist/user-role.js`, `dist/seed-geo.js`)
- `docker-compose.prod.yml`: postgres/redis (volume), migrate (one-shot), api, worker, web ด้วย image จาก GHCR (`IMAGE_TAG`) · healthcheck ทุกตัว · web เป็นทางเข้าเดียว (`/api/*` rewrite) · ไม่มี RustFS/Mailpit (ใช้ R2 + SMTP จริงจาก env)
- api: graceful shutdown (SIGTERM ปิด server, Redis, DB pool) แบบ worker · log บรรทัดเดียวแบบ JSON ใน prod
- ตรวจในเครื่อง: รัน prod compose กับ RustFS แทน R2 (override file) → flow ซื้อของผ่าน

## ขั้นที่ 6: R2 + Coolify (เตรียมพร้อม)
- `bun run storage:check`: ใช้ env ปัจจุบันตรวจ put/get/delete, presigned PUT จาก origin ของเว็บ (CORS preflight), public URL อ่านได้ → ใช้ได้ทั้ง RustFS และ R2
- `storage:init` รองรับ R2 (ตั้ง CORS ได้, ข้ามการสร้าง bucket ถ้ามีแล้ว)
- `docs/deploy.md`: สร้าง bucket R2 + public domain + CORS, ตั้ง Coolify (Docker Compose resource จาก `docker-compose.prod.yml`, env ทั้งหมด, `AUTH_TRUSTED_PROXIES` ของ Traefik, domain + HTTPS), GitHub secrets (`COOLIFY_WEBHOOK`, `COOLIFY_TOKEN`), สร้าง admin คนแรก, backup Postgres (`pg_dump` ตามรอบ), rollback ด้วย tag

## ขั้นที่ 7: CI ครบทุกชั้น
- job `check`: typecheck → lint → unit → build (เดิม)
- job `integration`: service containers Postgres 18 + Redis 8 → `bun run test:integration`
- job `e2e`: `docker compose --profile app up --build -d --wait` (ใช้ `.env.ci` ที่ไม่มี secret จริง) → seed → `E2E_BASE_URL=http://localhost:3000 bun run e2e` → อัปโหลด report/trace เมื่อ fail
- `docker` (push GHCR, tag `sha-<short>` + `latest`) ต้องรอ 3 job ข้างบน · `deploy` เดิม (ข้ามถ้าไม่มี secret)
- ใส่ git remote + push ครั้งแรก **หลังผู้ใช้อนุมัติ** (ถาม URL repo) แล้วดูผล CI จริงจนเขียว

## ขั้นที่ 8: Tests
- **Unit:** ตัวสร้าง CSP (มี/ไม่มี storage URL, dev/prod), key ของ rate limit, sitemap builder
- **Integration:** สั่งซื้อเกิน 10 ครั้ง/นาที → 429 + `Retry-After` และ IP/ผู้ใช้อื่นไม่โดน · Redis ไม่พร้อม → ผ่าน · `/api/catalog/sitemap` มีเฉพาะ active · header `nosniff`/`no-store` · migrate รันซ้ำไม่พัง
- **E2E:** `a11y.spec.ts` · headers ของหน้า (CSP, frame-ancestors) · `robots.txt`/`sitemap.xml` · flow เดิมทั้งหมดผ่านภายใต้ CSP (ไม่มี CSP violation ใน console)

## ขั้นที่ 9: เอกสารและ commit
- `docs/phases/phase-8.md`, roadmap 8, ADR ใหม่ (rate limit Redis, CSP คงที่, migration ตอน deploy, prod compose, CI ครบชั้น), techContext (EXPLAIN, trap ใหม่), progress, activeContext, README (deploy + ลิงก์ `docs/deploy.md`)
- ถามผู้ใช้ (ภาษาไทย) ก่อน commit และก่อน push

## ไฟล์หลัก
- ใหม่: `apps/api/src/lib/rate-limit.ts`, `apps/api/src/migrate.ts`, `apps/web/src/app/sitemap.ts`, `apps/web/src/app/robots.ts`, `apps/web/src/lib/csp.ts`, `apps/web/e2e/a11y.spec.ts`, `docker-compose.prod.yml`, `scripts/check-storage.ts`, `docs/deploy.md`, `.env.ci`
- แก้: `apps/web/next.config.ts`, `apps/api/src/app.ts` + routes ที่ใส่ limit (checkout, cart, pay, uploads, reviews, returns, catalog), `apps/api/src/index.ts` (shutdown), `apps/api/Dockerfile`, `apps/web/Dockerfile` (build arg storage), `.github/workflows/ci.yml`, `scripts/init-storage.ts`, `.env.example`
- **ใช้ของเดิม:** Redis client ใน `@repo/queue`, IP/trusted proxies ของ `packages/auth`, `guarded`/`DomainError`, `client-api.ts` error mapping, shutdown pattern ของ `apps/worker/src/index.ts`, `scripts/init-storage.ts`

## การตรวจสอบ (Definition of done)
```
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
docker compose --profile app up --build -d --wait && E2E_BASE_URL=http://localhost:3000 bun run e2e
docker compose -f docker-compose.prod.yml -f <override RustFS> up -d --wait   # prod images ในเครื่อง
bun run storage:check
```
- curl ดู headers (CSP, HSTS ใน prod, nosniff) · ยิงสั่งซื้อเกิน limit ได้ 429 · `robots.txt`/`sitemap.xml`
- Lighthouse (a11y/SEO/best practices) หน้าแรก + PDP บน Docker บันทึกคะแนนใน progress
- GitHub Actions เขียวทุก job หลัง push (เมื่อผู้ใช้อนุมัติ)
- R2/Coolify: ตรวจเมื่อผู้ใช้มีบัญชี (`storage:check` กับ R2, deploy ตาม `docs/deploy.md`)

---

## สิ่งที่ต่างจากแผนตอนลงมือ
- **ไม่จำกัดการค้นหา:** หน้า search เป็น SSR request มาจาก server ของ Next IP เดียว ถ้าจำกัดต่อ IP ทุกคนจะใช้ bucket เดียว (ADR-055) · route ที่จำกัดจริง: สั่งซื้อ 10, checkout session 30, จ่าย mock 20, ตะกร้า 60, presign อัปโหลด 30 (ลูกค้า/ร้าน/admin), รีวิว/ยกเลิก/ขอคืน/ส่งคืน 10 ต่อนาที
- **รูปแบบ 429:** `{ error: "rate_limited" }` + header `Retry-After` (ไม่มี `retryAfter` ใน body) เว็บแสดง toast เดียวผ่าน event `markethub:rate-limited`
- **ไฟล์:** ตัวสร้าง CSP อยู่ที่ `apps/web/src/lib/security-headers.ts` (ไม่ใช่ `csp.ts`) · migrate อยู่ที่ `apps/api/src/ops/migrate.ts` คู่กับ `user-role.ts`, `seed-geo.ts` (build เป็น `dist/ops/*.js`)
- **a11y ที่แก้:** สี `--muted-foreground` เข้มขึ้น · token ใหม่ `--color-link` แทน `text-primary` ในลิงก์ และลิงก์ในเนื้อความขีดเส้นใต้เสมอ · ปุ่มตะกร้า/เมนูบัญชีเลิกใช้ aria-label (ไทยไม่มีช่องว่าง axe จับ `label-content-name-mismatch`) ใช้ข้อความ `sr-only` แทน · breadcrumb ใช้ `Fragment` แทน `span` · skip link "ข้ามไปที่เนื้อหา"
- **ค้นหา:** ไม่ต้องเพิ่ม index (ใช้ index เดิมครบ) · ตัด join รูปออกจาก query facet/นับ ลดเวลากรองหมวด/เรียงราคา ~20%
- **prod-local:** เพิ่มพอร์ต Postgres 15433 ใน `docker-compose.prod.local.yml` เพื่อ seed สินค้าตัวอย่าง · E2E ชี้ stack อื่นได้ด้วย `E2E_MAILPIT`, `E2E_DATABASE_URL` · IP ปลอมของ E2E ย้ายจาก 10.x ไป 100.64.0.0/10 (production เชื่อ 10/8)
- **ยังไม่ได้ทำ:** Lighthouse (ไม่มีเครื่องมือในเครื่อง ไม่ได้ติดตั้งเพิ่ม; ใช้ axe แทนสำหรับ a11y) · ตรวจด้วยตา 375/768 สำหรับหน้าที่ยังไม่เคยตรวจ · R2/Coolify/CI บน GitHub (รอบัญชีและ remote)

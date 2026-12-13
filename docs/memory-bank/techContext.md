# Tech Context

เวอร์ชันที่ติดตั้งจริงดูได้จาก `bun.lock` และ `package.json` ของแต่ละ workspace ส่วนไฟล์นี้เก็บ **เวอร์ชันที่บังคับ, port และกับดัก** ที่โค้ดไม่ได้บอก

## เวอร์ชันที่ pin ตามโจทย์ (ห้ามเปลี่ยนเอง)
| ของ | Pin | หมายเหตุ |
|---|---|---|
| Bun | 1.4.3 | `.bun-version`, `packageManager`, Docker `oven/bun:1.4.3-alpine`, CI |
| Elysia | 1.4.30 | exact |
| Next.js | 16.3.8 | สาย 16.3.x · React 19.2.8 ตาม peer ของ Next |
| PostgreSQL | 18 | image `postgres:18-alpine` |
| Redis | 8 | image `redis:8-alpine` |
| Tailwind | v4 | ไม่มี `tailwind.config` ตั้งค่าใน CSS (`globals.css`) |
| shadcn | 4.24.1 | style `base-nova` (Base UI ไม่ใช่ Radix) · `apps/web/components.json` |
| TypeScript | 5.9.x | มี 7.x แล้ว แต่ยังไม่อัป |
| next-intl | 4.17.1 | peer รองรับ Next 16 |
| RustFS / Mailpit | 1.0.7 / v1.34.1 | pin tag ไว้ ไม่ใช้ latest |
| Playwright | 1.65.2 | |

## Port (dev)
| Service | Port |
|---|---|
| web (Next) | 3000 |
| api (Elysia) | 4000 |
| Postgres | **15432** → 5432 ใน container |
| Redis | 6379 (เครื่องนี้ใช้ 16379 ผ่าน `REDIS_PORT` ใน `.env`) |
| RustFS (S3) API / console | 9000 / 9001 |
| Mailpit SMTP / UI | 1025 / 8025 |
| worker health | 4001 |

## กับดักที่เจอแล้ว (สำคัญ)
- **Windows สงวน port 5323–5822 ไว้** (Hyper-V) ทำให้ Postgres ใช้ 5432/5433 ไม่ได้ จึงย้ายไป 15432 เช็คได้ด้วย `netsh interface ipv4 show excludedportrange protocol=tcp`
- **script ต้องเรียก tool ผ่าน `bun --bun <tool>`** เช่น tsc, next, eslint, drizzle-kit เพราะ shim `.exe` ใน `node_modules/.bin` ถูกบล็อกในบาง environment จนได้ error `bun: unknown error`
- **Bun โหลด `.env` จาก cwd เท่านั้น** แต่ script ใน workspace รันใน `apps/*` จึงต้องใช้ `--env-file=../../.env` ซึ่งใส่ไว้ใน script ของ api และ db แล้ว
- **BullMQ 6 ต้องลง `ioredis` เอง** ถ้าไม่ลงจะได้ error "could not load the optional 'ioredis' package"
- **Typecheck ของ web ต้องรัน `next typegen` ก่อน** เพราะ type `LayoutProps`/`PageProps` ถูก generate (มีใน script `typecheck` แล้ว)
- **Next 16 ต่างจากที่ AI จำได้** ให้อ่าน `node_modules/next/dist/docs/` ก่อนเขียนโค้ด Next (ดู `apps/web/AGENTS.md`) และ `next dev` จะเขียน AGENTS.md/CLAUDE.md ใน `apps/web` ใหม่เอง
- **Bun ติดตั้งผ่าน `npm i -g bun@1.4.3`** บนเครื่อง dev (Windows)
- **`bun --watch` แตก process ลูก** ทำให้ kill แค่ parent แล้วยังค้าง port 4000 ต้องหา PID จาก port แล้ว kill ตัวลูก
- **schema ของ Better Auth (`packages/db/src/schema/auth.ts`) ถูก generate** เมื่อเพิ่ม plugin ให้ generate ใหม่ด้วยคำสั่งใน README อย่าแก้มือ
- **MinIO ไม่มี image ให้ pull แล้ว** (Docker Hub และ quay) จึงใช้ RustFS แทน (ADR-008) และ `docker manifest inspect` ให้ผลไม่แน่นอน ต้องใช้ `docker pull` จริงเพื่อเช็ค
- **Next 16 เปลี่ยน `middleware.ts` เป็น `proxy.ts`** (`apps/web/src/proxy.ts`) และ rewrite ใน `next.config.ts` ถูกอ่านตอน build จึงต้องส่ง `API_INTERNAL_URL` เป็น build arg ใน Docker
- **Next โหลด `.env` จาก `apps/web` เท่านั้น** ไม่ใช่ root ตอนนี้ web ใช้ `API_INTERNAL_URL` (มี default) และ `STORAGE_PUBLIC_URL` (ถ้าไม่ตั้งก็แค่ไม่ optimize รูปจาก storage ส่วน SVG ไม่ optimize อยู่แล้ว)
- **รัน Playwright ผ่าน `node node_modules/@playwright/test/cli.js`** เพราะ shim .exe ใช้ไม่ได้ (script `e2e` ทำให้แล้ว) และการติดตั้ง browser ครั้งแรกใช้คำสั่งใน README
- **`bun test` จับไฟล์ `*.spec.ts` ด้วย** script `test` จึงจำกัดไว้แค่ `packages apps/api apps/worker apps/web/src` เพื่อไม่ให้ไปรัน Playwright (ใน `apps/web/e2e`)
- **TypeBox ไม่รู้จัก `format: "email"`** ถ้าไม่ได้ import Elysia (เช่นใน worker หรือ test) จึงลงทะเบียน format ไว้ใน `packages/contracts/src/formats.ts` และ `packages/queue`
- **Elysia coerce แค่ `T.Number` ใน query string ไม่ coerce `T.Integer`** query ที่เป็นตัวเลขใน contracts จึงใช้ `T.Number` แล้วให้ API ปัดลงเอง (`filters.ts`) ถ้าใช้ Integer จะได้ 422 "Expected integer"
- **drizzle-kit generate ถามแบบ interactive ว่า "rename หรือ create"** เมื่อลบตารางแล้วเพิ่มตารางชื่อใหม่ในรอบเดียว และใช้ไม่ได้ใน shell ที่ไม่มี TTY ให้แยกเป็น 2 migration (ลบก่อน แล้วค่อยเพิ่ม) ส่วน migration ที่เขียนเองใช้ `drizzle-kit generate --custom --name …`
- **`notFound()` หลังเริ่ม stream ได้ status 200** ถ้า route มี `loading.tsx` หรือ Suspense ครอบส่วนที่เรียก notFound (ADR-014)
- **`next dev` ค้างเมื่อ Playwright เปิด browser ขนานกันหลายตัว** (compile route ตอนเข้าครั้งแรก) จึงจำกัด workers = 2 ตอนใช้ dev server และรันเต็มที่เมื่อมี `E2E_BASE_URL` (production build/Docker)
- **E2E กับ origin อื่นที่ไม่ใช่ `APP_URL`** (เช่น `next start -p 3100`) เทส upload จะ fail เพราะ storage CORS อนุญาตแค่ `APP_URL` ไม่ใช่ bug
- **eslint (React Compiler) ห้าม `setState` ตรง ๆ ใน `useEffect`** ค่าจาก browser (นาฬิกา, matchMedia) ใช้ `useSyncExternalStore` (`apps/web/src/hooks/use-browser.ts`) และค่าที่ต้อง sync ตาม prop ใช้รูปแบบ "เก็บ prop ก่อนหน้าใน state"
- **Base UI NavigationMenu render panel ใน portal นอก `<nav>`** test ต้องหา link จาก `page` ไม่ใช่จาก nav
- **Checkbox ของ Base UI เป็น `<span role=checkbox>`** การห่อด้วย `<label>` ไม่ได้ตั้งชื่อให้ ต้องใส่ `aria-label` เอง
- **`Intl.NumberFormat` ใช้ non-breaking space** (`\u00a0`) ใน "THB 1,299.00" ถ้าเทียบ string ใน test ต้องใช้ตัวนี้
- **`bun --watch` ของ api/worker ไม่ดูไฟล์ใน `packages/`** ("not in the project directory and will not be watched") แก้ schema/contracts แล้ว API ยังใช้โค้ดเก่า (เช่น 500 "schema mismatch") ให้ `touch apps/api/src/index.ts apps/worker/src/index.ts` เพื่อ restart
- **Better Auth CLI ตอนนี้คือ package `auth`** (`@better-auth/cli` ค้างที่ 1.4.x และ install ไม่ผ่านเพราะ better-sqlite3) ใช้คำสั่งใน README และติดตั้งด้วย `--ignore-scripts`
- **`next dev` เขียนทับ `Cache-Control` เป็น `no-cache, must-revalidate`** ค่าที่ `proxy.ts` ตั้งจะเห็นเฉพาะ production build (`next start`/Docker)
- **curl ใน Git Bash ส่งภาษาไทยใน argument เป็น `????`** ใช้ `encodeURIComponent` ใน script หรือทดสอบผ่าน browser/test แทน
- **Elysia `.error()` + `onError` ไม่ map class error ของเราใน module ย่อย** (ได้ 422 เป็น text) ใน account routes ใช้ wrapper `guarded()` ที่จับ `AddressError` แล้วคืน `status(code, { error })`
- **เพิ่มหน้าใหม่ใน Next แล้ว `PageProps<"/…">` error** ให้รัน `bun --bun next typegen` (ใน `apps/web`) ก่อน typecheck
- **`authClient.signIn.email({ callbackURL })` ทำให้ client navigate ไป callbackURL เองหลัง login** ทับ `router.replace(next)` ของเรา จึงไม่ส่ง callbackURL ตอน sign-in (ADR-016)
- **`getByRole("alert")` ใน Playwright เจอ `#__next-route-announcer__` ด้วย** ให้ filter ด้วยข้อความ
- **ESLint (react-hooks) ถือว่า fixture ของ Playwright ที่ชื่อ `use` เป็น React hook** ตั้งชื่อ callback ว่า `provide` แทน
- **`TaskStop` ของ `bun run dev` ไม่ฆ่า process ลูก** (next/api/worker ยังถือ port 3000/4000/4001) ก่อน `docker compose --profile app up` ต้องหยุด process เหล่านั้นด้วย PID
- **ตัวเลขใน badge ตะกร้าโหลดหลัง hydrate** test ที่อ่านค่าก่อนเพิ่มของต้องรอให้เป็นตัวเลขก่อน (`toHaveText(/^\d+$/)`) ไม่งั้นได้ค่าว่างแล้วนับผิด
- **E2E ที่มีหลาย session และหลายหน้า เกิน 30 วิ กับ `next dev`** (compile ตอนเข้าครั้งแรก) ใช้ `test.slow()` แทนการเพิ่ม timeout ทั้งชุด
- **งานที่ต้องทำหลัง login** ใช้ Better Auth `hooks.after` + `ctx.context.newSession` (ครอบ auto sign-in หลังยืนยันอีเมลด้วย) ส่วน `databaseHooks.session.create` ไม่เห็น cookie ของ request
- **งานตามเวลาใน BullMQ 6** ใช้ `queue.upsertJobScheduler(id, { pattern, tz })` ตอน worker start (หลาย instance ได้ schedule เดียว) ไม่ใช้ `repeat` แบบเก่า

- **ส่ง `Date` เป็น parameter ของ raw `sql` (postgres-js ผ่าน drizzle) ได้ค่าผิด** (500) ให้ส่ง `date.toISOString()` แล้ว cast `::timestamptz` ใน SQL
- **postgres-js รันหลาย statement ใน query ที่มี parameter ไม่ได้** แยกเป็น `execute` ทีละคำสั่ง (ดู `packages/db/src/stock.ts`)
- **`bun run test:integration orders -t "a b"` บน Windows แตก quote** ใช้ regex ไม่มีช่องว่าง เช่น `-t failed.payment`
- **`POST /api/account/addresses` ตอบ 201** ไม่ใช่ 200 (test ต้องเช็ค 201)
- **Better Auth ตรวจ `Origin` เมื่อ request มี cookie** (403 ถ้าไม่มี) `context.request` ของ Playwright ไม่ส่ง Origin เอง helper `createVerifiedUser` จึงใส่ `origin` ให้ (เจอเมื่อมี cookie ตะกร้า guest อยู่ก่อน)
- **E2E desktop กับ mobile รันพร้อมกัน** test ที่นับสต็อกต้องใช้ variant แยกต่อ project (`perProject()` ใน `e2e/checkout.spec.ts`)
- **ลบ order ที่ยัง `pending_payment` ทิ้ง reservation หายแบบ cascade แต่ `inventory.reserved` ค้าง** ต้องปลดการจองก่อน (`e2e/global-teardown.ts` ทำแล้ว) ตรวจด้วย SQL ผลรวม movements = inventory
- **หน้า PDP cache ข้อมูลสินค้า 60 วิ** (ADR-014) หลัง re-seed ใน dev ปุ่มจะส่ง variant id เก่า (404) จนกว่า cache หมด และ E2E เช็คสต็อกผ่าน API แทนหน้า PDP
- **คลิกก่อน hydrate หายเฉย ๆ** (หน้าที่โหลดเต็ม เช่นหลัง `window.location.assign` ไปหน้าจ่าย) ปุ่มสำคัญใช้ `useHydrated()` ปิดไว้ก่อน Playwright จะรอปุ่ม enabled เอง

- **web dev ไม่โหลด root `.env`:** `next.config.ts` จึงไม่เห็น `STORAGE_PUBLIC_URL` (remotePatterns ว่าง) · รูปจาก storage จึงใช้ `unoptimized` (ADR-033) ถ้าวันหน้าจะเปิด optimizer ต้องส่งค่านี้ให้ทั้ง dev และ Docker build
- **sharp ใน worker:** bundle ด้วย `--external sharp` แล้ว Docker runner ติดตั้ง `sharp` ให้ platform ของ image (alpine) · รูป PNG ที่เขียน byte เองมัก CRC ผิด ให้สร้าง fixture ด้วย sharp
- **`bun run test:integration <filter>`:** filter เป็น substring ของ path คำว่า `seller` จะไปจับ `apps/web/e2e/seller.spec.ts` (Playwright) ด้วย ใช้ `seller.integration`
- **E2E กับร้านของผู้ขาย:** teardown ลบสินค้า → media → ร้านของ user `e2e-…` ก่อนลบ user (products → stores เป็น `restrict`) ไฟล์ใน dev bucket ยังค้าง
- **TypeBox union จาก array:** `t.Union(ARR.map((x) => t.Literal(x)))` ได้ type `never` ทำให้ handler ของ route type พัง ให้เขียน literal ทีละตัว (`CouponIssueReason`, `Carrier`) · ไม่มี `t.Numeric` ใน contracts ใช้ `t.Number` (query string แปลงให้เอง)
- **`guarded()` ใน route ที่ตอบได้หลาย status:** ส่ง `status` เป็น `(code: never, body: never) => never` ไม่งั้น TS จำกัด status ไว้แค่ที่เคยประกาศ (เช่น 404|409) แล้ว 422 ใหม่ไม่ผ่าน
- **E2E ที่นับอีเมลของผู้ขาย:** ผู้ขายได้อีเมลยืนยันตอนสมัครด้วย ให้กรองด้วยหัวเรื่องที่มีเลขออเดอร์
- **Playwright webServer timeout ที่ `dev:api`:** `/api/health` ตอบ 503 จนกว่าจะมี worker ฟังคิว email แต่ Playwright รอ API ก่อนจะ start worker จึงค้างครบ 60 วิ (ตอน Docker worker เปิดอยู่จะไม่เจอ) ให้ start `dev:api`/`dev:worker`/`dev:web` เองก่อน Playwright จะ reuse
- **Playwright `getByLabel`** จับแบบ substring: "จำนวน" ไปเจอ select ที่มีตัวเลือก "ตั้งจำนวนใหม่" ด้วย ใช้ `{ exact: true }`
- **สคริปต์แก้ไฟล์ด้วย `node -e`/heredoc ที่มี `${…}`:** node ตีความเป็น template ของสคริปต์เอง (ReferenceError) ให้เขียนสคริปต์เป็นไฟล์แล้วแทน `${` ด้วยตัวแปร หรือใช้ Edit tool
- **ข้อมูลที่ผู้ใช้เพิ่งเขียนบนหน้าที่ cache:** `apiGet(…, { revalidate })` ใช้ data cache ตาม URL ร่วมกันทุกคน (PDP เคย cache รีวิวว่าง 60 วิ) ข้อมูลที่ต้องเห็นทันทีหลังเขียน ให้เรียกแบบไม่ใส่ `revalidate`
- **E2E ที่สร้างสินค้ารันขนานกับ catalog spec:** สินค้าของ spec อื่นที่อยู่หมวดเสื้อผ้าและราคา ≤ ฿500 ทำให้จำนวนผลค้น "เสื้อ" ใน `catalog.spec.ts` เพี้ยน ให้ตั้งราคาสูงกว่านั้น
- **Suspense ระหว่าง stream:** element ใน Suspense อาจมี 2 ชุดชั่วขณะ (ชุดซ่อนก่อนสลับ) locator แบบ strict จะชน ใช้ `.first()` (ปุ่ม `checkout` ในตะกร้าเจอเป็นครั้งคราวเมื่อชุด E2E รันขนานบน Docker ทั้งบนโค้ด 7A และ 7B จึงเป็นของเดิม ไม่ใช่ bug ของหน้าตะกร้า)
- **E2E ที่กดปุ่มแล้ว `goto` ทันที:** request อาจยังไม่ส่ง ให้รอผลบนหน้า (ปุ่มหาย/สถานะเปลี่ยน) ก่อนเปลี่ยนหน้า
- **`fetch` ที่ใส่ `revalidate` เก็บแค่ response 200:** ถ้า endpoint เคยตอบ 200 แล้วกลายเป็น 404 (สินค้าถูกระงับ/เก็บ) Next จะเสิร์ฟของเก่าใน cache ไปเรื่อย ๆ (จน restart) เพราะ 404 ไม่ถูกเก็บทับ ข้อมูลที่ "หายได้" ห้ามใช้ `revalidate` (`getProduct` ใน `lib/product-api.ts` จึงไม่ cache)
- **รูปสินค้าที่ insert เองในเทสต์:** `media_assets.key` ต้องขึ้นต้นด้วย `public/` ไม่งั้น `storage.publicUrl` throw แล้ว endpoint ที่แสดงรูป (ตะกร้า, checkout) ตอบ 500
- **`node -e '…'` ใน Bash ที่มี SQL:** single quote ใน SQL ปิด string ของ shell ทิ้งไปเงียบ ๆ ให้ใช้ Edit tool หรือเขียนสคริปต์ `.cjs` ด้วย heredoc `<<'EOF'`
- **`catalog.integration.test.ts` นับสินค้า active ของ seed = 63:** เทสต์ที่สร้างสินค้า active ต้องเก็บกวาด (`admin.integration.test.ts` archive สินค้าของร้าน `it7-%` ใน `afterAll`)
- **สินค้าใหม่ไม่ขึ้นร้านเองแล้ว (ADR-045):** เทสต์ที่ต้องการสินค้าที่ขายอยู่ต้องให้ admin อนุมัติ (E2E: `submitAndApprove()` ใน `e2e/helpers.ts`)
- **`bun run test:integration -- -t "ชื่อมีช่องว่าง"` บน Windows:** cmd ตัด path ผิด ให้รันทั้งชุด หรือใช้ชื่อที่ไม่มีช่องว่าง
- **คีย์ข้อความ next-intl ไม่ถูกตรวจด้วย type:** คีย์ที่หายจะเห็นตอน render เท่านั้น ตรวจว่า th/en มีคีย์ตรงกัน และคีย์ที่หน้าใหม่ใช้มีอยู่จริง ก่อนจบงาน
- **Elysia ตรวจ body ก่อน guard สิทธิ์:** เทสต์ 403 ต้องส่ง body ที่ถูก ไม่งั้นได้ 422
- **`db.execute` (SQL ดิบ) คืน timestamp เป็น string:** ห้ามเรียก `.toISOString()` ตรง ๆ ใช้ `iso()` ใน `admin/common.ts` หรือ select `::text` (cursor ของ audit log เคยพังเพราะนี้)
- **E2E ที่บันทึกแล้วรอ `router.refresh()` บน dev:** หน้า admin render ใหม่ 7–12 วิ ใน dev ให้ assertion หลังบันทึกมีงบ 30 วิ (`SAVED` ใน `admin-settings.spec.ts`) · Docker เร็วกว่ามาก
- **E2E ที่แก้ค่ากลาง (หน้าแรก ค่าธรรมเนียม ดีล):** รันเฉพาะ desktop และคืนค่าใน `finally` · ห้ามแตะค่าส่งกลางใน E2E เพราะ `checkout.spec` นับค่าส่งอยู่

- **axe `label-content-name-mismatch` กับป้ายไทย:** ภาษาไทยไม่มีช่องว่าง aria-label ที่ "ขึ้นต้นด้วย" ข้อความที่เห็นก็ยังไม่ผ่าน ให้เลิกใช้ aria-label แล้วใส่ข้อความเสริมใน `sr-only` แทน (ปุ่มตะกร้า, เมนูบัญชี)
- **สี `text-primary` (amber) ใช้เป็นลิงก์ไม่ได้:** contrast ไม่ถึง 4.5:1 บนพื้นขาว ใช้ `text-link` และลิงก์ในเนื้อความต้องขีดเส้นใต้เสมอ (axe `link-in-text-block`)
- **Security headers ของเว็บสร้างตอน build:** `next.config.ts` อ่าน `APP_URL`/`STORAGE_*` ตอน `next build` ต้องส่งเป็น build arg ของ Docker (compose, CI ใช้ repository variables) ไม่งั้น CSP บล็อกรูปและการอัปโหลด
- **`getIP` ของ Better Auth คืน 127.0.0.1 ใน dev/test เมื่อหา IP ไม่ได้:** `clientIp()` จึงถือ loopback เป็น "ไม่รู้" (ไม่จำกัด) · production เชื่อ 10.0.0.0/8 จึงห้ามใช้ 10.x เป็น IP ปลอมใน E2E (ใช้ 100.64.0.0/10)
- **rate limit เป็น fixed window:** ยิงคร่อมนาทีจะเห็นผ่านได้ถึง 2 เท่าของ limit ทดสอบให้รอต้นนาทีหรือยิงเกิน 2 เท่า
- **E2E กับ stack อื่น:** `E2E_BASE_URL`, `E2E_MAILPIT`, `E2E_DATABASE_URL` (เช่น prod-local ที่ :3100/:8125/:15433)
- **`run:` ใน GitHub Actions ที่มี `": "` (เช่น header):** YAML ตีความเป็น mapping ใช้ block scalar `run: |`
- **ประสิทธิภาพค้นหา (EXPLAIN, 2026-12-11):** สินค้า 5,103 ชิ้น (seed ×80 ใน DB test) ทั้งหน้า ~210 ms, ค้นคำไทย 36 ms, อังกฤษ 5 ms, กรองหมวด ~120 ms, เรียงราคา ~125 ms, หน้า 5 ~480 ms (ทุกแถวตรงเงื่อนไข) · index ที่ใช้: trigram, variant, inventory pkey · facet ไม่ join รูปแล้ว (`PRICE_STOCK_FROM`) · เกิน ~50,000 สินค้าควรมีตาราง card ที่คำนวณไว้ หรือ search engine แยก
- **Windows จองพอร์ต 6296–6395 หลัง restart (รวม 6379 ของ Redis):** container redis ขึ้นไม่ได้ "ports are not available" · ตั้ง `REDIS_PORT=16379` และ `REDIS_URL=redis://localhost:16379` ใน `.env` (compose อ่าน `REDIS_PORT`) · ตรวจช่วงที่จองด้วย `netsh interface ipv4 show excludedportrange protocol=tcp`
- **E2E ที่ซื้อสินค้าห้ามรันซ้ำขนาน (`--repeat-each` ต้องคู่ `--workers=1`):** สำเนาของเทสต์เดียวกันซื้อ SKU เดียวกัน ตัวเลขสต็อกที่เช็คจะชนกัน
- **หน้าออเดอร์อ่าน order กับ payment แยกกัน:** render อาจตกตรงกลาง (payment สำเร็จ แต่ order ยังรอชำระ) `OrderRefresher` จึงต้องรีเฟรชตามสถานะ order ไม่ใช่สถานะ payment
- **ชื่อแท็บค้างเมื่อเปลี่ยนแค่ query string (Next 16.3):** client router ใช้ `<head>` ที่ cache ไว้ของหน้าเดิม แม้ server ส่ง title ใหม่มาใน RSC (เห็นตอน login อยู่) หน้าที่ title ขึ้นกับ `searchParams` ให้ใส่ `<DocumentTitle title=…/>` (`components/catalog/document-title.tsx`) ด้วยค่าเดียวกับ `generateMetadata` · ตอนนี้ใช้ที่หน้าค้นหาที่เดียว
- **ชื่อร้านในข้อความ th/en เขียนเป็น `{brand}`:** `i18n/request.ts` แทนด้วย `brand.name` ตอนโหลด ห้ามพิมพ์ "MarketHub" ตรง ๆ ในโค้ดหรือข้อความใหม่ (อีเมลใช้ `brand` จาก `@repo/config/brand`, ชื่อผู้ส่งอยู่ใน `MAIL_FROM`)
- **งานล้มเหลวในคิวตกค้างจากช่วงพัฒนา:** แดชบอร์ดแอดมินนับงาน failed ทุกคิวใน Redis dev (2026-12-13 มี 3 งาน: email `queue-ok`, media `{"bogus":true}`, webhook จ่ายเงินของ payment ที่ไม่มีแล้ว) ไม่ใช่บั๊ก ดูรายละเอียดที่หน้าแอดมิน "คิวงาน"
- **build arg ของ Docker ที่ไม่ได้ตั้งค่า = สตริงว่าง ไม่ใช่ undefined:** CI ส่ง `APP_URL=${{ vars.APP_URL }}` ตอนยังไม่มี variable → `""` แล้ว `?? default` ไม่ทำงาน `new URL("")` พังตอน prerender · ค่าจาก env ที่มีค่าเริ่มต้นให้ใช้ `||` (`siteUrl()` ใน `lib/seo.ts`, `next.config.ts`) · ทดสอบด้วย `docker build ... --build-arg APP_URL=`

## บัญชีและ secret
- `.env` ไม่ commit ใช้ `.env.example` เป็นแม่แบบ
- R2 จริงยังไม่มี key ตอน dev ใช้ RustFS (ADR-008) และ key ของ dev อยู่ใน `.env.example`
- CI deploy ต้องมี secret `COOLIFY_WEBHOOK` และ `COOLIFY_TOKEN` ใน GitHub และ repository variables สำหรับ build arg ของ web (`docs/deploy.md`)
- `.env.ci` commit ได้เพราะมีแต่ค่าทิ้งสำหรับ CI · `.env.prod.local` (ลอง prod ในเครื่อง) อยู่ใน `.gitignore` ผ่าน `.env*.local`

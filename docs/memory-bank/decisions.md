# Decisions (ADR log)

เพิ่ม ADR ใหม่ไว้ล่างสุด ห้ามแก้ ADR เก่า ถ้าเปลี่ยนใจให้เขียน ADR ใหม่ว่า "แทน ADR-00X"
รูปแบบ: **บริบท** · **ตัดสินใจ** · **เหตุผล** · **ผลที่ตามมา**

## ADR-001 · 2026-12-10 · Bun monorepo + pin เวอร์ชันตามโจทย์
- **ตัดสินใจ:** ใช้ Bun workspaces โดย pin Bun 1.4.3, Elysia 1.4.30 และ Next 16.3.8 (patch ล่าสุดของ 16.3) ส่วน lib ที่ไม่ได้กำหนดใช้ stable ล่าสุดและ lock ไว้ใน `bun.lock`
- **เหตุผล:** โจทย์กำหนดเวอร์ชันไว้ และ npm มี 16.5/1.4.32 ให้แล้ว แต่ต้องไม่ขึ้นเวอร์ชันเอง
- **ผล:** ทดสอบจริงบน Bun แล้วว่า Next build ได้, Postgres driver (postgres-js), Better Auth sign-up และ BullMQ round-trip ทำงาน

## ADR-002 · 2026-12-10 · Mock payment provider
- **ตัดสินใจ:** เวอร์ชันแรกใช้ mock gateway ที่อยู่หลัง interface `PaymentProvider` จำลองสำเร็จ/ล้มเหลว และยิง webhook ที่มี signature
- **เหตุผล:** ผู้ใช้เลือกเอง เพราะยังไม่มีบัญชี Stripe/Omise
- **ผล:** เปลี่ยนเป็น provider จริงได้โดยไม่แตะ order logic และห้ามแสดงว่ามีการ payout จริง

## ADR-003 · 2026-12-10 · ทำ MVP ก่อน แล้วค่อยทำให้ครบ
- **ตัดสินใจ:** Phase 0–4 ทำให้ข้อ 2.3/2.4 ใช้งานได้ครบเส้นทาง ส่วน Seller/หลังการขาย/Admin อยู่ Phase 5–7
- **เหตุผล:** ผู้ใช้เลือกเอง เพื่อให้ส่งงานฝึกงานตามลำดับได้เร็ว
- **ผล:** schema ของ domain ที่ยังไม่ทำจะยังไม่สร้าง จนถึง Phase ของมัน

## ADR-004 · 2026-12-10 · MinIO แทน R2 ตอน dev
- **ตัดสินใจ:** ใช้ MinIO ใน Docker Compose ตอน dev และใช้ R2 ใน prod ด้วยโค้ดเดียวกัน (Bun `S3Client`) ต่างกันแค่ env
- **เหตุผล:** ผู้ใช้ยังไม่มี bucket/key ของ R2
- **ผล:** `packages/storage` ห้ามใช้ฟีเจอร์ที่มีเฉพาะ R2

## ADR-005 · 2026-12-10 · ไม่ใช้ MUI
- **ตัดสินใจ:** ใช้ shadcn/ui + Tailwind v4 อย่างเดียว ไม่ติดตั้ง Material-UI
- **เหตุผล:** Master Prompt ไม่ได้ระบุ MUI (ระบุแค่ในเอกสารเทคโนโลยีฝึกงาน) และถ้าใช้คู่กับ Tailwind/shadcn จะทำให้ style ชนกัน
- **ผล:** ถ้าพี่เลี้ยงต้องการ MUI ให้เพิ่ม ADR ใหม่

## ADR-006 · 2026-12-10 · Postgres host port 15432
- **ตัดสินใจ:** map เป็น `${POSTGRES_PORT:-15432}:5432`
- **เหตุผล:** Windows สงวน port 5323–5822 ไว้ (ดู techContext)

## ADR-007 · 2026-12-10 · ค่าเริ่มต้นสำหรับส่วนที่ Master Prompt ถูกตัด
- **บริบท:** ต้นฉบับจบกลางข้อ 10 ผู้ใช้สั่งให้วางแผนจากส่วนที่มี
- **ตัดสินใจ:** การทดสอบใช้ `bun test` (unit) + Playwright (E2E ต่อ Phase) · Security ใช้ rate limit ที่ login/checkout และ security headers · Deploy ใช้ Docker 3 image + GitHub Actions → GHCR → Coolify
- **ผล:** ถ้าผู้ใช้ส่งส่วนที่เหลือมา ให้เทียบกับ ADR นี้และแจ้งความต่าง

## ADR-008 · 2026-12-10 · RustFS แทน MinIO (แทน ADR-004 บางส่วน)
- **บริบท:** ตอนทำ Phase 0 พบว่า `minio/minio` และ `quay.io/minio/minio` pull ไม่ได้แล้ว เพราะ MinIO เลิกแจก image ของ community edition
- **ตัดสินใจ:** ตอน dev ใช้ `rustfs/rustfs:1.0.7` (Apache-2.0, ใช้ S3 API และ port 9000/9001 แบบเดียวกับ MinIO) ส่วน prod ยังเป็น R2
- **เหตุผล:** เจตนาของผู้ใช้คือ "มี S3 ในเครื่องแทน R2" ไม่ได้ผูกกับยี่ห้อ และโค้ดคุยผ่าน S3 API ล้วน จึงเปลี่ยนแค่ image
- **ผล:** สร้าง bucket และ CORS ด้วย `bun run storage:init` (`scripts/init-storage.ts`, ใช้ `@aws-sdk/client-s3`) เพราะ Bun S3Client สร้าง bucket ไม่ได้

## ADR-009 · 2026-12-10 · ปิดการตรวจภาษาจากเบราว์เซอร์
- **ตัดสินใจ:** next-intl ตั้ง `localeDetection: false` และ `localePrefix: "as-needed"` ทำให้ `/` เป็นไทยเสมอ และอังกฤษอยู่ที่ `/en`
- **เหตุผล:** โจทย์กำหนดให้ภาษาไทยเป็นค่าเริ่มต้น แต่ตอนทดสอบ เบราว์เซอร์ที่ตั้งเป็นอังกฤษถูก redirect ไป `/en` เอง

## ADR-010 · 2026-12-10 · Outbox + จุดเช็ค worker ผ่าน Redis
- **ตัดสินใจ:** API ไม่ add job เข้า BullMQ เอง แต่เขียนลง `outbox_events` (ผ่าน `enqueueOutbox` ใน `apps/api/src/lib/outbox.ts`) แล้ว dispatcher ใน worker ดึงด้วย `FOR UPDATE SKIP LOCKED` ส่งเข้า BullMQ โดยใช้ jobId = outbox id
  - การแมป event → queue/job/schema อยู่ที่ `OUTBOX_ROUTES` ใน `packages/queue`
  - `/api/health` นับ worker ที่ฟัง queue อยู่ผ่าน Redis (`getWorkersCount`) จึงรู้ได้ว่า worker process แยกยังมีชีวิต
- **เหตุผล:** งานต้องไม่หายเมื่อ transaction commit แล้วแต่ Redis ล่ม (master-prompt §10) และ dispatch ซ้ำแล้วต้องไม่เกิด job ซ้ำ

## ADR-011 · 2026-12-10 · Dockerfile เดียวสำหรับ api และ worker
- **ตัดสินใจ:** `apps/api/Dockerfile` รับ build arg `APP=api|worker` เพราะทั้งคู่เป็น Bun bundle ที่ build เหมือนกัน

## ADR-012 · 2026-12-10 · ค้นหาภาษาไทยด้วย ILIKE บน trigram index
- **บริบท:** ภาษาไทยไม่มีช่องว่างระหว่างคำ `tsvector` จึงตัดคำไม่ได้ ต้องหาแบบ substring ("ยืด" ต้องเจอ "เสื้อยืด")
- **Spike (Postgres 18, locale `en_US.utf8`):**
  - `show_trgm('เสื้อยืดคอกลม')` ได้ 14 trigram (pg_trgm นับอักษรไทยเป็นตัวอักษรของคำ)
  - ข้อมูล 5,000 แถว: `ILIKE '%เสื้อ%'` ใช้ Bitmap Index Scan บน GIN `gin_trgm_ops` ได้ 1.7 ms และ `'%หูฟัง%'` ได้ 0.85 ms
  - `word_similarity('เสื้อเชิ้ต', …)` จัดอันดับได้ถูก
- **ตัดสินใจ:**
  - คอลัมน์ `products.search_text` = title + brand + ทุก SKU + ชื่อหมวด (ไทย/อังกฤษ) แบบ lower-case NFC (`buildSearchText` ใน `packages/db/src/search.ts`) และ GIN `gin_trgm_ops`
  - ค้นหาแยกคำค้นด้วยช่องว่าง และทุกคำต้องเจอ (AND, `ILIKE '%term%'`) โดย escape `%` `_` `\`
  - จัดอันดับ: title ตรงทั้งหมด > title ขึ้นต้นด้วยคำค้น > title มีคำค้น > เจอแค่ใน field อื่น > `word_similarity` > ยอดขาย
  - API เป็นผู้คำนวณ `search_text` ตอนเขียนสินค้า (ไม่ใช้ trigger เพื่อให้ logic อยู่ใน api) และ Phase 5 (Seller Center) ต้องเรียก `buildSearchText` ทุกครั้งที่แก้สินค้า
- **ข้อจำกัด:** ไม่มีการตัดคำหรือคำพ้อง เช่น "ทีเชิ้ต" จะไม่เจอ "เสื้อยืด" และคำค้นที่สั้นกว่า 3 ตัวอักษรใช้ index ไม่ได้ (ยังถูกต้อง แต่เป็น scan)

## ADR-013 · 2026-12-10 · web เรียก API ด้วย fetch ที่มี type จาก contracts (ไม่ใช้ Eden Treaty)
- **ตัดสินใจ:** `apiGet<T>()` ใน `apps/web/src/lib/api.ts` โดย `T` มาจาก `@repo/contracts` (TypeBox `Static<>`) ซึ่งเป็น schema เดียวกับที่ API ใช้ validate response
- **เหตุผล:** Eden ต้องให้ web import type จาก source ของ api ซึ่งดึง Bun types, Drizzle และ env ของ api เข้ามาใน typecheck ของ Next ส่วน contracts เป็นแหล่งเดียวของ schema อยู่แล้ว
- **ผล:** แก้แทนที่ข้อความ "Eden Treaty" ใน roadmap/systemPatterns แล้ว ส่วน route ใหม่ต้องประกาศ request/response ใน contracts ก่อนเสมอ

## ADR-014 · 2026-12-10 · หน้า catalog render ต่อ request แต่ cache ข้อมูล
- **ตัดสินใจ:**
  - ทุกหน้าที่เรียก API จะเรียก `await connection()` ก่อน ทำให้ `next build` ไม่ต้องให้ API รันอยู่ (build ใน Docker ได้)
  - ข้อมูลใช้ data cache ของ fetch: home/PDP/category `revalidate: 60`, categories 300 และ search `no-store`
  - หน้า PDP และ category **ไม่มี `loading.tsx`** เพราะถ้า stream ก่อน status จะเป็น 200 แม้เรียก `notFound()` (ดู docs `loading.md#status-codes`) ส่วน `/search` มี skeleton เพราะไม่เคย 404
- **ยังไม่เปิด `cacheComponents`** (โปรเจกต์ใช้ caching model เดิมตั้งแต่ Phase 0) ถ้าจะเปิดต้องเขียน ADR ใหม่

## ADR-015 · 2026-12-10 · ปรับ roadmap ให้ครบตาม Master Prompt
- **บริบท:** ผู้ใช้ให้ตรวจ roadmap กับ Master Prompt หลังจบ Phase 1 แล้วพบจุดที่ไม่มี Phase รองรับหรืออยู่ผิดลำดับ
- **ตัดสินใจ (ผู้ใช้อนุมัติ):**
  - Phase 2 เพิ่ม หน้าช่วยเหลือ, เวลา UTC ของตาราง auth และ ER Diagram (`docs/er-diagram.md`)
  - Phase 3 เพิ่ม buy box (จำนวน + Add to Cart + Wishlist), cart badge และสรุปยอด
  - Phase 4 ย้าย `refunds` และ `audit_logs` มาไว้ที่นี่, เพิ่ม `shipping_methods` (เลือกต่อร้าน), movement ตั้งต้นของสต็อก, Buy Now และลิงก์ Orders
  - Phase 5 เพิ่ม จัดการข้อมูลร้าน และช่องใส่คูปองใน cart/checkout
  - Phase 6 เพิ่มหน้ายอดเงินของผู้ขาย · Phase 8 เพิ่มการทดสอบกับ R2 จริง
- **ผล:** ก่อนเริ่มแต่ละ Phase ให้ตรวจข้อใน Master Prompt ที่เกี่ยวข้องอีกครั้ง

## ADR-016 · 2026-12-10 · ต้องยืนยันอีเมลก่อน login
- **บริบท:** Master Prompt §5.6 ให้มียืนยันอีเมล และผู้ใช้เลือก "ต้องยืนยันก่อน login" ตอนวางแผน Phase 2
- **ตัดสินใจ:** Better Auth `requireEmailVerification` + `sendOnSignUp`/`sendOnSignIn` + `autoSignInAfterVerification` ลิงก์อายุ 1 ชม. (`LINK_TTL_SECONDS`) อีเมลส่งผ่าน outbox → worker (ไม่ส่งตรงจาก request) ภาษาตาม `user.locale` และ reset password ยกเลิกทุก session (`revokeSessionsOnPasswordReset`)
- **ผล:** สมัครแล้วยังไม่มี session จนกว่าจะกดลิงก์ test ที่ต้องการ user ที่ login แล้วใช้ `createVerifiedUser()` (E2E) หรืออ่านลิงก์จาก `outbox_events` (integration) ฟอร์ม sign-in ไม่ส่ง `callbackURL` เพราะ client ของ Better Auth จะ navigate ไปที่นั่นเองหลัง login

## ADR-017 · 2026-12-10 · ข้อมูลเขตปกครองไทยจาก kongvut/thai-province-data
- **บริบท:** ที่อยู่ต้องเลือกตำบล/อำเภอ/จังหวัดจากรายการ และเติมรหัสไปรษณีย์ให้ (ผู้ใช้เลือก)
- **ตัดสินใจ:** ใช้ `kongvut/thai-province-data` (MIT, ข้อมูลจากกรมการปกครอง/ไปรษณีย์ไทย) `formats/json` v3 commit `5c6c108` บีบเป็น `packages/db/src/geo/thai-geo.json` (~690 KB, 77/930/7,436) เก็บ license และวิธีอัปเดตใน `src/geo/README.md` นำเข้าแบบ upsert (`bun run db:seed:geo`, เรียกจาก `db:seed` ด้วย) ค้นหาด้วย ILIKE บน `search_text` + trigram (แนวเดียวกับ ADR-012)
- **ผล:** API ตรวจว่ารหัสไปรษณีย์ตรงกับตำบลเสมอ (422 `postal_code_mismatch`) ข้อมูลไม่อัปเดตเอง ถ้าเขตปกครองเปลี่ยนต้อง rebuild ตาม README

## ADR-018 · 2026-12-10 · สิทธิ์แบบ role → permission
- **ตัดสินใจ:** `packages/auth/src/permissions.ts` map role (customer/seller/admin) → permission (`account:manage`, `store:manage`, `catalog:manage`, `orders:read:any`, `users:manage`, `sellers:approve`, `settings:manage`, `queues:manage`) และ `can(user, permission)` คืน false เสมอเมื่อถูก ban role เก็บใน `user.role` ผ่าน plugin admin ของ Better Auth (`defaultRole: customer`)
- **ใช้:** route ใน Elysia ใส่ `{ auth: true }` (401) หรือ `{ permission: "…" }` (401/403) ทั้งสองตั้ง `cache-control: private, no-store` ห้ามเช็ค role ตรง ๆ ใน route ให้เพิ่ม permission ใน map แทน

## ADR-019 · 2026-12-10 · Header อ่าน session ฝั่ง client
- **บริบท:** ถ้า header อ่าน cookie ฝั่ง server ทุกหน้าจะกลายเป็น dynamic ต่อผู้ใช้ และ cache หน้า catalog (ADR-014) ไม่ได้
- **ตัดสินใจ:** `AccountMenu` ใช้ `useSession` ของ Better Auth ใน browser HTML ของหน้าสาธารณะเหมือนกันทุกคน ส่วนหน้า `/account/*` อ่าน session ฝั่ง server (`requireMe`) และ redirect ไป `/sign-in?next=…`
- **ผล:** ชื่อใน header ขึ้นหลัง hydrate เล็กน้อย (มี placeholder กันกระตุก) `proxy.ts` ใส่ `Cache-Control: private, no-store` ให้หน้า account/auth/cart/checkout (ตรวจแล้วใน production build; `next dev` เขียนทับเป็น `no-cache` เอง)

## ADR-020 · 2026-12-10 · เวลาใน DB เป็น UTC
- **บริบท:** Master Prompt ให้เก็บเวลาเป็น UTC แต่ Better Auth CLI generate คอลัมน์เป็น `timestamp` (ไม่มี tz) และไฟล์นั้นห้ามแก้มือ
- **ตัดสินใจ:** ตั้ง `TimeZone=UTC` ที่ connection ของ postgres-js (`packages/db/src/index.ts`) ตารางของเราเองใช้ `timestamptz` ผ่าน `schema/columns.ts` integration test เช็ค `current_setting('TimeZone')`
- **ผล:** ถ้ามี client อื่นต่อ DB (เช่น psql, BI) ต้องตั้ง UTC เองเวลาอ่านตาราง auth

## ADR-021 · 2026-12-10 · Rate limit ของ auth และ proxy ที่เชื่อถือ
- **ตัดสินใจ:** Better Auth `rateLimit` เปิดเสมอ เก็บใน DB (`rate_limit`, ใช้ได้หลาย instance) ใช้กฎตั้งต้น (sign-in/up 3 ครั้ง/10 วิ, reset/verify 3 ครั้ง/60 วิ ต่อ IP) IP มาจาก `x-forwarded-for` โดยอ่านจากขวาและข้าม proxy ใน `AUTH_TRUSTED_PROXIES` (CIDR; dev = loopback, Docker เพิ่ม `172.16.0.0/12`)
- **ผล:** production ต้องตั้ง `AUTH_TRUSTED_PROXIES` ให้ตรงกับ proxy จริง (Coolify/Traefik) ไม่งั้นทุกคนจะได้ IP เดียวกันแล้วโดน limit รวม test ใช้ IP สุ่มต่อ client

## ADR-022 · 2026-12-10 · ตะกร้า guest ใช้ token ใน cookie และ merge ใน hook ของ Better Auth
- **บริบท:** Master Prompt §5.4 ให้มี Guest/Member cart และ merge ตอน login โดยไม่ซ้ำ
- **ตัดสินใจ:**
  - guest ได้ cookie `mh.cart` (httpOnly, SameSite=Lax, 30 วัน) เป็น token สุ่ม 32 ไบต์ DB เก็บแค่ SHA-256 (`carts.guest_token_hash`) · user มีตะกร้าเดียว (`carts.user_id` unique)
  - `cart_items` unique `(cart_id, variant_id)` แล้วเพิ่มด้วย `INSERT … ON CONFLICT DO UPDATE` จึงกดพร้อมกันกี่ครั้งก็ได้แถวเดียว
  - merge ทำใน `createAuth({ onSessionCreated })` → Better Auth `hooks.after` (เช็ค `ctx.context.newSession`) ครอบทั้ง sign-in และ auto sign-in หลังยืนยันอีเมล · ใน transaction + `pg_advisory_xact_lock` ต่อ user · รวมจำนวนแล้วตัดที่ 10 (สต็อกตรวจตอนอ่าน) · ลบตะกร้า guest และ cookie · ถ้าล้มเหลว log ไว้และไม่ทำให้ login ล้ม
  - ตะกร้า guest ที่หมดอายุถูกลบโดย job `carts.cleanup` ในคิว `maintenance` (BullMQ job scheduler ทุกวัน 03:00 UTC)
- **ผล:** web ไม่ต้องเรียก merge เอง `CartProvider` แค่โหลดจำนวนใหม่เมื่อ user เปลี่ยน

## ADR-023 · 2026-12-10 · ราคาและสต็อกในตะกร้าคำนวณใหม่ทุกครั้งที่อ่าน
- **ตัดสินใจ:** ตะกร้าเก็บแค่ variant, จำนวน และ `price_seen_amount` (ราคาที่ผู้ใช้เห็นล่าสุด) ทุก GET อ่านราคา/flash deal/สต็อกปัจจุบัน แล้ว `lineState()` บอกสถานะ `ok | insufficient | out_of_stock | unavailable` (ไม่แก้จำนวนในตะกร้าเอง แต่ยอดนับแค่ที่ซื้อได้) ราคาที่ต่างจาก `price_seen` แสดง "ราคาเปลี่ยนจาก X เป็น Y" จนกว่าผู้ใช้กดรับทราบ (`POST /api/cart/acknowledge`)
- **จำนวนต่อรายการ:** ไม่เกิน 10 และไม่เกินสต็อก (ผู้ใช้เลือก) DB check 1–10 เป็นตัวกันสุดท้าย `MAX_CART_LINE_QUANTITY` (contracts) ต้องเท่ากับ `MAX_LINE_QUANTITY` (db) มี unit test คุม
- **ผล:** Phase 4 checkout ต้องปฏิเสธตะกร้าที่ยังมีราคาไม่ได้รับทราบหรือมีรายการที่ซื้อไม่ได้ และจองสต็อกจริงตอนนั้น (Phase 3 ไม่จอง)

## ADR-024 · 2026-12-10 · รวมการคำนวณเงินไว้ที่ `apps/api/src/modules/pricing`
- **ตัดสินใจ:** ย้าย `effectivePrice()` จาก catalog มาไว้ที่ pricing พร้อม `lineState`, `cappedQuantity`, `cartSummary` (pure, integer สตางค์) catalog/cart/wishlist import จากที่นี่ที่เดียว ส่วนลดในสรุปยอด = ราคาปกติ − ราคา flash deal ส่วน compare-at ("ราคาเดิม") เป็นแค่การแสดงผล ไม่นับเป็นส่วนลด
- **ผล:** Phase 4/5 (ค่าส่ง, คูปอง, VAT, การเกลี่ยส่วนลด) เพิ่มต่อในโมดูลนี้

## ADR-025 · 2026-12-10 · จองสต็อกตอนกด "สั่งซื้อ" และนโยบายเมื่อจ่ายหลังหมดเวลา
- **บริบท:** Master Prompt §10 ให้จอง/ปลดจองได้ถูกต้อง กัน oversell และรองรับ provider ที่ส่งผลช้า ผู้ใช้เลือก (2026-12-10) ให้จองตอนกดสั่งซื้อ ไม่ใช่ตอนเปิดหน้า checkout
- **ตัดสินใจ:**
  - หน้า checkout แค่ quote · `POST /api/orders` สร้าง order `pending_payment` และจองทุก variant ใน transaction เดียว (เรียงตาม variant id กัน deadlock) ด้วย conditional update `on_hand - reserved >= q` ขาดตัวเดียว → rollback ทั้งหมด 409 `out_of_stock` · reservation TTL **15 นาที** (`RESERVATION_MINUTES`)
  - job `reservations.release` (ทุก 1 นาที) ปลดการจองของ order ที่ยัง `pending_payment` และเลยเวลา (`FOR UPDATE OF o SKIP LOCKED`, ทีละ 100) **แต่ไม่ยกเลิก order** หน้า mock จะไม่ให้จ่ายแล้ว
  - ถ้า webhook สำเร็จมาหลังปลดแล้ว `commitSale` ลองตัดจากของที่ว่างใหม่ทั้งออเดอร์ (savepoint) ได้ครบ = `paid` · ไม่ครบ = refund อัตโนมัติ (refund `succeeded`, payment `refunded`) + order `cancelled` (`out_of_stock_after_payment`) + `audit_logs` `payment.auto_refund` + อีเมลแจ้ง
  - job `orders.expire` (ทุก 15 นาที) ยกเลิก order ที่เลยเวลาจ่ายเกิน **1 ชั่วโมง** (`ORDER_GRACE_MINUTES`, เผื่อ webhook ที่ช้า) เป็น `payment_timeout` และ payment `failed`
  - จ่ายไม่สำเร็จ → ปลดจองทันที, order `cancelled` (`payment_failed`) ของในตะกร้ายังอยู่ · จ่ายสำเร็จ → ลบเฉพาะ variant ที่ซื้อออกจากตะกร้า (source `cart`)
- **ผล:** สต็อกไม่ติดลบแม้มีคนซื้อพร้อมกัน (integration: 20 คนแย่ง 5 ชิ้นได้ order 5 ใบพอดี) แต่ลูกค้าที่จ่ายช้ามากอาจได้เงินคืนแทนของ

## ADR-026 · 2026-12-10 · ค่าส่งต่อร้าน, VAT รวมในราคา และการปัดเศษ
- **ตัดสินใจ:**
  - ค่าส่งต่อร้าน (seller order) จาก `shipping_methods`: ค่ากลาง (`store_id` null) ธรรมดา ฿40 ฟรีเมื่อยอดสินค้าของร้านนั้น**หลังหักส่วนลด**ถึง ฿500 · ด่วน ฿80 ไม่มีส่งฟรี ร้านมีแถวของตัวเองที่ `code` เดียวกันได้ (ทับค่ากลาง) Phase 7 จะมีหน้าแก้
  - VAT 7% รวมในราคาแล้ว คำนวณต่อร้านจากยอดรวม (สินค้า + ค่าส่ง): `vat = round_half_up(gross × 7 / 107)` = `floor((14·gross + 107) / 214)` ด้วย integer ล้วน แล้ว `allocate()` เกลี่ยลงแต่ละรายการและค่าส่งตามสัดส่วน (half-up, เศษให้รายการสุดท้าย) · VAT ของ order = ผลรวม VAT ของร้าน
  - `quoteOrder()` ใน `modules/pricing` (pure, unit test) ใช้ทั้งหน้า checkout และตอนสร้าง order จึงได้ยอดเดียวกัน
- **ผล:** ผลรวม VAT ต่อรายการเท่ากับ VAT ของร้านทุกสตางค์ คูปอง (Phase 5) จะแทรกหลังส่วนลดสินค้าและก่อนค่าส่ง

## ADR-027 · 2026-12-10 · Mock payment gateway, webhook ผ่าน worker และ signature
- **ตัดสินใจ:**
  - `PaymentProvider` (`modules/payments/provider.ts`): `createPayment`, `payUrl`, `parseWebhook`, `refund` · เลือกด้วย env `PAYMENT_PROVIDER` (ตอนนี้มี `mock` ตัวเดียว)
  - หน้า `/pay/mock/[ref]` เล่นบทหน้าของ provider (ต้อง login และเป็นเจ้าของ order) มีป้าย "ระบบจำลอง" ปุ่มสำเร็จ/ไม่สำเร็จเรียก `POST /api/payments/mock/:ref/complete` ซึ่งแค่ใส่ outbox `payment.mock_webhook` แล้ว worker (คิว `payments`) ยิง `POST /api/payments/webhook/mock` จริง ถ้าไม่ได้ 2xx BullMQ retry
  - signature: `x-mock-signature: t=<unix>,v1=<hex HMAC-SHA256(MOCK_PAYMENT_SECRET, "<t>.<raw body>")>` ตรวจด้วย `timingSafeEqual` และเวลาไม่เกิน 300 วินาที (ผิด → 401) โค้ดอยู่ใน `packages/queue/src/webhook-signature.ts` ใช้ร่วม api/worker
  - `payment_events.provider_event_id` unique → event ซ้ำตอบ `duplicate` ไม่ทำซ้ำ · ยอดเงินไม่ตรง → บันทึก audit แล้วไม่เปลี่ยนสถานะ
  - mock สร้าง payment ใน transaction เดียวกับ order ได้เพราะไม่มีการเรียกออกเครือข่าย provider จริงต้องสร้าง order ก่อน แล้วเรียก provider นอก transaction (หรือผ่าน outbox) และเก็บ `provider_ref` ทีหลัง
- **ผล:** flow เหมือน provider จริง (redirect → webhook แบบ async) หน้า order ใช้ `OrderRefresher` refresh ทุก 1.5 วิ จนสถานะเปลี่ยน

## ADR-028 · 2026-12-10 · Idempotency key สำหรับการสร้าง order
- **ตัดสินใจ:** `POST /api/orders` ต้องมี header `Idempotency-Key` (`^[A-Za-z0-9_-]{8,128}$`, ไม่มี → 400) ตาราง `idempotency_keys` unique `(user_id, scope, key)` เก็บ SHA-256 ของ body
  - claim ด้วย insert นอก transaction ของงาน แล้วเก็บ response ใน transaction เดียวกับงาน · งานล้มเหลว → ลบแถว key ให้ลองใหม่ได้
  - key เดิม body เดิม → ตอบ response เดิม · body ต่าง → 422 · ยังทำอยู่ → 409 `request_in_progress`
  - web สร้าง key ครั้งเดียวต่อการเปิดหน้า checkout (`useState(() => crypto.randomUUID())`) และปิดปุ่มระหว่างส่ง · มี rate limit 5 order/นาที/user (429)
- **ผล:** ดับเบิลคลิกหรือ retry ได้ order เดียว (integration + E2E) helper `idempotent()` ใน `apps/api/src/lib/idempotency.ts` ใช้กับ route อื่นได้

## ADR-029 · 2026-12-10 · Buy Now ใช้ checkout session แทนการแตะตะกร้า
- **ตัดสินใจ:** `checkout_sessions` มี `source` = `cart` | `buy_now` (+ `buy_now_variant_id`/`quantity`), ที่อยู่ และวิธีส่งต่อร้าน (jsonb) อายุ 1 ชม. · `POST /api/checkout/sessions` สร้าง, `GET` quote ใหม่ทุกครั้งพร้อม `blockers` (`empty`, `no_address`, `price_changed`, `stock`), `PATCH` เปลี่ยนที่อยู่/วิธีส่ง · สร้าง order แล้ว session เป็น `completed` (เปิดอีกได้ 409 → หน้า "ปิดแล้ว")
- web ไม่เช็ค session เอง: เรียก API แล้ว 401 จึงพาไป sign-in (`useStartCheckout`)
- **ผล:** Buy Now ไม่เปลี่ยนตะกร้า และตะกร้าที่ราคาเปลี่ยนยังไม่รับทราบหรือของไม่พอ สั่งไม่ได้จนกว่าแก้ในตะกร้า

## ADR-030 · 2026-12-10 · Primitive สต็อกอยู่ใน `@repo/db` ให้ api และ worker ใช้ร่วม
- **บริบท:** กฎ "business logic และ DB write อยู่ใน apps/api" แต่ job ตามเวลา (ปลดจอง, หมดเวลาจ่าย) รันใน worker
- **ตัดสินใจ:** `reserve`, `release`, `commitSale` อยู่ใน `packages/db/src/stock.ts` (export เป็น `stock`) เขียน `inventory_movements` ทุกครั้ง · worker เรียกเฉพาะ primitive เหล่านี้และ SQL ที่มีเงื่อนไขสถานะ (`where status = 'pending_payment' and payment_expires_at < now()`) จึงไม่ชนกับ webhook ที่ lock แถวเดียวกัน ส่วนการตัดสินใจทางธุรกิจอื่นยังอยู่ใน api
- **ผล:** ตรวจได้ด้วย SQL ว่าผลรวม movements = inventory (ใช้ใน integration และหลัง E2E) · raw SQL ใน primitive ต้องส่งเวลาเป็น `toISOString()` + `::timestamptz` และรันทีละ statement (techContext)

## ADR-031 · 2026-12-11 · เปิดร้านผ่านคำขอที่ admin อนุมัติ และ role อ่านจาก DB ทุก request
- **บริบท:** Master Prompt §6 ให้ผู้ใช้สมัครเป็นผู้ขายแล้วรอ admin อนุมัติ ร้านใน seed ไม่มีเจ้าของ
- **ตัดสินใจ:** ตาราง `seller_applications` (partial unique: คำขอ `pending` ได้ 1 ใบต่อคน และ slug ที่รออยู่ห้ามซ้ำ) · อนุมัติใน transaction เดียว: lock คำขอ → สร้าง `stores` + `store_members` (`owner`) → `user.role = 'seller'` (admin คงเป็น admin) → audit → อีเมลผ่าน outbox · ปฏิเสธต้องมีเหตุผลและยื่นใหม่ได้ · ร้านของผู้ขายหาจาก `store_members` (ตอนนี้ 1 คน 1 ร้าน, unique `user_id`) ไม่ใช่ `stores.owner_user_id`
- **ผล:** role อ่านจาก DB ทุก request (ไม่มี cookie cache) จึงเข้า Seller Center ได้ทันทีหลังอนุมัติ · admin คนแรกตั้งด้วย `bun run user:role <email> admin` (เขียน audit) · ร้าน `suspended` ดูได้แต่แก้ไม่ได้ (403 `store_suspended`)

## ADR-032 · 2026-12-11 · สินค้าขายได้ทันทีเมื่อผู้ขายกดเผยแพร่
- **บริบท:** ผู้ใช้เลือก (2026-12-10) ไม่ต้องรอ admin ตรวจสินค้าทุกชิ้น
- **ตัดสินใจ:** สินค้าใหม่เป็น `draft` · `publish` ตรวจ `publishIssues` (มี variant ที่เปิดขาย ≥ 1, รูปที่ไม่ `failed` ≥ 1, ร้าน `active`) แล้วเป็น `active` · `unpublish` → `draft` · ลบ = `archived` (กู้คืนเป็น draft ได้) · variant ไม่ลบจริง ใช้ `is_active=false` เพราะ movement/ออเดอร์อ้างถึง · สินค้าที่วางขายต้องเหลือ variant เปิดขายและรูปอย่างน้อย 1
- **ผล:** admin ระงับหรือตรวจย้อนหลังใน Phase 7 (สถานะ `pending_review`/`rejected` มีใน schema แล้วแต่ยังไม่ใช้) · หน้าสินค้า cache 60 วิ (ADR-014) จึงอาจเห็นค่าเก่าได้ไม่เกิน 1 นาที

## ADR-033 · 2026-12-11 · รูปผู้ขาย: presigned PUT, worker ทำ thumbnail, ไม่ผ่าน optimizer ของ Next
- **บริบท:** ผู้ขายอัปโหลดรูปเอง ต้องไม่ผ่าน API (ไฟล์ใหญ่) และต้องมีรูปย่อสำหรับการ์ด
- **ตัดสินใจ:** `POST /api/seller/uploads/presign` ออก key ใต้ prefix ของร้าน (`public/stores/<id>/products|logo`, CSV ที่ `private/imports/<id>`) · หลัง PUT ผู้ขายส่ง key ให้ API ซึ่งตรวจ prefix (403 `foreign_key`), stat ขนาด/ชนิดจริง แล้วบันทึก `media_assets` (`pending`) + outbox `media.process` · worker คิว `media` ใช้ sharp อ่านขนาดและเขียน `<key>.thumb.webp` (ใส่ได้ใน 400×400) → `ready` · ไฟล์ที่อ่านไม่ได้ → `failed` ไม่ retry และไม่นับตอนเผยแพร่ · ลบรูปลบไฟล์ผ่าน outbox `media.delete` · การ์ด/ตะกร้า/wishlist ใช้ thumb เมื่อมี
- **ผล:** `ProductImage` ใช้ `unoptimized` เสมอ: worker ทำรูปย่อแล้ว และใน Docker optimizer ของ Next ใน container ไปที่ `localhost:9000` ที่เบราว์เซอร์ใช้ไม่ได้ · PDP ยังแสดงรูปต้นฉบับ (≤ 5 MB) · worker bundle ใช้ `--external sharp` และ Docker runner ติดตั้ง sharp ให้ platform นั้น

## ADR-034 · 2026-12-11 · นำเข้า CSV: worker เรียก internal endpoint ของ API ที่เซ็น HMAC
- **บริบท:** นำเข้าเป็นงานยาวต้องอยู่นอก request แต่การเขียน catalog เป็น business logic ที่ต้องอยู่ใน apps/api
- **ตัดสินใจ:** `POST /api/seller/imports` สร้าง `product_imports` (`queued`) + outbox `catalog.import` → worker คิว `imports` POST ไป `/api/internal/jobs/catalog-import` เซ็นด้วย `INTERNAL_JOB_SECRET` (รูปแบบเดียวกับ webhook ADR-027) → API claim (`queued|processing` → `processing`) ตรวจทุกแถวด้วย `planImport()` (pure, unit test) แล้วเขียนทีละสินค้าใน transaction และทีละ variant ใน savepoint · แถวเสียเป็น error `{row, column, message}` ไม่ทำให้ทั้งไฟล์ล้ม · สต็อกตั้งผ่าน `stock.adjust` reason `import` · ไฟล์ทั้งไฟล์ใช้ไม่ได้ (ไม่มีคอลัมน์, ว่าง, > 1,000 แถว, ไม่ใช่ UTF-8) → `failed` + `failure_reason`
- **ผล:** เรียกซ้ำได้: งานที่เสร็จแล้วคืนสถานะเดิม งานที่ค้างครึ่งทางรันใหม่จะอัปเดตสิ่งที่สร้างไปแล้ว · handle = slug สินค้า, SKU ของร้านอื่นหรือของสินค้าอื่นในร้านเดียวกันเป็น error · รายงาน `errors.csv` กันสูตร spreadsheet (CSV injection)

## ADR-035 · 2026-12-11 · `stock.adjust` สำหรับการปรับสต็อกโดยผู้ขายและการนำเข้า
- **บริบท:** ผู้ขายตั้ง/เพิ่ม/ลดสต็อกเอง ต้องไม่ต่ำกว่าที่ลูกค้าจองไว้ และต้องมี movement ทุกครั้ง (กฎ Stock)
- **ตัดสินใจ:** `stock.adjust(ex, variantId, {set}|{add}, "adjust"|"import", note)` ใน `@repo/db` (ADR-030) lock แถว inventory `for update` แล้วคืน `{ok:false, reason: not_found|negative|below_reserved}` หรือเขียน `on_hand` + movement ที่มี note · delta 0 ไม่เขียนอะไร
- **ผล:** API แปลง `below_reserved`/`negative` เป็น 409 และเขียน audit `stock.adjust` · variant ใหม่เริ่มที่ on_hand 0 แล้วตั้งสต็อกเริ่มต้นผ่าน `adjust` ผลรวม movements จึงเท่ากับ inventory เสมอ

## ADR-036 · 2026-12-11 · คูปองร้านในลำดับการคำนวณเงิน และการเกลี่ยลงรายการ
- **บริบท:** ผู้ใช้เลือก (2026-12-10/11) คูปอง 1 โค้ดต่อร้านต่อออเดอร์ ใส่ได้ทั้งในตะกร้าและ checkout แบบครบชุด (ลด % มีเพดาน หรือลดเป็นบาท + ขั้นต่ำ + ช่วงวัน + สิทธิ์รวม + สิทธิ์ต่อคน)
- **ตัดสินใจ:** `couponDiscount(rule, items)` (pure) คิดจากยอดสินค้าของร้าน **หลัง** flash deal · ยอดไม่ถึงขั้นต่ำ → `{reason: "min_spend", shortBy}` · percent = half-up ของ items × pct / 100 แล้วตัดที่เพดาน · ไม่เกินยอดสินค้า · ลำดับ (ต่อจาก ADR-026): ราคา × จำนวน → flash deal → **คูปองร้าน** → ค่าส่ง (ส่งฟรีเทียบยอดหลังหักคูปอง) → VAT รวมในราคา · คูปองเกลี่ยลงรายการด้วย `allocate()` ตาม `lineTotal` (`order_items.coupon_amount`) · VAT เกลี่ยตาม `lineTotal − couponShare` + ค่าส่ง · `seller_orders.discount_amount` = flash deal + คูปอง จึงผ่าน `orders_total_chk` เดิม
- **ผล:** คูปองทำให้หลุดเกณฑ์ส่งฟรีได้ (ตั้งใจ ตรงกับยอดที่ลูกค้าจ่ายจริง) · โค้ดที่ใช้ไม่ได้ไม่หายเงียบ: ตะกร้าแสดงเหตุผล, checkout เป็น blocker `coupon_invalid` · โค้ดผิดตอนพิมพ์ (ไม่พบ/ปิด/หมดอายุ/ยังไม่เริ่ม/ครบ) ตอบ 422 `coupon_rejected` พร้อม `reason` แต่ `min_spend` เก็บไว้แล้วบอกยอดที่ขาด

## ADR-037 · 2026-12-11 · จอง/ใช้/ปลดคูปองตามวงจรของออเดอร์
- **บริบท:** สิทธิ์รวมและสิทธิ์ต่อคนต้องไม่เกินแม้สั่งพร้อมกัน และออเดอร์ที่ไม่ได้จ่ายต้องคืนสิทธิ์
- **ตัดสินใจ:** `couponUses` ใน `@repo/db` (แบบเดียวกับ `stock`, ADR-030): `hold` ใน transaction ของ placeOrder = conditional update `used_count + 1 … and (usage_limit is null or used_count < usage_limit)` (ล็อกแถวคูปอง) แล้วนับ `reserved`+`redeemed` ของ user เทียบ `per_user_limit` → แทรก `coupon_redemptions` (`reserved`) · ไม่ผ่าน → 409 `coupon_unavailable`/`coupon_per_user_limit` และทั้ง transaction (รวมการจองสต็อก) ย้อนกลับ · `redeem` ตอนชำระสำเร็จใน `settle()` · `release` (ลด `used_count`) ทุกทางที่ออเดอร์ถูกยกเลิก: จ่ายไม่ผ่าน, refund อัตโนมัติเพราะของหมด, worker `orders.expire`
- **ผล:** ตรวจได้ด้วย SQL `used_count` = จำนวน redemption ที่ `reserved`+`redeemed` · คูปองที่ถูกใช้แล้วแก้มูลค่า/ขั้นต่ำไม่ได้ (409 `coupon_in_use`) แก้ได้แค่วันที่/สิทธิ์ (≥ ที่ใช้ไป) และเปิด/ปิด · ไม่มีลบจริง · E2E teardown คืนสิทธิ์ของออเดอร์ที่ลบ

## ADR-038 · 2026-12-11 · 1 seller order = 1 shipment และปิดการส่งอัตโนมัติ 7 วัน
- **บริบท:** Master Prompt §6/§5.6 ให้ผู้ขายจัดเตรียมและใส่เลขพัสดุ ผู้ใช้เลือก (2026-12-11) "ส่งถึงแล้ว" = ลูกค้ากดรับ หรือปิดเองหลังส่ง 7 วัน · ยังไม่มี API ขนส่งจริง
- **ตัดสินใจ:** `unfulfilled → packed → shipped → delivered` ผ่าน `assertTransition("fulfillment")` + lock แถว + `audit()` (`fulfillment.pack/ship/deliver`) กดซ้ำ/ข้ามขั้น 409 `wrong_state` · pack แรกเปลี่ยนออเดอร์ `paid → processing` · ship สร้าง `shipments` + `shipment_items` ทุกรายการ + outbox อีเมลถึงลูกค้า (carrier, เลขพัสดุ, ลิงก์ติดตาม `trackingUrl()`) · ลูกค้ากด `POST /api/orders/:id/seller-orders/:soId/received` (`delivered_by=customer`) · worker cron `shipments.auto_deliver` (`17 * * * *`) เรียก `POST /api/internal/jobs/auto-deliver` ที่เซ็น HMAC (แบบ ADR-034) ปิด shipment ที่ส่งเกิน `AUTO_DELIVER_DAYS = 7` ทีละ batch (`delivered_by=auto`) · ออเดอร์ `processing → completed` เมื่อ seller order ทุกร้าน `delivered`
- **ผล:** แยกส่งหลายพัสดุต่อร้านยังทำไม่ได้ (`shipment_items` เตรียมไว้แล้ว) · แก้เลขพัสดุหลังส่งไม่ได้ · URL ติดตามของแต่ละขนส่งเป็นรูปแบบที่ยังไม่ได้ยืนยันกับผู้ให้บริการ (`other` ไม่มีลิงก์) · ยกเลิก/คืนของเป็นงาน Phase 6

## ADR-039 · 2026-12-11 · แจ้งเตือนในแอปทุกเรื่อง + อีเมลเฉพาะออเดอร์ใหม่
- **บริบท:** ผู้ใช้เลือก (2026-12-11) กระดิ่งในแอปทุกเรื่อง อีเมลเฉพาะออเดอร์ใหม่
- **ตัดสินใจ:** ตาราง `notifications` ต่อ user (ไม่ใช่ต่อร้าน) · `notifyNewOrder` ใน `settle()` ตอนชำระสำเร็จ: ทุกสมาชิกของทุกร้านในออเดอร์ได้ `order.new` + อีเมลผ่าน outbox · `lowStockCheck(tx, variantIds)` หลังขาย (`settle`), ผู้ขายปรับสต็อกลด และนำเข้า CSV: INSERT…SELECT เดียว แจ้ง `stock.low` ให้สมาชิกที่ยังไม่มีแจ้งเตือน `stock.low` ที่ยังไม่อ่านของ variant นั้น (กันซ้ำต่อคน) เมื่อ `available ≤ low_stock_threshold` · API `GET /api/notifications`, `/unread-count`, `POST /read {ids}|{all}` อ่าน/แก้ได้เฉพาะของตัวเอง
- **ผล:** กระดิ่งใน nav ของ Seller Center อ่านจำนวนใหม่ทุกครั้งที่เปลี่ยนหน้า (ไม่มี push/polling) · ลูกค้ายังไม่มีกระดิ่ง (ใช้อีเมลยืนยัน/ส่งของ)

## ADR-040 · 2026-12-11 · ค่าธรรมเนียมแพลตฟอร์มแบบ snapshot และวิธีคิดยอดคืนเงิน
- **บริบท:** ผู้ใช้เลือก (2026-12-11) ค่าธรรมเนียม % เดียวทั้งแพลตฟอร์มของยอดสินค้าหลังส่วนลด/คูปอง ไม่คิดจากค่าส่ง และคืนค่าธรรมเนียมตามสัดส่วนเมื่อคืนเงิน
- **ตัดสินใจ:** `COMMISSION_RATE_BPS` (ค่าเริ่มต้น 500 = 5%) ใน config · `placeOrder` บันทึก `seller_orders.commission_bps` และ `commission_amount = commission(subtotal − discount, bps)` (half-up) เปลี่ยนอัตราภายหลังไม่กระทบออเดอร์เก่า · ยอดคืนต่อรายการ `returnLineAmount()` = (`lineTotal − couponShare`) × qty/qtyซื้อ ปัด half-up และชิ้นสุดท้ายรับเศษ ทำให้คืนครบทุกชิ้น = ยอดที่จ่ายจริงของรายการพอดี · ค่าธรรมเนียมคืน `commissionReversal()` ตามสัดส่วนยอดสินค้าที่คืนสะสม และไม่เกินที่เหลือ (คืนสินค้าครบ = คืนค่าธรรมเนียมทั้งหมด) · ยกเลิกทั้งร้านคืนเต็มยอดร้านรวมค่าส่ง ส่วนคืนสินค้าไม่คืนค่าส่ง
- **ผล:** ยังไม่มีหน้าตั้งค่าอัตรา (แก้ผ่าน env) · VAT ของยอดคืนไม่แยกบันทึก (ใบกำกับภาษีเป็นงานภายหลัง)

## ADR-041 · 2026-12-11 · Ledger ผู้ขายแบบ append-only 2 ถัง และช่วงรอ 7 วัน
- **บริบท:** Master Prompt §6 ต้องตรวจย้อนหลังได้ แยกยอดขาย/ค่าธรรมเนียม/Refund/ยอดจ่ายออก และห้ามจำลองว่าโอนเงินจริง · ผู้ใช้เลือกให้ยอด "รอดำเนินการ" จนพ้นช่วงคืนสินค้า
- **ตัดสินใจ:** `seller_ledger_entries` เพิ่มได้อย่างเดียว (ไม่มี `updated_at`) `amount` มีเครื่องหมาย ถัง `pending`/`available` · ชำระสำเร็จ (`settle`) → `sale` (+ยอดร้าน) และ `commission` (−) ใน `pending` · คืนเงินทุกทางผ่าน `refundSellerOrder()` (`modules/refunds`) → `refund` (−) + `commission_reversal` (+) ในถังตาม `released_at` · worker cron `ledger.release` (`37 * * * *`) เรียก `POST /api/internal/jobs/ledger-release` ที่เซ็น HMAC ปล่อย seller order ที่ `delivered_at + 7 วัน ≤ now` และไม่มีคำขอคืนค้าง (ตรวจซ้ำใต้ row lock) → `release` 2 แถว (pending −สุทธิ, available +สุทธิ) + `released_at` · unique `(seller_order_id, type, bucket)` ของ sale/commission/release และ `(refund_id, type)` กันเขียนซ้ำ
- **ผล:** ยอดคงเหลือ = `sum(amount) group by bucket` · ไม่มีปุ่มโอน `payout` จะบันทึกโดย admin ใน Phase 7 · ไม่ backfill ledger ของออเดอร์ dev ที่จ่ายก่อน migration 0012

## ADR-042 · 2026-12-11 · ยกเลิกหลังชำระเงินทีละร้าน
- **บริบท:** ผู้ใช้เลือกให้ลูกค้ายกเลิกเองได้ก่อนร้านแพ็ก (ทีละร้าน) และคืนเงินทันที ผู้ขายยกเลิกได้ก่อนส่งโดยต้องมีเหตุผล
- **ตัดสินใจ:** `cancelSellerOrder()` (`modules/orders/cancel.ts`) ใน transaction เดียวที่ lock seller order: fulfillment → `cancelled` (+ `cancelled_by`, `cancel_reason`) → `stock.restock(…, "cancel")` → `couponUses.releaseSellerOrder` → ลด `sold_count` → `refundSellerOrder` เต็มยอดร้าน → `refreshOrderStatus` (ทุกร้านยกเลิก → ออเดอร์ `cancelled` เหตุผล `cancelled_after_payment` · ที่เหลือส่งถึงครบ → `completed`) → แจ้งเตือนร้าน `order.cancelled` (เมื่อลูกค้ายกเลิก) + อีเมลลูกค้า · ลูกค้า `unfulfilled` เท่านั้น ผู้ขาย `unfulfilled|packed` ผิดสถานะ 409 `wrong_state` · payment `succeeded → partially_refunded → refunded`
- **ผล:** รายการผู้ขายกรองออเดอร์ที่ "เคยจ่าย" ด้วย `paid_at is not null` (แท็บ "ยกเลิก") · `lock()` หาเจอออเดอร์ `cancelled` เฉพาะส่วนที่ยกเลิกแล้ว (กดซ้ำได้ 409)

## ADR-043 · 2026-12-11 · วงจรคืนสินค้า: ผู้ขายอนุมัติ + ส่งของกลับ
- **บริบท:** ผู้ใช้เลือก (2026-12-11) ผู้ขายอนุมัติ ลูกค้าส่งของกลับพร้อมเลขพัสดุ ผู้ขายกดได้รับแล้วคืนเงิน ขอได้ภายใน 7 วันหลังได้รับ
- **ตัดสินใจ:** `returns` + `return_items` · state machine `requested → approved|rejected|cancelled`, `approved → shipped_back|cancelled`, `shipped_back → received → refunded` · คำขอเปิดได้ 1 ใบต่อ seller order (partial unique) จำนวนรวมที่คืน ≤ ที่ซื้อ (ตรวจใน tx) ยอดคืนคำนวณตอนขอ (ADR-040) · เลยช่วง 409 `return_window_closed` (`RETURN_WINDOW_DAYS = 7` ใน contracts) · รับของ: เลือกคืนสต็อก (`stock.restock(…, "return")`) → ลด `sold_count` → `refundSellerOrder` → `refunded` · แจ้งเตือนร้าน `return.requested`/`return.shipped_back` · อีเมลลูกค้าเมื่ออนุมัติ/ปฏิเสธ/คืนเงิน · คำขอค้างทำให้ ledger ยังไม่ release
- **ผล:** ยังไม่มีแนบรูป ข้อพิพาท หรือการจัดการคำขอที่ร้านไม่ตอบ (Phase 7 admin) · คูปองไม่คืนสิทธิ์เมื่อคืนสินค้า

## ADR-044 · 2026-12-11 · รีวิวจากผู้ซื้อจริง และคะแนนคำนวณใหม่ทุกครั้ง
- **บริบท:** Master Prompt §5.3/§5.6 รีวิวจากผู้ซื้อจริงของสินค้าที่ซื้อแล้ว
- **ตัดสินใจ:** `reviews.order_item_id` unique (1 รีวิวต่อรายการที่ได้รับ) เขียนได้เมื่อ seller order `delivered` และเป็นของผู้ซื้อ แก้ไขได้ · ทุกการเขียนคำนวณ `products.rating_avg` (×100) / `rating_count` ใหม่จากรีวิว `visible` ใน tx เดียวกัน (ไม่สะสมทีละขั้น) · ผู้ขายตอบได้ครั้งเดียว · หน้าสาธารณะแสดงชื่อ + อักษรแรกของนามสกุล และ badge "ผู้ซื้อจริง" · PDP อ่านรีวิวแบบไม่ cache (ผู้เขียนเห็นทันที) และ structured data ใส่ `aggregateRating` เฉพาะเมื่อมีรีวิว
- **ผล:** ยังไม่มีรูปในรีวิว · ซ่อนรีวิว (`hidden`) เป็นงาน admin Phase 7

## ADR-045 · 2026-12-11 · ตรวจสินค้าก่อนขึ้นร้าน
- **บริบท:** ผู้ใช้เลือก (2026-12-11) ให้ admin ตรวจสินค้าก่อนขึ้นหน้าร้าน แทนการเผยแพร่ทันทีของ Phase 5A
- **ตัดสินใจ:** state machine `product` ใน `orders/state.ts`: `draft → pending_review|archived` · `pending_review → active|rejected|draft|archived` · `active → rejected|draft|archived` · `rejected → pending_review|archived` · `archived → draft` · ผู้ขาย `POST /api/seller/products/:id/submit` (ตรวจ `publishIssues` เดิม, ตั้ง `submitted_at`, ล้าง `reject_reason`/`reviewed_*`) และถอนการส่งตรวจด้วย `/unpublish` (→ draft) · admin `POST /api/admin/products/:id/approve|reject {reason}` lock แถวแล้ว `assertTransition` (409 `already_decided`/`invalid_transition`) อนุมัติต้องผ่านการตรวจซ้ำว่าร้าน active และมีตัวเลือก+รูป (409 `not_publishable`) · `reject` จาก `active` = ระงับการขาย (`product.take_down`) · check `products_reject_chk` บังคับเหตุผลเมื่อ `rejected` · แจ้งร้าน `product.approved|rejected` · สินค้า active เดิม (seed) ไม่ต้องตรวจซ้ำ
- **ผล:** ผู้ขายแก้สินค้าที่ขายอยู่ได้โดยไม่ต้องตรวจใหม่ (admin ระงับได้ทุกเมื่อ) · CSV import ยังสร้าง draft · E2E ที่ขายสินค้าต้องผ่าน `submitAndApprove()`

## ADR-046 · 2026-12-11 · ระงับร้านและระงับผู้ใช้
- **บริบท:** Master Prompt §7 ให้ admin ดูแลผู้ขาย/ผู้ใช้ · ผู้ใช้เลือก role คงที่ 3 ตัวพร้อมการมอบ role
- **ตัดสินใจ:** ร้าน: `stores.status = suspended` + `suspended_reason`/`suspended_at` (check `stores_suspended_chk` ให้เหตุผลมีเมื่อระงับเท่านั้น) · catalog/PDP/ตะกร้า/checkout มองไม่เห็นสินค้าของร้านที่ไม่ active (ของเดิม) · งานแก้ไขของร้าน (สินค้า สต็อก คูปอง) ถูกปิดผ่าน `sellerContext(…, true)` แต่ pack/ship/cancel และตอบคำขอคืนใช้ `sellerContext(…, false)` เพราะร้านยังต้องส่งของที่ลูกค้าจ่ายแล้ว · ผู้ใช้: `PATCH /api/admin/users/:id/role` (seller ต้องมีแถว `store_members` ไม่งั้น 422 `no_store`) · `ban` ตั้ง `banned`/`ban_reason` และลบทุก session (session อยู่ใน Postgres อย่างเดียว ไม่มี cookie cache จึงออกจากระบบทันที) · `can()` ปฏิเสธผู้ใช้ที่ถูกแบน · ห้ามทำกับตัวเอง (409 `cannot_change_self`) และต้องเหลือ admin ที่ไม่ถูกแบนอย่างน้อย 1 คน (409 `last_admin`) · สิทธิ์ใหม่ `finance:manage`
- **ผล:** หน้าสินค้า (PDP) ไม่ใช้ data cache แล้ว จึงขึ้น 404 ทันที ส่วนหน้าแรก/หมวด/ค้นหา cache 60 วิ สินค้าที่ถูกระงับจึงยังอยู่ในรายการได้ไม่เกิน 1 นาที (กดเข้าไปเจอ 404 และใส่ตะกร้า/สั่งซื้อไม่ได้ทันที) ข้อความใน dialog บอกไว้ · role แก้ใน DB ไม่ได้ (ตาราง `GRANTS` ในโค้ด หน้า `/admin/roles` แสดงอย่างเดียว) · ไม่มีวันหมดอายุของการแบน (`ban_expires` = null)

## ADR-047 · 2026-12-11 · Payout แบบบันทึก ไม่โอนจริง
- **บริบท:** Master Prompt §6 ห้ามจำลองว่าโอนเงินจริง · ADR-041 เว้นการจ่ายออกไว้ให้ admin
- **ตัดสินใจ:** ตาราง `seller_payouts` (ยอด > 0, `reference` 1–100 ตัว, `note`, `created_by`) · `POST /api/admin/stores/:id/payouts` ใน tx: lock แถวร้าน → ยอด `available` (`ledger.balances`) ≥ amount ไม่งั้น 409 `insufficient_available` → insert payout → `ledger.recordPayout` (type `payout`, ถัง `available`, −amount, `payout_id`) → audit `payout.record` → แจ้งร้าน `payout.recorded` · check `ledger_payout_chk` และ unique `ledger_payout_uq` ผูก 1 แถว ledger ต่อ payout · lock ร้านทำให้ payout พร้อมกันสองครั้งไม่ทำให้ available ติดลบ
- **ผล:** ไม่มีการยกเลิก payout (ถ้าผิดต้องใช้ `adjustment` ภายหลัง) · ผู้ขายเห็นใน `/seller/finance` ผ่าน ledger เดิม

## ADR-048 · 2026-12-11 · Admin ทำแทนร้านในคำขอคืนที่ค้าง
- **บริบท:** ADR-043 ไม่มีทางออกเมื่อร้านไม่ตอบ และคำขอค้างทำให้ ledger ไม่ release
- **ตัดสินใจ:** "ค้าง" = `requested` นานกว่า `RETURN_ANSWER_DAYS = 3` วัน หรือ `shipped_back` นานกว่า `RETURN_RECEIVE_DAYS = 7` วัน (SQL `STALE` ใน `admin/orders.ts`, ค่าคงที่ใน contracts) · `POST /api/admin/returns/:id/approve|reject|receive` lock คำขอ ไม่ค้าง 409 `not_overdue` แล้วเรียก `approveReturn`/`rejectReturn`/`receiveReturn` เดิมด้วย store id ของคำขอและ actor = admin (อีเมล แจ้งเตือน ledger เหมือนร้านทำ, audit บันทึก admin) · สิทธิ์ `finance:manage`
- **ผล:** admin ไม่ยกเลิกออเดอร์หรือคืนเงินเองนอกเหนือจากนี้ (หน้าออเดอร์/การเงินดูได้อย่างเดียว)

## ADR-049 · 2026-12-11 · หน้าคิวงานและการ retry
- **บริบท:** ต้องเห็นงาน BullMQ ที่ล้มเหลวและสั่งทำซ้ำได้โดยไม่ต้องเข้า Redis
- **ตัดสินใจ:** `GET /api/admin/queues` นับงานทุกคิวใน `QUEUES` + scheduler (`getJobSchedulers`) + outbox ที่ค้าง/ล้มเหลว · `GET /:name/failed` 50 งานล่าสุด (data ตัดที่ 300 ตัวอักษร) · `POST /:name/jobs/:id/retry` (409 `not_failed`) และ `POST /:name/retry-failed` (`queue.retryJobs`) → audit `queue.retry`/`queue.retry_all` · ชื่อคิวที่ไม่รู้จัก 404 · สิทธิ์ `queues:manage` · Queue object สร้างครั้งเดียวต่อชื่อและใช้ซ้ำ
- **ผล:** ไม่มีการลบงานหรือดูงานที่สำเร็จรายตัว · งานอีเมลที่ retry อาจส่งซ้ำถ้าเคยส่งได้บางส่วน (เตือนใน dialog)

## ADR-050 · 2026-12-11 · ค่าธรรมเนียมแพลตฟอร์มใน DB แทน env
- **บริบท:** ผู้ใช้เลือก (2026-12-11) ให้ admin แก้ % ค่าธรรมเนียมและค่าส่งกลางได้ ส่วน VAT 7% แสดงอย่างเดียว
- **ตัดสินใจ:** ตาราง `platform_settings` แถวเดียว (check `id = 1`, `commission_bps` 0–5000, `updated_by`) · `settings.commissionBps(ex, env.COMMISSION_RATE_BPS)` ใน `@repo/db` อ่านใน tx ของการสั่งซื้อ (ไม่มีแถว = ใช้ env เป็นค่าเริ่มต้น) · `orders/place.ts` และ `seller/finance.ts` ใช้ค่านี้ · `PUT /api/admin/settings` lock แถวแล้ว upsert + audit `settings.commission {from, to}` · ค่าส่งกลาง = แถว `shipping_methods` ที่ `store_id is null` แก้ผ่าน `PATCH /api/admin/shipping-methods/:id` ต้องเปิดไว้อย่างน้อย 1 วิธี (lock ทุกแถวกลาง, 409 `last_method`) · VAT = ค่าคงที่ `VAT_RATE_BPS` ใน contracts · สิทธิ์ `finance:manage`
- **ผล:** อัตราใหม่ใช้กับออเดอร์ใหม่เท่านั้น เพราะ seller order เก็บ `commission_bps` ไว้แล้ว (ADR-040) · ร้านที่ตั้งราคาวิธีเดียวกันเองไม่ได้รับผล (หน้าแสดงจำนวนร้านที่ตั้งเอง)

## ADR-051 · 2026-12-11 · Section หน้าแรก หมวดยอดนิยม แบนเนอร์ และสินค้าแนะนำ
- **บริบท:** Master Prompt §5.1/§7 ให้ admin จัดการ Hero Banner, Homepage Sections และสินค้าแนะนำ · ผู้ใช้เลือกเปิด/ปิด + เรียงลำดับ section เดิม (ไม่สร้าง section ใหม่)
- **ตัดสินใจ:** `home_sections` (key 6 ค่า, `is_enabled`, `position`) บันทึกทั้งชุดใน tx (ต้องมีครบทุก key ครั้งเดียว ไม่งั้น 422 `bad_sections`) · ไม่มีแถว = ลำดับเดิมเปิดทั้งหมด (`settings.homeSections`) · `/api/catalog/home` คืน `sections` ตามลำดับ และไม่ query section ที่ปิด · หมวด: `is_popular` + `popular_position` (ไม่มีหมวดที่เลือก = หมวดหลักทั้งหมด) · แบนเนอร์: `is_active` + ช่วงเวลา, อัปโหลดรูปผ่าน `POST /api/admin/uploads/presign` (prefix `public/banners/`, ตรวจชนิด/ขนาดจริงตอนบันทึก, worker ทำ thumbnail) · สินค้าแนะนำ `PUT /api/admin/products/:id/featured` (เฉพาะ active) · สิทธิ์ `catalog:manage`
- **ผล:** หน้าแรก cache 60 วิ ลูกค้าเห็นการเปลี่ยนภายใน 1 นาที (UI บอกไว้)

## ADR-052 · 2026-12-11 · Flash deal โดย admin
- **บริบท:** ผู้ใช้เลือก flash deal = ราคา + ช่วงเวลา ไม่จำกัดจำนวนชิ้น · catalog/ตะกร้า/checkout ใช้ดีลที่กำลังจัดอยู่แล้ว (ราคาต่ำสุดในช่วงเวลา)
- **ตัดสินใจ:** สร้างด้วย SKU · ใน tx: lock แถว `product_variants` → ต้องขายอยู่ (409 `not_on_sale`) → ราคาดีล < ราคาปกติ (422 `not_a_discount`) → ไม่มีดีลอื่นช่วงเวลาซ้อน (half-open, 409 `overlap`) · จบ > เริ่ม, จบในอนาคต, ไม่เกิน 31 วัน · แก้/ลบได้เฉพาะก่อนเริ่ม (409 `already_started`) ดีลที่จัดอยู่ "จบทันที" ได้ (`ends_at = now()`) · `created_by` · แจ้งร้าน `flash_deal.scheduled` · audit ทุก action
- **ผล:** ไม่ใช้ exclusion constraint (lock variant ทำให้สร้างพร้อมกันไม่ซ้อน) · ราคาคืนทันทีหลังจบเพราะ PDP/ตะกร้าไม่ cache ส่วนหน้าแรก/ค้นหาตามรอบ cache

## ADR-053 · 2026-12-11 · Admin ปิดคูปองของร้าน
- **บริบท:** ADR-039 ให้ร้านออกคูปองเอง · admin ต้องหยุดคูปองที่ผิดนโยบายได้ (ไม่มีคูปองที่แพลตฟอร์มออกเงิน)
- **ตัดสินใจ:** `coupons.disabled_reason/at/by` · check `coupons_disabled_chk` (เหตุผลกับเวลามีคู่กัน และถูกปิดแล้วต้อง `is_active = false`) · `POST /api/admin/coupons/:id/disable {reason}` → `is_active = false` + audit + แจ้งร้าน `coupon.disabled` · ร้านเปิดคืนไม่ได้ (409 `disabled_by_admin`) แต่แก้ฟิลด์อื่นได้ และเห็นเหตุผลในหน้าคูปอง · การใช้คูปองตรวจ `is_active` อยู่แล้ว (ตะกร้า 422 `inactive`, checkout เป็น blocker)
- **ผล:** ยังไม่มีปุ่ม admin เปิดคืน (ร้านสร้างโค้ดใหม่แทน)

## ADR-054 · 2026-12-11 · Export CSV
- **บริบท:** ผู้ใช้เลือกรายงาน ออเดอร์, การเงิน (การชำระ/คืนเงิน + ยอดต่อร้าน), สต็อก และ audit log
- **ตัดสินใจ:** `GET /api/admin/reports/:kind` (orders, inventory-movements, audit · `orders:read:any`) และ `/reports/finance/:kind` (payments, refunds, store-balances · `finance:manage`) · `from`/`to` เป็นวันตามเวลาไทยรวมปลาย ≤ 366 วัน (422 `range_too_long`/`bad_range`/`bad_date`) · `toCsv` เดิม (BOM, กันสูตร spreadsheet) · เงินเป็นบาท 2 ตำแหน่ง · สร้างใน request จำกัด 50,000 แถว (422 `too_many_rows`) · audit `report.export {from, to, rows}` · ชื่อไฟล์ `markethub-<kind>-<from>_<to>.csv`
- **ผล:** ไม่มีรายงานตั้งเวลา/ส่งอีเมล · ถ้าต้องการช่วงที่มากกว่านี้ต้องย้ายไปทำในคิว

## ADR-055 · 2026-12-11 · Rate limit ของ route เขียนใน Redis
- **บริบท:** Phase 8 ต้องกันสคริปต์ยิง checkout/สั่งซื้อ/endpoint เขียน · login/สมัครใช้ rate limit ของ Better Auth อยู่แล้ว (ADR-021) · ผู้ใช้เลือกเก็บตัวนับใน Redis
- **ตัดสินใจ:** `apps/api/src/lib/rate-limit.ts` fixed window ต่อ 60 วิ ด้วย Lua `INCR` + `EXPIRE` รอบเดียว key `<RATE_LIMIT_PREFIX>:<rule>:<caller>:<bucket>` · กฎ: placeOrder 10, checkout 30, pay 20, cart 60, upload 30, feedback (รีวิว/ยกเลิก/ขอคืน/ส่งคืน) 10 · caller = hash ของ session cookie ถ้า login ไม่งั้น IP จาก `clientIp()` ใน `@repo/auth` (ขวาสุดที่ไม่อยู่ใน `AUTH_TRUSTED_PROXIES`) · ไม่รู้ IP หรือเป็น loopback = ไม่จำกัด · Redis error หรือช้าเกิน 250 ms = ปล่อยผ่าน (fail-open + log warn) · ใช้ผ่าน macro `rateLimit:` ของ Elysia ใน `beforeHandle` (body ผิดได้ 422 ก่อน ไม่นับ) · ตอบ 429 `{error:"rate_limited"}` + `Retry-After` · เว็บแสดง toast เดียว (`RateLimitNotice`) · ปิดได้ด้วย `RATE_LIMIT_ENABLED=false`
- **ผล:** **ไม่จำกัดการค้นหา** (ต่างจากแผน) เพราะหน้า search เป็น SSR: request มาจาก server ของ Next IP เดียว ทุกคนจะใช้ bucket เดียว · fixed window ยอมให้ช่วงรอยต่อนาทีได้ถึง 2 เท่าของ limit · E2E ใช้ IP ปลอมจาก 100.64.0.0/10 ที่ไม่อยู่ในรายการ proxy ที่เชื่อ

## ADR-056 · 2026-12-11 · Security headers และ CSP แบบคงที่
- **บริบท:** ผู้ใช้เลือก CSP คงที่ (ไม่ใช้ nonce) เพื่อให้หน้าสาธารณะยัง cache ได้
- **ตัดสินใจ:** `apps/web/src/lib/security-headers.ts` สร้างตอน build ใน `next.config.ts` `headers()` สำหรับทุก path: `default-src 'self'`, `script-src 'self' 'unsafe-inline'` (+`'unsafe-eval'` เฉพาะ dev), `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob: <origin รูป>`, `connect-src 'self' <origin อัปโหลด> <origin รูป>`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` เมื่อ https · และ `nosniff`, `Referrer-Policy strict-origin-when-cross-origin`, `X-Frame-Options DENY`, `Permissions-Policy`, COOP `same-origin`, HSTS 1 ปีเมื่อ https และไม่ใช่ dev · `poweredByHeader: false` · API ใส่ `nosniff` ทุก response (`onRequest`) ส่วน `no-store` มีอยู่แล้วใน route ส่วนตัว
- **ผล:** origin ของ storage ต้องส่งเป็น build arg ของ image web (`APP_URL`, `STORAGE_PUBLIC_URL`, `STORAGE_PUBLIC_ENDPOINT`/`STORAGE_ENDPOINT`) เปลี่ยน storage = build ใหม่ · `'unsafe-inline'` ใน script-src จำเป็นเพราะ Next inline script ของ RSC เมื่อไม่มี nonce

## ADR-057 · 2026-12-11 · Sitemap, robots และ canonical/hreflang
- **บริบท:** Master Prompt ต้องการ SEO · ไทยอยู่ที่ root อังกฤษที่ `/en`
- **ตัดสินใจ:** `GET /api/catalog/sitemap` (สินค้าที่ขายอยู่ของร้านที่เปิด ≤ 45,000 + หมวดหลักหรือหมวดที่มีสินค้า, `updatedAt` ISO UTC, cache 1 ชม.) → `app/sitemap.ts` (`connection()` + `revalidate: 3600`) ทุก URL มี alternates th/en · `app/robots.ts` ห้าม `/account`, `/cart`, `/checkout`, `/pay`, `/seller`, `/admin`, `/sell`, `/search`, `/api/` ทั้งสองภาษา · `alternatesFor()` ใน `lib/seo.ts` ให้ canonical + hreflang (th, en, x-default) กับหน้าแรก, PDP, หมวด, help · `metadataBase` = `APP_URL`
- **ผล:** เกิน 45,000 สินค้าต้องแยกเป็นหลาย sitemap (`generateSitemaps`)

## ADR-058 · 2026-12-11 · Migration ตอน deploy และ compose สำหรับ production
- **บริบท:** image ไม่มี drizzle-kit · Coolify รันจาก Docker Compose
- **ตัดสินใจ:** `apps/api/src/ops/` (migrate, user-role, seed-geo) build ลง `dist/ops/*.js` ใน image api พร้อม `drizzle/` · `migrate` ใช้ migrator ของ drizzle-orm + advisory lock 727001 กันรันซ้อน · `docker-compose.prod.yml`: postgres, redis (`appendonly`, `noeviction`), `migrate` (one-shot, `restart: "no"`), api (รอ migrate จบสำเร็จ), worker, web (ทางเข้าเดียว) · ทุกตัวมี healthcheck (api `/api/health/live`) · env ที่จำเป็นใช้ `:?` ให้ compose ไม่ยอมขึ้นถ้าขาด · api ปิดตัวเรียบร้อยเมื่อ SIGTERM · `docker-compose.prod.local.yml` build image เองและใช้ RustFS/Mailpit แทน R2/SMTP สำหรับลองในเครื่อง
- **ผล:** migration เดินหน้าอย่างเดียว rollback ด้วย `IMAGE_TAG` เก่าทำได้เมื่อไม่ข้าม migration

## ADR-059 · 2026-12-11 · ตรวจ object storage ด้วย `storage:check`
- **บริบท:** ยังไม่มีบัญชี R2 · ต้องรู้ว่าตั้ง bucket ถูกก่อน deploy จริง
- **ตัดสินใจ:** `bun run storage:check` ใช้ env ปัจจุบันตรวจ 5 ข้อ: server เขียน/อ่าน/ลบได้ · CORS preflight ของ presigned PUT จาก `APP_URL` · PUT ผ่าน presigned URL · อ่านกลับจาก `STORAGE_PUBLIC_URL` ได้ไบต์ตรง · ไฟล์นอก `public/` อ่านไม่ได้ · `storage:init` ข้ามการสร้าง bucket ถ้ามีแล้ว และบน R2 (`*.r2.cloudflarestorage.com`) ข้าม bucket policy (R2 เปิดอ่านผ่าน public domain) · ขั้นตอนตั้ง R2/Coolify อยู่ใน `docs/deploy.md`
- **ผล:** ผ่านกับ RustFS ทั้ง dev และ prod-local · R2 จริงยังไม่ได้ตรวจ

## ADR-060 · 2026-12-11 · CI ครบทุกชั้นก่อน push image
- **บริบท:** ผู้ใช้เลือก CI รัน unit + integration + E2E
- **ตัดสินใจ:** `.github/workflows/ci.yml` มี job `check` (typecheck, lint, unit, build), `integration` (`infra:up` ด้วย compose เดิม + `test:integration`), `e2e` (compose `--profile app` + migrate/seed + Playwright, ล้มแล้วอัปโหลด `test-results` และ log) ทั้งสามขนานกัน · `docker` (push GHCR `latest` + `sha-<short>`) รอทั้งสาม และรันเฉพาะ push · `deploy` เรียก webhook ของ Coolify ถ้ามี secret · env ของ CI อยู่ใน `.env.ci` ที่ commit ได้ (ค่าทิ้งเท่านั้น) · build arg ของ web มาจาก repository variables
- **ผล:** ยังไม่ได้รันบน GitHub จริง (ยังไม่มี remote)

## ADR-061 · 2026-12-14 · ไม่ deploy ขึ้น production
- **บริบท:** ผู้ใช้ถามพี่เลี้ยงเรื่อง deploy Coolify + R2 (ค้างจาก Phase 8)
- **ตัดสินใจ:** พี่เลี้ยงตอบว่าทำถึงรันในเครื่อง (Docker) ก็พอ ไม่ต้อง deploy · ไม่ต้องใช้ R2 จริง ไม่ต้องตั้ง Coolify
- **ผล:** Phase 8 ปิดได้ · `docs/deploy.md`, `docker-compose.prod.yml` และ job `deploy` ใน CI (ข้ามเองเมื่อไม่มี secret) เก็บไว้เป็นทางเลือกในอนาคต ไม่ต้องลบ · เดโมใช้ Docker dev stack ในเครื่อง

# แผนพัฒนา MarketHub (Amazon-inspired Marketplace)

> แผนที่ผู้ใช้อนุมัติเมื่อ 2026-12-10 · ใช้แผนนี้เป็นตัวกำหนดลำดับงาน · เปลี่ยนแผนได้เมื่อผู้ใช้อนุมัติเท่านั้น และต้องบันทึกใน `memory-bank/decisions.md`
> หลักฐานว่าแต่ละ Phase ผ่านจริงอยู่ใน `memory-bank/progress.md`

## สถานะ Phase

| Phase | งาน | สถานะ |
|---|---|---|
| Pre | Scaffold monorepo + ทดสอบ stack บน Bun | ✅ เสร็จ |
| 0 | ปรับโครงสร้าง + infra (ข้อ 2.3) | ✅ เสร็จ |
| 1 | Catalog + หน้าร้าน | ✅ เสร็จ |
| 2 | Auth + บัญชีผู้ใช้ | ✅ เสร็จ |
| 3 | ตะกร้า + Wishlist | ✅ เสร็จ |
| 4 | Checkout + Inventory + Mock Payment + Order (MVP, ข้อ 2.4) | ✅ เสร็จ |
| 5A | Seller Center: สมัครร้าน, สินค้า, รูป, สต็อก, CSV (`phases/phase-5a.md`) | ✅ เสร็จ |
| 5B | Seller Center: ออเดอร์ของร้าน + tracking, แจ้งเตือน, คูปอง (`phases/phase-5b.md`) | ✅ เสร็จ |
| 6 | หลังการขาย + Ledger (`phases/phase-6.md`) | ✅ เสร็จ |
| 7A | Admin ดูแลธุรกรรม: dashboard, ตรวจสินค้า, ร้าน/ผู้ใช้, ออเดอร์/เงิน, payout, รีวิว, audit, คิวงาน (`phases/phase-7a.md`) | ✅ เสร็จ |
| 7B | Admin ตั้งค่าร้านค้า: หมวด/แบรนด์/attribute, หน้าแรก/banner, flash deal + คูปองร้าน, ค่าส่ง/ภาษี/ค่าธรรมเนียม, export CSV (`phases/phase-7b.md`) | ✅ เสร็จ |
| 8 | Hardening + Deploy: rate limit, security headers, SEO, a11y, prod compose, CI ครบชั้น (`phases/phase-8.md`) | ✅ CI บน GitHub เขียว · ไม่ deploy ตามพี่เลี้ยง (ADR-061) |

สัญลักษณ์: ⬜ ยังไม่เริ่ม · 🟡 กำลังทำ · ✅ เสร็จและมีหลักฐานใน progress.md

## Context
งานฝึกงานต้องสร้าง E-Commerce Marketplace ตาม Master Prompt (ข้อ 1–10; ส่วนที่ถูกตัดหลังข้อ 10 ใช้ค่าเริ่มต้นที่เหมาะสม) โดยงานที่ต้องส่งตามลำดับคือ:
- **2.3** ทำให้ PostgreSQL 18, Redis 8 (BullMQ + worker) และ Object Storage ใช้งานได้จริง
- **2.4** หน้าสินค้า ตะกร้า สมัคร/Login (Better Auth) และ worker ต้องทำงานได้จริง ไม่ใช่แค่ขึ้นหน้าจอ

ตอนนี้มีโครง Bun monorepo ที่ทดสอบแล้ว (ยังไม่ได้ commit) คือ `apps/web` (Next 16.3.8 + shadcn), `apps/api` (Elysia 1.4.30 + Better Auth + BullMQ + R2), `packages/db` (Drizzle) และ Docker Compose / CI

**สิ่งที่ตกลงกันแล้ว:** ใช้ Mock payment provider ไปก่อน · ทำ MVP ก่อน (Phase 0–4 = ข้อ 2.3/2.4) แล้วค่อยทำให้ครบ · ใช้ MinIO แทน R2 ตอน dev

## หลักการที่ใช้ทุก Phase
- **เงิน:** เก็บเป็นจำนวนเต็มหน่วยสตางค์ (`bigint`/`integer`) คู่กับ `currency` (ค่าเริ่มต้น `THB`) และไม่ใช้ float
  - ลำดับคำนวณ: ราคาสินค้า × จำนวน → หักส่วนลดระดับสินค้า → หักคูปองระดับร้าน/ทั้งออเดอร์ (เกลี่ยตามสัดส่วน ปัดเศษแบบ half-up ส่วนเศษที่เหลือยกให้รายการสุดท้าย) → บวกค่าส่ง → คิด VAT 7% แบบ "รวมใน" ราคา (แสดงแยกยอด)
  - คำนวณฝั่ง Server ที่เดียวใน `apps/api/src/modules/pricing`
- **เจ้าของ Logic:** Elysia เป็นเจ้าของ business logic และการเขียน DB ทั้งหมด Next.js ทำแค่ render และเรียก API ด้วย fetch ที่มี type จาก `@repo/contracts` (ADR-013) และไม่มี business logic ใน Server Actions
- **Same-origin:** Next rewrite `/api/*` ไปที่ Elysia ทั้ง dev และ prod ทำให้ cookie ของ Better Auth อยู่ origin เดียว และไม่ต้องใช้ CORS ใน prod
- **Contracts:** schema ใช้ TypeBox (`t` ของ Elysia) อยู่ใน `packages/contracts` ทั้ง api และ web ใช้ร่วมกัน และแยก DTO ออกจาก DB model
- **Consistency:** สต็อกและเงินเปลี่ยนใน Postgres transaction ผ่าน conditional update (`UPDATE … WHERE available >= qty`) ทุกการเปลี่ยนแปลงต้องเขียน movement/ledger และใช้ Outbox ส่งงานเข้า BullMQ
- **ทุก Phase จบด้วย:** typecheck + lint + test ผ่าน, Playwright E2E ของ flow ใน Phase นั้น, commit แยกต่อ Phase และอัปเดต README

---

## Phase 0: ปรับโครงสร้างและวางพื้นฐาน (ข้อ 2.3) · ~1 วัน
จัดโครงสร้างให้ตรง §8 โดยย้ายโค้ดที่มีอยู่แล้วแทนการเขียนใหม่

| ใหม่ | ย้ายมาจาก |
|---|---|
| `packages/config` ตรวจ env ด้วย TypeBox | `apps/api/src/env.ts` |
| `packages/auth` config ของ Better Auth + permission helpers | `apps/api/src/lib/auth.ts` |
| `packages/storage` S3 client (R2/MinIO) + presign | `apps/api/src/lib/storage.ts` |
| `packages/queue` ชื่อ queue + schema ของ payload | `apps/api/src/queues/email.ts`, `src/lib/redis.ts` |
| `apps/worker` worker process แยก + outbox dispatcher | `apps/api/src/worker.ts` |
| `packages/contracts`, `packages/ui` | ใหม่ |

- Docker Compose: เพิ่ม **MinIO** → ใช้ RustFS แทน (ADR-008) (สร้าง bucket อัตโนมัติ) และ **Mailpit** (ดูอีเมลตอน dev) โดย Postgres ยังใช้ port 15432
- Next: `rewrites` ส่ง `/api/*` ไป api, ใช้ **next-intl** (th เป็นค่าเริ่มต้น และ en) โดยตรวจ peer dependency กับ 16.3 ก่อน, design tokens ใน `globals.css`, ฟอนต์ไทย (IBM Plex Sans Thai/Noto Sans Thai) และไฟล์ `brand.config.ts` (ชื่อ/โลโก้/สี/ข้อมูลบริษัท)
- ตั้งค่า Playwright และ `bun test` สำหรับ unit test
- **Done เมื่อ:** `bun run infra:up` ขึ้นครบ 5 service, health check ของ api/worker เห็น DB, Redis และ MinIO, อัปโหลดไฟล์ผ่าน presigned URL เข้า MinIO ได้, worker รับ job ได้ และ CI ผ่าน → **ส่งข้อ 2.3**

## Phase 1: Catalog และหน้าร้าน (ส่วนแรกของข้อ 2.4) · ~3 วัน
- Schema: `categories`, `brands`, `attributes`, `stores`, `products`, `product_variants`, `product_images`, `product_attribute_values`, `inventory`, `media_assets`
  - แก้ `products.price numeric` ที่มีอยู่ ให้เป็นราคาระดับ variant หน่วยสตางค์
- Seed: ร้านตัวอย่าง 3 ร้าน, สินค้า ~60 ชิ้นพร้อม variant, รูป placeholder ที่ใช้ได้ถูกลิขสิทธิ์ และหมวดหมู่ภาษาไทย/อังกฤษ
- ค้นหา: ใช้ `pg_trgm` + GIN index บนชื่อ/SKU/แบรนด์ เพราะ `tsvector` ตัดคำไทยไม่ได้ (บันทึกข้อจำกัดนี้ไว้), autocomplete, เก็บ filter/sort/pagination ใน URL และทดสอบด้วยคำค้นไทยจริง
- UI: Header สีเข้ม + ช่องค้นหาใหญ่ (cart badge ย้ายไป Phase 3 เพราะห้ามมีปุ่มที่ไม่ทำงาน), Mega menu, Homepage (hero, หมวดหมู่, สินค้าแนะนำ/ใหม่, Flash deals แบบนับถอยหลัง), Listing + filter drawer บนมือถือ, PDP (gallery + zoom, เลือก variant, buy box, spec table, breadcrumb, JSON-LD), Recently viewed (localStorage) และมี skeleton/empty/error state ครบ
- **Done เมื่อ:** ค้นหา "เสื้อ" แล้วกรองราคาและเรียงได้ และเปิด PDP เลือก variant แล้วราคาและสต็อกเปลี่ยนตาม

## Phase 2: Auth และบัญชีผู้ใช้ (ข้อ 2.4) · ~2 วัน
- Better Auth: สมัคร/เข้าสู่ระบบ/ออก, ยืนยันอีเมล และรีเซ็ตรหัสผ่าน โดยส่งอีเมลผ่าน queue → worker → Mailpit
- ใช้ plugin `admin` สำหรับ role (customer/seller/admin) และสร้าง permission helper ใน `packages/auth`
- `user_profiles`, `addresses` และหน้า Account (profile, สมุดที่อยู่)
- ตั้ง middleware ให้หน้า account/cart/checkout เป็น `no-store` (ไม่ cache ข้ามผู้ใช้)
- Header: เมนู Account (เข้าสู่ระบบ / ชื่อผู้ใช้ + ออกจากระบบ)
- หน้าช่วยเหลือ (§5.1 Footer): วิธีสั่งซื้อ, การจัดส่ง, การคืนสินค้า, ติดต่อเรา เป็นเนื้อหาคงที่ใน `messages` ลิงก์จาก footer
- เวลาเป็น UTC (§9): ตาราง Better Auth ที่ generate ใช้ `timestamp` ไม่มี timezone จึงต้องตรวจและกำหนด timezone ของ DB connection เป็น UTC ให้ชัด
- เริ่ม **ER Diagram** (§9) ที่ `docs/er-diagram.md` (Mermaid) ครอบคลุมตารางที่มีแล้ว และอัปเดตทุก Phase ที่เพิ่ม schema
- **Done เมื่อ:** E2E สมัคร → เปิดลิงก์ยืนยันใน Mailpit → login → เพิ่มที่อยู่ ผ่าน

## Phase 3: ตะกร้าและ Wishlist (ข้อ 2.4) · ~2 วัน
- `carts`, `cart_items`, `wishlists`, `wishlist_items`
- Guest cart ใช้ cookie id และ merge เข้าตะกร้าสมาชิกตอน login โดยใช้ unique `(cart_id, variant_id)` บวกจำนวนแทนการเพิ่มแถวซ้ำ
- จัดกลุ่มตามร้าน, เพิ่ม/ลด/ลบ, ตรวจราคาและสต็อกล่าสุด แล้วแจ้งเมื่อราคาเปลี่ยนหรือของหมด
- PDP buy box: ช่องจำนวน + ปุ่ม Add to Cart (แทนข้อความ "เร็ว ๆ นี้") และปุ่ม Wishlist
- Header: cart badge ที่อัปเดตทันที
- สรุปยอดในตะกร้า (ยอดสินค้า, ส่วนลดจาก flash deal) โดยคำนวณฝั่ง server ส่วนช่องใส่คูปองมาใน Phase 5
- **Done เมื่อ:** guest ใส่ของ → login → ของอยู่ครบไม่ซ้ำ และ badge อัปเดตทันที

## Phase 4: Checkout, Inventory, Mock Payment และ Order (MVP เสร็จ) · ~4 วัน
- Schema: `checkout_sessions`, `stock_reservations`, `inventory_movements`, `orders`, `seller_orders`, `order_items` (เก็บ snapshot ชื่อ/SKU/ราคา/ส่วนลด/ภาษี/ที่อยู่), `payments`, `payment_events`, `refunds` (ต้องมีตั้งแต่ Phase นี้เพราะใช้คืนเงินอัตโนมัติ), `idempotency_keys`, `shipping_methods` (`outbox_events` มีแล้วตั้งแต่ Phase 0)
- สร้าง movement ตั้งต้น (`initial`) ให้สต็อกที่ seed ไว้ เพื่อให้ทุกยอดสต็อกมีประวัติย้อนหลัง
- `audit_logs` + helper `audit()` ใน api เริ่มบันทึกตั้งแต่ Phase นี้ (เช่น refund อัตโนมัติ) ส่วนหน้าดูอยู่ Phase 7
- Checkout: เลือก/เพิ่มที่อยู่ (จากสมุดที่อยู่ Phase 2), **เลือกวิธีจัดส่งต่อร้าน** (ค่าเริ่มต้นจาก seed เช่น ธรรมดา/ด่วน ซึ่ง Phase 7 แก้ได้), แสดงค่าส่งและ VAT แยกยอด
- ปุ่ม **Buy Now** ใน PDP (ไป checkout ด้วยสินค้าชิ้นเดียว) และลิงก์ **Orders** ใน header
- จองสต็อกแบบ atomic พร้อม TTL 15 นาที และ worker job ปลดการจองโดยตรวจสถานะและเวลาจาก DB ทุกครั้ง
- สร้าง order แบบ idempotent ผ่าน header `Idempotency-Key` และกันการกดจ่ายซ้ำ
- **Mock payment provider** (interface `PaymentProvider`): หน้าจำลองให้เลือก สำเร็จ/ล้มเหลว แล้วยิง webhook ที่มี signature เข้า api
  - เมื่อสำเร็จ: เปลี่ยน reservation เป็นการตัดสต็อกแบบ atomic
  - ถ้าจ่ายสำเร็จหลังการจองหมดอายุ: ลองจองใหม่ ถ้าไม่ได้ให้ refund อัตโนมัติ
- State machine (ไฟล์เดียว พร้อม unit test):
  - Order: `pending_payment → paid → processing → completed | cancelled`
  - Payment: `pending → succeeded | failed → refunded`
  - Fulfillment ต่อ seller_order: `unfulfilled → packed → shipped → delivered`
  - Refund: `requested → approved → succeeded | rejected`
- หน้าสั่งซื้อสำเร็จ, Order history/detail และอีเมลยืนยันผ่าน worker
- ทดสอบ concurrency: ซื้อพร้อมกัน 20 request กับสินค้าที่เหลือ 5 ชิ้น ต้องขายได้ 5 ชิ้นพอดี
- **Done เมื่อ:** E2E เต็มเส้นทาง ค้นหา → PDP → ตะกร้า → checkout → จ่าย mock → เห็นออเดอร์ และสต็อกลดถูกต้อง → **ส่งข้อ 2.4**

---

## Phase 5: Seller Center · ~4 วัน
- `seller_applications`, `store_members` และสมัครเป็นผู้ขายแล้วรอ admin อนุมัติ (บันทึก `audit_logs`)
- จัดการข้อมูลร้าน: ชื่อ, โลโก้, คำอธิบาย และนโยบายการจัดส่ง/คืนสินค้า
- CRUD สินค้า/variant/SKU, อัปโหลดรูปผ่าน presigned URL ไป MinIO/R2 พร้อม worker ทำ thumbnail และปรับสต็อก (เขียน movement)
- นำเข้า CSV ผ่าน worker พร้อมรายงาน error รายแถว
- ดูออเดอร์เฉพาะร้านตัวเอง, แพ็ก + ใส่ tracking (`shipments`, `shipment_items`) และ `notifications` เมื่อมีออเดอร์ใหม่หรือสต็อกใกล้หมด
- คูปองของร้าน (`coupons`, `coupon_redemptions`) และ**ช่องใส่คูปองในตะกร้า/checkout** ที่คำนวณตามลำดับในหลักการเรื่องเงิน
- ทุก action ของ seller/admin ที่เปลี่ยนข้อมูลสำคัญ (ราคา, สต็อก, อนุมัติ) เขียน `audit_logs`

## Phase 6: หลังการขาย และ Ledger · ~3 วัน
- ติดตามพัสดุ, ยืนยันรับสินค้า และรีวิวได้เฉพาะคนที่ซื้อจริง (`reviews`)
- คืนสินค้า (`returns`, `return_items`) → `refunds` (ตารางมีแล้วจาก Phase 4) ผ่าน mock provider
- `seller_ledger_entries` แบบ append-only (ยอดขาย/ค่าธรรมเนียม/refund/payout) และรายงานกระทบยอด โดยไม่จำลองว่ามีการโอนเงินจริง
- หน้าของผู้ขาย: ยอดขาย ค่าธรรมเนียม และยอดคงเหลือ (§6) จาก ledger

## Phase 7: Admin Dashboard · ~4 วัน
- KPI ยอดขาย/ออเดอร์/ลูกค้า/สินค้า, อนุมัติหรือระงับ seller, จัดการ users/roles
- จัดการหมวดหมู่/แบรนด์/attribute, อนุมัติสินค้า, banner และ homepage sections, คูปอง/โปรโมชัน
- ดูออเดอร์/การชำระ/refund/คืนสินค้า, inventory movement และการจองสต็อก
- ตั้งค่าค่าส่ง (แก้ `shipping_methods` จาก Phase 4) ภาษี และค่าธรรมเนียม, Export CSV
- หน้าดู `audit_logs` (ตารางเริ่มเขียนตั้งแต่ Phase 4), Queue health + failed jobs + retry ตามสิทธิ์

## Phase 8: Hardening และ Deploy · ~2 วัน
- ตรวจ a11y (keyboard/focus/label), responsive, SEO metadata และ performance ของการค้นหา (EXPLAIN)
- Rate limit การ login และ checkout, security headers
- ทดสอบกับ **Cloudflare R2 จริง** (dev ใช้ RustFS) ทั้ง presigned upload, public URL และ CORS
- Docker สำหรับ prod เป็น 3 image (web/api/worker) และรัน web+api ภายใต้ origin เดียว
- CI: typecheck → lint → unit → E2E (Playwright ใน CI พร้อม service containers) → build → push GHCR → Coolify webhook

---

## ไฟล์/จุดสำคัญที่จะแก้
- `package.json` (workspaces/scripts), `docker-compose.yml`, `.env.example`, `.github/workflows/ci.yml`
- `apps/api/src/index.ts` → แบ่งเป็น `src/modules/<domain>/` (catalog, cart, checkout, orders, seller, admin)
- `apps/web/next.config.ts` (rewrites), `apps/web/src/app/[locale]/…`, `apps/web/src/lib/auth-client.ts` (baseURL เป็น same-origin)
- `packages/db/src/schema/*` แยกไฟล์ต่อ domain โดยเก็บ `auth.ts` ที่ generate ไว้แล้ว

## ตรวจเทียบกับ Master Prompt
ตรวจครั้งแรกเมื่อ 2026-12-10 (หลัง Phase 1) แล้วเพิ่มจุดที่ขาดเข้าแต่ละ Phase ข้างบน (ADR-015) ให้ตรวจซ้ำก่อนเริ่มแต่ละ Phase ว่าข้อใน Master Prompt ที่เกี่ยวข้องอยู่ในแผนของ Phase นั้นครบ

## การตรวจสอบ (ทุก Phase)
```
bun run infra:up && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun test
bun run e2e          # Playwright
bun run build && docker compose --profile app up --build
```
และทดสอบด้วยมือใน browser: เส้นทางของ Phase นั้น, ดูอีเมลใน Mailpit (http://localhost:8025) และดูไฟล์ใน MinIO console (http://localhost:9001)

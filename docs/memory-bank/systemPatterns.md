# System Patterns

## สถาปัตยกรรม
Modular monolith บน Bun workspaces (เป้าหมายตาม master-prompt §8)

```
browser ──► web (Next 16, :3000) ──rewrite /api/*──► api (Elysia, :4000) ──► Postgres 18
   │                                                     │  └─ outbox_events ─┐
   └── PUT presigned URL ──────────────────────────────► S3 (RustFS dev / R2)  ▼
                                              worker (BullMQ) ◄── Redis 8 ◄── outbox dispatcher
```

| Workspace | หน้าที่ | สถานะ |
|---|---|---|
| `apps/web` | UI ทั้งหมด (storefront/account/seller/admin) | มีแล้ว |
| `apps/api` | HTTP API, Better Auth, business logic, **เขียน DB ที่เดียว** | มีแล้ว |
| `apps/worker` | BullMQ workers + outbox dispatcher + health :4001 | มีแล้ว |
| `packages/db` | Drizzle schema, migrations, client | มีแล้ว |
| `packages/{config,auth,storage,queue,contracts,ui}` | ตาม §8 | มีแล้ว (Phase 0) |

โค้ด API แยกตาม domain ไว้ใน `apps/api/src/modules/<domain>/` (catalog, cart, checkout, orders, payments, seller, admin, pricing)

## กฎความเป็นเจ้าของ
- Elysia เป็นเจ้าของ business logic และการเขียน DB ส่วน Next ทำแค่ render และเรียก API ผ่าน `apiGet<T>()` ที่มี type จาก `@repo/contracts` (ADR-013)
- Server Actions และ Client Components ต้องไม่แตะ DB หรือ secret
- Request/response schema อยู่ใน `packages/contracts` (TypeBox / `t` ของ Elysia) และ DTO ต้องแยกจาก Drizzle model
- Same-origin: Next rewrite `/api/*` → api ทั้ง dev และ prod ทำให้ cookie ของ Better Auth อยู่ origin เดียว
- หน้า account/cart/checkout/pay ตอบ `Cache-Control: private, no-store` (`PRIVATE` ใน `proxy.ts`) และห้ามใช้ static/ISR

## เงิน
- เก็บเป็น integer หน่วยสตางค์ คู่คอลัมน์ `currency` (ค่าเริ่มต้น `THB`) และห้ามใช้ float/`numeric` ในการคำนวณ
- คำนวณใน `apps/api/src/modules/pricing` ที่เดียว ไม่เชื่อยอดที่ client ส่งมา
- ลำดับ: ราคาต่อหน่วย × จำนวน → หักส่วนลดระดับสินค้า (flash deal) → หักคูปองร้าน (`couponDiscount()`, ADR-036) → บวกค่าส่งต่อร้าน (ส่งฟรีเทียบกับยอดหลังหักส่วนลดและคูปอง) → VAT 7% แบบรวมในราคา (แสดงแยก) ทั้งหมดผ่าน `quoteOrder()` (ADR-026)
- VAT ต่อร้าน = `floor((14·gross + 107) / 214)` (half-up ของ gross × 7/107) แล้วเกลี่ยลงรายการ/ค่าส่ง · VAT ของ order = ผลรวมของร้าน
- การปัดเศษ: เกลี่ยด้วย `allocate()` ตามสัดส่วน ปัดแบบ half-up และยกเศษที่เหลือให้รายการสุดท้าย เพื่อให้ผลรวมตรงทุกสตางค์
- คูปองเกลี่ยลงรายการตาม `lineTotal` (`order_items.coupon_amount`) แล้ว VAT เกลี่ยตาม `lineTotal − คูปอง` + ค่าส่ง · `seller_orders.discount_amount` = flash deal + คูปอง
- Order เก็บ snapshot ของชื่อ/SKU/ราคา/ส่วนลด/ภาษี/ที่อยู่ ณ ตอนซื้อ
- ค่าธรรมเนียม `commission()` จากยอดสินค้าหลังส่วนลด+คูปอง snapshot ใน `seller_orders` · ยอดคืน `returnLineAmount()` (ชิ้นสุดท้ายรับเศษ) · ค่าธรรมเนียมคืน `commissionReversal()` ตามสัดส่วนไม่เกินที่เหลือ (ADR-040)

## สต็อกและความสอดคล้องของข้อมูล
- `inventory` แยก `on_hand`, `reserved` และ available = on_hand − reserved
- จองด้วย conditional update ใน transaction: `UPDATE inventory SET reserved = reserved + :q WHERE variant_id = :v AND on_hand - reserved >= :q` แล้วเช็คจำนวนแถวที่ถูกแก้
- ทุกการเปลี่ยนสต็อกต้องเขียน `inventory_movements` ทุกการเปลี่ยนเงินฝั่งผู้ขายต้องเขียน `seller_ledger_entries` (append-only)
- ใช้ `stock.reserve/release/commitSale` จาก `@repo/db` (ADR-030) ไม่เขียน SQL สต็อกเอง
- Reservation มี TTL 15 นาที worker ที่ปลดการจองต้องอ่านสถานะและเวลาจาก DB ทุกครั้ง (ADR-025)
- จ่ายสำเร็จหลังการจองหมดอายุ: ลองตัดสต็อกใหม่ ถ้าไม่ได้ให้ refund อัตโนมัติ + audit log
- เปลี่ยนสถานะ order/payment/fulfillment/refund ผ่าน `assertTransition()` (`modules/orders/state.ts`) เสมอ
- Redis lock ใช้เสริมได้ แต่ห้ามเป็นกลไกเดียวที่กันสต็อกติดลบ
- งาน async ส่งผ่าน **Outbox**: เรียก `enqueueOutbox(type, payload, tx)` (`apps/api/src/lib/outbox.ts`) ใน transaction เดียวกับข้อมูล แล้ว dispatcher จึงส่งต่อเข้า BullMQ
  - งานตามเวลา (ไม่ผ่าน outbox) อยู่ในคิว `maintenance` (`apps/worker/src/jobs/maintenance.ts`) เพิ่มชื่องานใน `JOBS` และ `upsertJobScheduler`
  - เพิ่มงานใหม่ทำ 3 ขั้น: เพิ่ม route ใน `OUTBOX_ROUTES` (`packages/queue`) → เขียน worker ใน `apps/worker/src/jobs/` → start ใน `apps/worker/src/index.ts`
- การสร้าง order ใช้ header `Idempotency-Key` ร่วมกับตาราง `idempotency_keys` ผ่าน `idempotent()` (ADR-028) · webhook กันซ้ำด้วย `payment_events.provider_event_id`

- **ปรับสต็อกโดยผู้ขาย/นำเข้า:** ผ่าน `stock.adjust` เท่านั้น (set/add, ห้ามต่ำกว่า reserved, movement `adjust`/`import`) (ADR-035)

## ผู้ขาย (Phase 5A)
- ทุก route `/api/seller/*` ใช้ `{ permission: "store:manage" }` แล้ว `sellerContext(userId, write)` หาร้านจาก `store_members` · ไม่มีร้าน → 403 `no_store`, ร้าน `suspended` + เขียน → 403 `store_suspended`
- ทุก query กรอง `store_id` ของ context ของร้านอื่นตอบ 404 เหมือนไม่มี (ไม่บอกว่ามีอยู่)
- error ทางธุรกิจโยน `DomainError(code, status)` แล้ว route ห่อด้วย `guarded()` → `{ error: code }` (`apps/api/src/lib/errors.ts`) · web แปลง code เป็นข้อความด้วย `errorKey()` + `Seller.errors.*`
- แก้ชื่อ/แบรนด์/หมวด/SKU แล้วเรียก `refreshSearchText()` · ราคา, เผยแพร่/ซ่อน/เก็บ, สต็อก, ข้อมูลร้าน → `audit()`
- ไฟล์จากผู้ขาย: presign → PUT → ส่ง key ให้ API ตรวจ prefix + stat จริงก่อนบันทึก (ADR-033) · งานยาวที่เป็น business logic: worker เรียก internal endpoint ที่เซ็น HMAC (ADR-034)
- หน้า Seller Center/admin ใน Next: `requireMe()` แล้ว `sellerGet()` (403 → `<NoAccess/>`, 404 → `notFound()`) ไม่ใช้ `forbidden()` เพราะยัง experimental

## คูปอง การจัดส่ง และแจ้งเตือน (Phase 5B)
- **คูปอง:** โค้ดที่ลูกค้าเลือกเก็บใน `carts.coupons` → คัดลอกไป `checkout_sessions.coupons` · ตรวจด้วย `resolveCoupons()` (`modules/coupons/resolve.ts`) · การใช้สิทธิ์ผ่าน `couponUses.hold/redeem/release` จาก `@repo/db` เท่านั้น และทุกทางที่ปลดสต็อกต้องปลดคูปองด้วย (ADR-037)
- **จัดส่ง:** เปลี่ยน fulfillment ผ่าน `modules/orders/fulfillment.ts` (`pack`, `ship`, `confirmReceipt`, `autoDeliver`) ซึ่ง lock แถว + `assertTransition` + `audit` และปิดออเดอร์เมื่อครบทุกร้าน (ADR-038)
- **แจ้งเตือน:** `notifyNewOrder` / `lowStockCheck` (`modules/notifications/notify.ts`) เรียกใน transaction เดียวกับการเปลี่ยนข้อมูล · ที่ไหนลดสต็อกที่ขายได้ ให้เรียก `lowStockCheck` ด้วย (ADR-039)
- **หน้าเว็บ:** ช่องคูปองใช้ `<CouponBox>` ตัวเดียวทั้งตะกร้าและ checkout (`attemptOf()` อ่าน `reason` จาก 422) · ใบแพ็กพิมพ์ได้ด้วย `print:hidden` บน header/footer/nav

## หลังการขาย + Ledger (Phase 6)
- **คืนเงิน:** ทุกทางผ่าน `refundSellerOrder()` (`modules/refunds`) ที่ lock payment, ตรวจยอดรวมไม่เกิน, เรียก provider, เขียน `refunds`, ปรับ payment และ ledger ในคราวเดียว
- **Ledger:** เขียนผ่าน `ledger.recordSale/recordRefund/release` จาก `@repo/db` เท่านั้น ห้าม update/delete (ADR-041)
- **ยกเลิก/คืนของ:** `cancelSellerOrder()` และ `modules/returns/actions.ts` · คืนสต็อกผ่าน `stock.restock` (movement `cancel`/`return`) · สถานะออเดอร์ตามร้านผ่าน `refreshOrderStatus()` (ADR-042, ADR-043)
- **sold_count:** `changeSoldCount()` (+ตอนชำระ, −ตอนยกเลิก/คืน) · **rating:** คำนวณใหม่จาก `reviews` ทุกครั้งที่เขียน (ADR-044)

## Admin (Phase 7A)
- **โมดูล:** `apps/api/src/modules/admin/` (`products, stores, users, orders, reviews, audit, queues, dashboard`) ลงทะเบียนใน `routes.ts` ใต้ `/api/admin` ทุก route มี `permission` (ตารางสิทธิ์ต่อ route อยู่ใน `routes.ts`)
- **ทุก action ของ admin:** lock แถวเป้าหมาย → ตรวจ state ด้วย `assertTransition` หรือ 409 ที่มีรหัส → เขียน → `audit()` → `notifyStore()` ใน tx เดียว
- **รายการ:** `{ items, page, pageCount, total }` ผ่าน `paginate()` (25/หน้า) · audit log ใช้ cursor `(created_at, id)` เข้ารหัส base64url · action ที่ลงท้ายด้วย `.` = กรองแบบ prefix
- **ทำแทนร้าน:** เรียกฟังก์ชันเดิมของร้าน (`returns/actions.ts`) ด้วย store id ของรายการและ actor = admin แทนการเขียน logic ซ้ำ (ADR-048)
- **เว็บ:** หน้า `/admin/*` เป็น server component ใช้ `sellerGet` (403 → `<NoAccess kind="admin" />`) · filter อยู่ใน URL (`FilterTabs`, `SearchForm`, `Pager` ใน `components/admin/ui.tsx`) · ปุ่มที่เขียนข้อมูลใช้ `AdminAction` (dialog ยืนยัน + เหตุผล) แล้ว `router.refresh()`

## Admin ตั้งค่าร้านค้า (Phase 7B)
- **โมดูล:** `admin/{catalog-setup,home,deals,coupons,settings,reports}.ts` ลงทะเบียนใน `admin/setup-routes.ts` (`adminSetupRoutes`, ต่อจาก `adminRoutes` ใน `app.ts`) · หมวด/แบรนด์/attribute/หน้าแรก/แบนเนอร์/ดีล/คูปอง = `catalog:manage` · ค่าธรรมเนียม/ค่าส่ง/รายงานการเงิน = `finance:manage` · รายงานออเดอร์/สต็อก/audit = `orders:read:any`
- **ค่าที่ admin แก้ได้อ่านจาก DB ผ่าน `@repo/db` `settings`:** `commissionBps(tx, env)` ใน tx ของการสั่งซื้อ (env เป็นค่าเริ่มต้นเมื่อไม่มีแถว) · `homeSections(ex)` · ค่าคงที่ที่แสดงอย่างเดียว (VAT) อยู่ใน contracts
- **กันซ้อนโดยไม่มี constraint:** lock แถวแม่ (`product_variants` ของดีล, แถว shipping กลางทั้งหมด, `platform_settings`) ก่อนตรวจแล้วเขียน
- **รายงาน CSV:** `exportCsv(kind, range)` → `toCsv` (BOM + กันสูตร) · วันเป็นวันไทยรวมปลาย · ≤ 50,000 แถว · ทุกครั้ง audit `report.export` · route ใช้ `download()` ตั้ง header ไฟล์
- **เว็บ:** ฟอร์ม admin ใช้ `AdminForm` (dialog, field แบบ text/number/baht/datetime/date/checkbox/select/image) · เรียงลำดับด้วยปุ่มขึ้น/ลง (`HomeSections`) · หน้าแรก render section ตามลำดับจาก API

## State machines (ไฟล์เดียว + unit test)
- Order: `pending_payment → paid → processing → completed` · `pending_payment|paid|processing → cancelled`
- Payment: `pending → succeeded | failed` · `succeeded → partially_refunded → refunded` · `succeeded → refunded`
- Fulfillment (ต่อ seller_order): `unfulfilled → packed → shipped → delivered` · `unfulfilled|packed → cancelled`
- Return: `requested → approved|rejected|cancelled` · `approved → shipped_back|cancelled` · `shipped_back → received → refunded`
- Refund: `requested → approved → succeeded` · `requested → rejected`
- Product (ADR-045): `draft → pending_review|archived` · `pending_review → active|rejected|draft|archived` · `active → rejected|draft|archived` · `rejected → pending_review|archived` · `archived → draft`

## API
- ทุก route อยู่ใต้ `/api` และแยกเป็น `apps/api/src/modules/<domain>/routes.ts`
- route ที่ต้องล็อกอินใช้ `{ auth: true }` (macro จาก `authPlugin` ใน `apps/api/src/lib/session.ts`) แล้วได้ `user`/`session` มาใน handler
- body/response schema import จาก `@repo/contracts` ไม่ประกาศไว้ใน route
- module แยกไฟล์: `routes.ts` (HTTP), `queries.ts` (SQL), `mappers.ts` (DB row → DTO, pure และมี unit test) และ `filters.ts` ถ้ามี query ซับซ้อน ดู `modules/catalog` เป็นตัวอย่าง
- route สาธารณะของ catalog ต้องแสดงเฉพาะ `status='active'`, `deleted_at is null` และร้าน `active` (`VISIBLE` ใน `queries.ts`)
- ราคาที่ผู้ซื้อจ่าย = flash deal ที่กำลังมีผล (ถ้าต่ำกว่าราคาปกติ) ไม่งั้นราคา variant (`effectivePrice` ใน `mappers.ts`) และราคาในการ์ด = variant ที่ถูกที่สุด
- integration test ชื่อ `*.integration.test.ts` เรียก `app.handle()` (`apps/api/src/app.ts`) และรันด้วย `bun run test:integration` ซึ่งสร้างฐาน `<db>_test` ใหม่ทุกครั้ง
- env ของแต่ละ app ประกอบจากกลุ่มใน `@repo/config` ด้วย `T.Composite` แล้ว `parseEnv` จะ fail ทันทีตอน start ถ้าค่าผิด

## UI
- Header สีเข้ม ช่องค้นหาใหญ่ CTA สีเด่น พื้นเทาอ่อน และการ์ดสินค้าสีขาว
- สี ระยะห่าง ขอบ และเงา ใช้ design tokens เป็น CSS variables ใน `apps/web/src/app/globals.css`
- แบรนด์ (ชื่อ/โลโก้/ข้อมูลบริษัท) อยู่ใน `apps/web/src/config/brand.ts` ส่วนสีอยู่ใน token `--mh-*` บนสุดของ `globals.css` (utility เช่น `bg-header`, `text-cta`, `bg-page`, `bg-surface`, `shadow-card`)
- ข้อความ UI ทุกตัวอยู่ใน `apps/web/messages/{th,en}.json` และ link ภายในใช้ `Link` จาก `@/i18n/navigation`
- server component เรียก API ด้วย `API_INTERNAL_URL` (`apps/web/src/lib/api.ts`) ส่วน browser เรียก `/api/...` แบบ same-origin
- ทุกหน้าต้องมี loading (skeleton), empty, error และ success (toast) state ยกเว้นหน้าที่ต้องตอบ 404 จริงซึ่งไม่ใช้ `loading.tsx` (ADR-014)
- filter/sort/page ของ listing อยู่ใน URL ทั้งหมด (`readListingParams`/`listingHref`/`toApiQuery` ใน `apps/web/src/lib/catalog.ts`) โดยราคาใน URL เป็นบาท ส่วนใน API เป็นสตางค์
- รูปใน storage ที่อยู่ใต้ `public/` อ่านได้ตรงผ่าน `STORAGE_PUBLIC_URL` และแสดงด้วย `ProductImage` (SVG ไม่ผ่าน optimizer)
- ห้ามมีปุ่มที่กดแล้วไม่เกิดผล: ฟีเจอร์ที่ยังไม่ทำแสดงเป็นข้อความธรรมดา · ปุ่มที่เริ่มงานสำคัญ (Buy Now, ชำระเงิน, สั่งซื้อ, จ่าย mock) ปิดไว้จน hydrate (`useHydrated()`) เพราะคลิกก่อน React ทำงานจะหายไปเฉย ๆ
- ข้อมูลที่เก็บใน browser: ประวัติค้นหา (`mh:search-history`) และสินค้าที่ดูล่าสุด (`mh:recently-viewed`) ใน localStorage
- ค้นหาภาษาไทยใช้ `pg_trgm` + GIN เพราะ `tsvector` ตัดคำไทยไม่ได้

# Phase 7B: Admin ตั้งค่าร้านค้า

> แผนที่อนุมัติแล้ว (2026-12-11) ตามด้วย "สิ่งที่ต่างจากแผนตอนลงมือ" ท้ายไฟล์


## Context
Phase 7A commit แล้ว (`4200f42`). Master Prompt §7 ยังขาด: จัดการ Categories/Brands/Attributes, Banner + Homepage Sections, Coupon/Promotion, ตั้งค่าค่าจัดส่ง ภาษี ค่าธรรมเนียม และ Export CSV · §5.1 ต้องการ Hero Banner ที่ admin จัดการได้ และ "สินค้าแนะนำที่ Admin กำหนด"
- ตอนนี้: banners (3), flash_deals (5), `products.is_featured` (8) มาจาก seed อย่างเดียว · ค่าธรรมเนียม `COMMISSION_RATE_BPS` อยู่ใน env (`orders/place.ts`, `seller/finance.ts`) · ค่าส่งกลาง = `shipping_methods` ที่ `store_id is null` · VAT 7% ใน `pricing/vatIncluded`

**ตัดสินใจกับผู้ใช้แล้ว (2026-12-11)**
- ตั้งค่า: admin แก้ **% ค่าธรรมเนียม** (มีผลกับออเดอร์ใหม่เท่านั้น เพราะ snapshot อยู่แล้ว, ADR-040) และ **ค่าส่งกลาง/ส่งฟรีขั้นต่ำ** · VAT 7% แสดงอย่างเดียว
- หน้าแรก: section เดิมเปิด/ปิด + เรียงลำดับ · เลือกสินค้าแนะนำและหมวดยอดนิยมเอง · จัดการแบนเนอร์ (รูป ข้อความ th/en ลิงก์ ช่วงเวลา ลำดับ)
- Flash deal: ราคา + ช่วงเวลา (ตาราง `flash_deals` เดิม) ไม่จำกัดจำนวนชิ้น
- CSV: ออเดอร์, การเงิน (การชำระ/คืนเงิน + ยอดต่อร้าน), สต็อก (movements), audit log

**ค่าเริ่มต้นที่ผมเลือก (แก้ได้ตอนอนุมัติแผน)**
- ลบหมวด/แบรนด์/attribute ได้เมื่อไม่มีสินค้าใช้ (409 `in_use`) ไม่งั้นแก้ชื่อ/ลำดับได้อย่างเดียว · หมวดย้าย parent ได้ 2 ระดับ (ไม่วนลูป) · slug แก้ไม่ได้หลังสร้าง (URL `/c/:slug` คงที่)
- Attribute: admin จัดการนิยาม (code, ชื่อ th/en, เป็นแกนตัวเลือกไหม, ลำดับ) · ยังไม่มีให้ผู้ขายกรอกค่า spec (seed เดิมยังใช้ได้)
- ดูแลคูปองร้าน: admin ดูคูปองทุกร้าน + **ปิดคูปอง** พร้อมเหตุผล (แจ้งร้าน `coupon.disabled`) ร้านเปิดคืนเองไม่ได้ · admin ไม่สร้างคูปองเอง
- Flash deal: ราคาดีลต้องต่ำกว่าราคาปกติ และห้ามช่วงเวลาซ้อนกันใน variant เดียว · แก้/ลบได้ก่อนเริ่ม ระหว่างดีลสั่ง "จบดีลทันที" ได้ (ตั้ง `ends_at = now()`) · แจ้งร้าน `flash_deal.scheduled`
- ค่าตั้งค่าเก็บในตาราง `platform_settings` (แถวเดียว) ค่าแรกจาก env เดิม · เปลี่ยนค่าทุกครั้งเขียน audit (ค่าเก่า → ใหม่)
- CSV: ช่วงวันตามเวลาไทย สูงสุด 366 วัน สร้างแบบ stream ใน request (ไม่ผ่านคิว) UTF-8 BOM ให้ Excel อ่านไทยได้ · การ export ทุกครั้งเขียน audit `report.export`
- หน้าเว็บที่ cache (หน้าแรก 60 วิ) เห็นการเปลี่ยนภายใน 1 นาที (บอกใน UI)

**ไม่อยู่ใน 7B:** VAT ที่แก้ได้ · โควตาจำนวนชิ้นของดีล · section ที่สร้างเอง · คูปองที่แพลตฟอร์มออกเงิน · รายงานแบบตั้งเวลา/ส่งอีเมล

---

## ขั้นที่ 1: Schema + สิทธิ์
- `platform_settings` (id = 1 check, `commission_bps` 0–5000, `updated_at`, `updated_by`) seed จาก `COMMISSION_RATE_BPS`
- `home_sections` (`key` enum: `banners, categories, flash_deals, featured, best_sellers, new_arrivals`, `is_enabled`, `position`) seed ตามลำดับปัจจุบัน
- `categories.is_popular` + `popular_position` · `brands` เพิ่ม `logo_media_id` (null) ไม่บังคับ
- `banners.is_active` · `coupons.disabled_reason`, `disabled_at`, `disabled_by` (check: มีเหตุผล ⇔ ถูก admin ปิด)
- `flash_deals.created_by` + exclusion/ตรวจซ้อนช่วงเวลาใน tx (lock variant)
- notifications เพิ่ม `coupon.disabled`, `flash_deal.scheduled`
- สิทธิ์: `catalog:manage` (หมวด/แบรนด์/attribute/หน้าแรก/แบนเนอร์/ดีล/คูปอง) · `finance:manage` (ค่าธรรมเนียม/ค่าส่ง) · `orders:read:any` (export ออเดอร์/สต็อก/audit) · export การเงินใช้ `finance:manage`
- migration ผ่าน `bun run db:generate` (ตรวจข้อมูลเดิมก่อน apply)

## ขั้นที่ 2: หมวด แบรนด์ attribute
- `GET/POST /api/admin/categories` · `PATCH /:id` (ชื่อ th/en, icon, parent, ลำดับ, popular) · `DELETE /:id` (409 `in_use` ถ้ามีสินค้าหรือหมวดลูก)
- `GET/POST /api/admin/brands` (ค้น + จำนวนสินค้า) · `PATCH/DELETE /:id`
- `GET/POST /api/admin/attributes` · `PATCH/DELETE /:id` (ห้ามลบ/เปลี่ยน code ถ้ามีค่าใน `product_attribute_values` หรือใช้เป็นแกนตัวเลือก)
- ตรวจ slug ด้วย format เดิมของ contracts · ทุก action → audit

## ขั้นที่ 3: หน้าแรก แบนเนอร์ สินค้าแนะนำ
- `GET/PUT /api/admin/home/sections` (ลำดับ + เปิด/ปิด ทั้งชุดใน tx)
- แบนเนอร์: `POST /api/admin/uploads/presign` (prefix `public/banners/`, ใช้ `buildObjectKey` + media worker เดิม) · `GET/POST /api/admin/banners` · `PATCH/DELETE /:id` · เรียงลำดับ
- สินค้าแนะนำ: `PUT /api/admin/products/:id/featured {featured}` (เฉพาะ active) · หมวดยอดนิยม: ผ่าน PATCH หมวด
- `GET /api/catalog/home` อ่าน `home_sections` (section ที่ปิดไม่ query) · `activeBanners` กรอง `is_active` · หมวดยอดนิยมจาก `is_popular` · web หน้าแรก render ตามลำดับที่ได้

## ขั้นที่ 4: Flash deal + ดูแลคูปองร้าน
- `GET /api/admin/flash-deals?status=upcoming|running|ended` · `POST` (variant, ราคาดีลเป็นบาท→สตางค์, เริ่ม/จบ) · `PATCH/DELETE /:id` (ก่อนเริ่มเท่านั้น) · `POST /:id/end` · validation: ราคา < ราคาปกติ, ไม่ซ้อน, จบ > เริ่ม, variant/สินค้า active
- ราคาดีลใช้ใน catalog/cart/checkout อยู่แล้ว (`queries.ts` เลือกดีลที่ถูกที่สุดในช่วงเวลา) ไม่ต้องแก้ pricing
- คูปอง: `GET /api/admin/coupons?store=&status=` · `POST /:id/disable {reason}` → `is_active=false` + เหตุผล + แจ้งร้าน · ฝั่งผู้ขาย: คูปองที่ admin ปิดแสดงเหตุผลและเปิดคืนไม่ได้ (409 `disabled_by_admin`)

## ขั้นที่ 5: ค่าธรรมเนียม + ค่าส่ง
- `GET/PUT /api/admin/settings {commissionBps}` · `getCommissionBps(ex)` ใน `@repo/db` แทน `env.COMMISSION_RATE_BPS` ใน `orders/place.ts` และ `seller/finance.ts` (env กลายเป็นค่าเริ่มต้นตอน seed เท่านั้น)
- `GET /api/admin/shipping-methods` (ค่าเริ่มต้นของแพลตฟอร์ม) · `PATCH /:id` (ค่าส่ง ส่งฟรีขั้นต่ำ ETA เปิด/ปิด) ต้องเหลือวิธีที่เปิดอย่างน้อย 1 (409 `last_method`) · ร้านที่มีแถวของตัวเองไม่กระทบ
- หน้า settings แสดง VAT 7% (รวมในราคา) แบบอ่านอย่างเดียว

## ขั้นที่ 6: Export CSV
- `GET /api/admin/reports/:kind.csv?from=&to=` kind = `orders`, `payments`, `refunds`, `store-balances`, `inventory-movements`, `audit` · ใช้ `toCsv` เดิม (`seller/finance.ts`) + BOM · ชื่อไฟล์มีช่วงวัน · ยอดเงินเป็นบาท 2 ตำแหน่ง
- ตรวจช่วงวัน (≤ 366 วัน, 422 `range_too_long`) · audit `report.export {kind, from, to, rows}`
- หน้า `/admin/reports` เลือกประเภท + ช่วงวัน แล้วดาวน์โหลด

## ขั้นที่ 7: Web
- เมนู admin เพิ่ม: หมวดหมู่ · แบรนด์ · Attributes · หน้าแรก · แบนเนอร์ · Flash deals · คูปองร้าน · ตั้งค่า · รายงาน
- ฟอร์มใช้ dialog/`AdminAction` + `apiSend` เดิม · อัปโหลดแบนเนอร์ใช้ component อัปโหลดรูปของผู้ขายเป็นแบบ · เรียงลำดับด้วยปุ่มขึ้น/ลง (เข้าถึงด้วยคีย์บอร์ดได้)
- ผู้ขาย: หน้าคูปองแสดง "ถูกปิดโดยผู้ดูแล: เหตุผล" · notifications view รองรับ 2 ชนิดใหม่ · th/en ครบคู่ (ตรวจคีย์ด้วยสคริปต์แบบ 7A)

## ขั้นที่ 8: Tests
- **Unit:** ตรวจช่วงดีลซ้อน, คำนวณค่าธรรมเนียมจาก setting, CSV escape + BOM
- **Integration** (`admin-settings.integration.test.ts`): 403 ทุก route ใหม่ · หมวด/แบรนด์ที่มีสินค้าลบไม่ได้ · section ที่ปิดหายจาก `/api/catalog/home` และลำดับตรง · banner ที่ปิด/หมดเวลาไม่แสดง · flash deal ราคา ≥ ปกติ 422, ช่วงซ้อน 409, ดีลที่เริ่มแล้วราคาลดใน cart/checkout จริง, จบดีลแล้วราคากลับ · ปิดคูปองแล้วใช้ในตะกร้าไม่ได้ ร้านเปิดคืนไม่ได้ · เปลี่ยนค่าธรรมเนียมแล้วออเดอร์ใหม่ใช้อัตราใหม่ ออเดอร์เก่าไม่เปลี่ยน · ค่าส่งกลางใหม่มีผลกับ quote · CSV มีหัวคอลัมน์และยอดตรงกับ DB · audit ครบ
- **E2E** (`e2e/admin-settings.spec.ts`, desktop + มือถือ): admin สร้างแบนเนอร์ (อัปโหลดรูป) → หน้าแรกแสดง · ปิด section "สินค้าใหม่" → หายจากหน้าแรก · สร้าง flash deal → ลูกค้าเห็นราคาดีลใน PDP และตะกร้า · ปิดคูปองร้าน → ลูกค้าใช้ไม่ได้ · เปลี่ยนค่าส่งกลาง → checkout แสดงค่าส่งใหม่ · ดาวน์โหลด CSV ออเดอร์ (ตรวจหัวคอลัมน์)
- E2E ที่ใช้ค่าตั้งค่าร่วม (ค่าส่ง, section) คืนค่าเดิมใน `afterAll` เพื่อไม่กระทบ spec อื่นที่รันขนาน

## ขั้นที่ 9: เอกสารและ commit
- `docs/phases/phase-7b.md`, roadmap 7B, ADR-050+ (ตั้งค่าใน DB แทน env, home sections, flash deal โดย admin, admin ปิดคูปองร้าน, CSV export), ER diagram, systemPatterns, techContext, progress, activeContext, README
- ถามผู้ใช้ (ภาษาไทย) ก่อน commit

## ไฟล์หลัก
- `packages/db/src/schema/{catalog,coupons,system,notifications,orders}.ts` · `packages/db/src/settings.ts` (ใหม่) · `packages/contracts/src/admin-settings.ts` (ใหม่)
- `apps/api/src/modules/admin/` เพิ่ม `catalog-setup.ts, home.ts, deals.ts, coupons.ts, settings.ts, reports.ts` + routes · แก้ `catalog/routes.ts` + `catalog/queries.ts` (home sections, popular, banner active), `orders/place.ts`, `seller/finance.ts`, `seller/coupons.ts`
- `apps/web/src/app/[locale]/admin/{categories,brands,attributes,home,banners,flash-deals,coupons,settings,reports}/` · `app/[locale]/page.tsx` (render ตามลำดับ section)
- **ใช้ของเดิม:** `guarded`/`DomainError`, `audit()`, `notifyStore`, `paginate`/`like` (`admin/common.ts`), `toCsv` (`seller/finance.ts`), `buildObjectKey` + media worker, `AdminAction`/`FilterTabs`/`Pager` (`components/admin`), `rangeStart` (dashboard, ช่วงวันเวลาไทย)

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
start dev:api / dev:worker / dev:web เอง แล้ว bun run e2e
docker compose --profile app up --build -d --wait && E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- SQL: ออเดอร์ใหม่หลังเปลี่ยนอัตรามี `commission_bps` ใหม่ ของเก่าไม่เปลี่ยน · ไม่มี flash deal ซ้อนช่วงใน variant เดียว · คูปองที่ถูกปิดมีเหตุผล · audit ครบทุก action
- เปิด CSV ใน Excel/ตัวอ่าน: ภาษาไทยไม่เพี้ยน ยอดรวมตรงกับ dashboard
- ตรวจด้วยตาที่ 1280px และ 375px: หน้าแรกหลังจัดลำดับ, ฟอร์มแบนเนอร์ + อัปโหลด, flash deal, ตั้งค่า, รายงาน · คีย์บอร์ดใน dialog และปุ่มเรียงลำดับ

---

## สิ่งที่ต่างจากแผนตอนลงมือ
- **รายงาน CSV:** path เป็น `GET /api/admin/reports/:kind` (orders, inventory-movements, audit · `orders:read:any`) และ `GET /api/admin/reports/finance/:kind` (payments, refunds, store-balances · `finance:manage`) แทน `:kind.csv` · สร้างไฟล์ในหน่วยความจำ (ไม่ stream) จำกัด 50,000 แถว (เกิน = 422 `too_many_rows`) (ADR-054)
- **Flash deal:** จัดได้ไม่เกิน 31 วัน · เวลาเริ่มย้อนหลังได้ถ้ายังไม่จบ (= เริ่มทันที) · ใช้การ lock แถว variant + ตรวจซ้อนใน tx แทน exclusion constraint (ADR-052)
- **คูปองร้านที่ admin ปิด:** ร้านแก้ฟิลด์อื่นได้ แต่เปิดใช้คืนไม่ได้ (409 `disabled_by_admin`) (ADR-053)
- **หน้าแรก:** "ดูล่าสุด" (ของ browser เอง) อยู่ต่อจาก rail สินค้าแรก · ไม่มีหมวดยอดนิยมที่เลือกไว้ = แสดงหมวดหลักทั้งหมดเหมือนเดิม (ADR-051)
- **ไม่ได้ทำ:** โลโก้แบรนด์ (ไม่บังคับในแผน)
- **E2E ไม่แตะค่าส่งกลาง** (`checkout.spec` นับค่าส่งด่วน ฿80) ครอบคลุมใน integration แทน · เคสที่เปลี่ยนค่าร่วม (หน้าแรก, ค่าธรรมเนียม, ดีล) รันเฉพาะ desktop
- **แก้ระหว่างทาง:** cursor ของ audit log (7A) พังเมื่อมีเกิน 1 หน้า (แถวจาก `db.execute` คืนเวลาเป็น string) → ใช้ `created_at::text` · E2E ที่กดปุ่ม checkout ในตะกร้าใช้ `.first()` ตามกับดัก Suspense ใน techContext

# Phase 5B: Seller Center ส่วนที่ 2: ออเดอร์ของร้าน + tracking, แจ้งเตือน, คูปองของร้าน

## Context
Phase 5A commit แล้ว (`c1d7922`) ผู้ขายเปิดร้านและลงสินค้าได้ แต่ยังมองไม่เห็นออเดอร์ของตัวเอง ส่งของ/ใส่เลขพัสดุไม่ได้ ไม่มีการแจ้งเตือน และยังไม่มีคูปอง
Master Prompt §6 (ดูออเดอร์เฉพาะร้าน, จัดเตรียม + Tracking Number, ตั้งค่าส่วนลด, แจ้งเตือนสินค้าใกล้หมดและออเดอร์ใหม่), §5.4 (คูปองในตะกร้า), §5.6 (Shipment Tracking) และ §9 (`shipments`, `shipment_items`, `coupons`, `coupon_redemptions`, `notifications`)

**ตัดสินใจกับผู้ใช้แล้ว**
- (2026-12-10) คูปอง **1 โค้ดต่อร้านต่อออเดอร์**
- (2026-12-11) ใส่คูปองได้ **ทั้งในตะกร้าและ checkout** (Buy Now ใส่ที่ checkout)
- (2026-12-11) คูปอง **ครบชุด**: ลด % (มีเพดาน) หรือลดเป็นบาท + ยอดขั้นต่ำ + ช่วงวันที่ + จำนวนสิทธิ์รวม + สิทธิ์ต่อคน
- (2026-12-11) "ส่งถึงแล้ว" = **ลูกค้ากดรับสินค้า หรือปิดอัตโนมัติ 7 วันหลังส่ง**
- (2026-12-11) แจ้งเตือน **ในแอป (กระดิ่ง) ทุกเรื่อง + อีเมลเฉพาะออเดอร์ใหม่**

**ไม่อยู่ใน 5B:** ยกเลิก/คืนสินค้า/คืนเงินโดยผู้ขาย และยอดขาย/ค่าธรรมเนียม/ledger (Phase 6) · คูปองของแพลตฟอร์มและ admin จัดการคูปอง (Phase 7) · แยกส่งหลายพัสดุต่อร้าน (1 seller order = 1 shipment) · API ขนส่งจริง

---

## ขั้นที่ 1: Schema + migration
| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `coupons` | `store_id`, `code` (เก็บตัวพิมพ์ใหญ่ `^[A-Z0-9-]{4,20}$`), `kind` (`percent`/`amount`), `percent_off` (1–90) หรือ `amount_off` (สตางค์) อย่างใดอย่างหนึ่ง (check), `max_discount_amount` (เฉพาะ percent), `min_spend_amount`, `starts_at`, `ends_at`, `usage_limit` (null = ไม่จำกัด), `per_user_limit` (ค่าเริ่มต้น 1), `used_count`, `is_active`, timestamps · unique `(store_id, code)` · check `used_count <= usage_limit` |
| `coupon_redemptions` | `coupon_id`, `user_id`, `order_id`, `seller_order_id` (unique), `amount`, `status` (`reserved`/`redeemed`/`released`), timestamps · index `(coupon_id, user_id)` |
| `seller_orders` (แก้) | + `coupon_code`, `coupon_amount` (รวมอยู่ใน `discount_amount` · check `coupon_amount <= discount_amount`) + `packed_at`, `shipped_at`, `delivered_at` |
| `order_items` (แก้) | + `coupon_amount` (ส่วนของคูปองที่เกลี่ยลงรายการนี้ · check `0 ≤ coupon_amount ≤ line_total_amount`) |
| `carts` / `checkout_sessions` (แก้) | + `coupons` jsonb `{ storeId: code }` |
| `shipments` | `seller_order_id` (unique), `carrier` (`thailand_post`/`kerry`/`flash`/`jt`/`other`), `tracking_number`, `status` (`shipped`/`delivered`), `shipped_at`, `delivered_at`, `delivered_by` (`customer`/`auto`) |
| `shipment_items` | `shipment_id`, `order_item_id`, `quantity` |
| `notifications` | `user_id`, `type` (`order.new`/`stock.low`), `data` jsonb, `link`, `read_at`, `created_at` · index `(user_id, created_at)` + partial index ที่ยังไม่อ่าน |

- ระบบไม่มีออเดอร์ที่มีคูปองอยู่ก่อน คอลัมน์ใหม่ default 0 → migration ปลอดภัยกับข้อมูลเดิม · ER diagram + seed คูปองตัวอย่าง 2–3 ใบ

## ขั้นที่ 2: เงิน: คูปองใน `quoteOrder()` (`apps/api/src/modules/pricing/index.ts`)
- ฟังก์ชัน pure ใหม่ `couponDiscount(coupon, itemsAmount)` → `{ amount } | { reason }`: ยอดหลังหักส่วนลดสินค้า < ขั้นต่ำ → `min_spend` · percent = half-up ของ `items × pct / 100` แล้วตัดที่เพดาน · ไม่เกินยอดสินค้าเสมอ
- `QuoteGroup` รับ `coupon?` ลำดับ (ตาม ADR-026): ราคา × จำนวน → flash deal → **คูปองร้าน** → ค่าส่ง (ส่งฟรีเทียบกับยอดหลังหักคูปอง) → VAT 7% แบบรวมในราคา
- เกลี่ยคูปองลงรายการด้วย `allocate()` ตาม `lineTotal` · VAT เกลี่ยตาม `lineTotal − couponShare` และค่าส่ง · `discount` ของร้าน = flash deal + คูปอง จึงยังผ่าน `orders_total_chk` เดิม
- unit test: ขอบยอดขั้นต่ำ, percent + เพดาน, ลดเป็นบาทเกินยอด, ส่งฟรีหลุดเพราะคูปอง, ผลรวมเกลี่ยตรงทุกสตางค์, VAT
- ADR ใหม่: ลำดับคูปอง + การเกลี่ย · อัปเดต `systemPatterns.md` § เงิน

## ขั้นที่ 3: คูปอง: ตรวจ, จอง, ปลด (`apps/api/src/modules/coupons` + `packages/db/src/coupons.ts`)
- `resolveCoupons(storeIds, codes, userId | null)` อ่านคูปองที่ใช้ได้ → reason: `not_found`, `inactive`, `not_started`, `expired`, `used_up`, `per_user_limit`, `login_required`, `min_spend` (พร้อมยอดที่ขาด)
- **ตะกร้า:** `PUT /api/cart/coupons { storeId, code }` / `DELETE /api/cart/coupons/:storeId` (guest ใช้ได้, สิทธิ์ต่อคนตรวจตอน checkout) · cart DTO เพิ่ม `coupon` ต่อร้าน (code, ส่วนลด หรือ reason ที่ใช้ไม่ได้) และยอดรวมหักคูปอง · merge ตะกร้า guest → user: เก็บโค้ดของ user ไว้ก่อน เติมของ guest เฉพาะร้านที่ยังไม่มี
- **checkout:** `createSession` คัดลอก `carts.coupons` (source cart) · `PATCH /api/checkout/:id { coupon: { storeId, code | null } }` · โค้ดที่ใช้ไม่ได้ → blocker ใหม่ `coupon_invalid` (ลูกค้าต้องลบ/เปลี่ยน ไม่หายเงียบ ๆ)
- **placeOrder:** ต่อคูปอง: conditional update `used_count = used_count + 1 where … and (usage_limit is null or used_count < usage_limit)` (ล็อกแถวคูปอง) แล้วนับสิทธิ์ต่อคน (`reserved`+`redeemed`) → แทรก `coupon_redemptions` (`reserved`) ไม่ผ่าน → 409 `coupon_unavailable` ทั้ง transaction ย้อนกลับ (สต็อกไม่ถูกจองค้าง)
- primitive ใน `@repo/db` (แบบเดียวกับ `stock`): `coupons.redeem(tx, orderId)` เรียกตอนชำระสำเร็จใน `settle()` · `coupons.release(tx, orderId)` (ลด `used_count`, → `released`) เรียกทุกทางที่ออเดอร์ถูกยกเลิก: ชำระไม่ผ่าน, คืนเงินอัตโนมัติเพราะของหมด (`apps/api/src/modules/payments/settle.ts`) และ `expireUnpaidOrders` ของ worker (`apps/worker/src/jobs/maintenance.ts`)
- order snapshot: `seller_orders.coupon_code/coupon_amount`, `order_items.coupon_amount` · หน้าคำสั่งซื้อ/อีเมลยืนยันแสดงแถว "คูปองร้าน"

## ขั้นที่ 4: ผู้ขายจัดการคูปอง (`/api/seller/coupons`, `store:manage`)
- `GET` (กรอง ใช้ได้/หมดอายุ/ปิด) · `POST` · `PATCH /:id` (เปิด/ปิด, วันหมดอายุ, จำนวนสิทธิ์ ≥ `used_count`) · แก้ชนิด/มูลค่า/ขั้นต่ำได้เฉพาะคูปองที่ยังไม่เคยถูกใช้ (ไม่งั้น 409 `coupon_in_use`) · ไม่มีลบจริง ใช้ปิดแทน
- `code` ซ้ำในร้าน → 409 · ทุกการสร้าง/แก้ → `audit()`

## ขั้นที่ 5: ออเดอร์ของร้าน + จัดส่ง
- `apps/api/src/modules/seller/orders.ts` ใช้ `sellerContext()` เดิม
  - `GET /api/seller/orders?status=&q=&page=` เฉพาะ seller order ของร้านตัวเองที่ออเดอร์ชำระแล้ว (`paid`/`processing`/`completed`) ค้นด้วยเลขออเดอร์ · ร้านอื่น → 404
  - `GET /api/seller/orders/:id` รายการ (snapshot), คูปอง, ยอดของร้าน, ที่อยู่ + ชื่อ/เบอร์ผู้รับ, วิธีส่ง, shipment
  - `POST /:id/pack` `unfulfilled → packed` (และออเดอร์ `paid → processing` ถ้ายังเป็น paid) · `POST /:id/ship { carrier, trackingNumber }` `packed → shipped` สร้าง `shipments` + `shipment_items` ทุกรายการ + outbox อีเมลแจ้งลูกค้า (ลิงก์ติดตามตาม carrier)
  - ทุกการเปลี่ยนผ่าน `assertTransition("fulfillment", …)` + lock แถว (`for update`) + `audit()` · กดซ้ำ/ผิดลำดับ → 409
- ลูกค้า: `POST /api/orders/:id/seller-orders/:soId/received` `shipped → delivered` (`delivered_by = customer`) · ออเดอร์ `processing → completed` เมื่อทุก seller order ส่งถึงแล้ว (helper เดียวใช้ทั้งสองทาง)
- ปิดอัตโนมัติ: worker cron `shipments.auto_deliver` (ทุกชั่วโมง) เรียก internal endpoint ที่เซ็น HMAC `POST /api/internal/jobs/auto-deliver` (ตาม ADR-034: logic อยู่ใน api) ปิด shipment ที่ส่งเกิน 7 วัน (`delivered_by = auto`) ครั้งละ batch
- หน้าคำสั่งซื้อของลูกค้า (`getOrder`) เพิ่ม carrier, เลขพัสดุ, ลิงก์ติดตาม, เวลาแต่ละขั้น และปุ่ม "ได้รับสินค้าแล้ว"

## ขั้นที่ 6: แจ้งเตือน (`apps/api/src/modules/notifications`)
- helper `notifyStore(tx, storeId, type, data, link)` เขียนให้สมาชิกร้านทุกคน (`store_members`)
- **ออเดอร์ใหม่:** ใน `settle()` ตอนชำระสำเร็จ ต่อร้านในออเดอร์ → `order.new` + outbox อีเมลถึงสมาชิกร้าน (ใช้ `email-layout.ts`)
- **สต็อกใกล้หมด:** helper `lowStockCheck(tx, variantIds)` หลัง `commitSale`, `stock.adjust` (ผู้ขายปรับ/นำเข้า CSV) → variant ที่ `available ≤ low_stock_threshold` และยังไม่มีแจ้งเตือน `stock.low` ที่ยังไม่อ่านของ variant นั้น (กันแจ้งซ้ำ)
- API (ทุก user ที่ login): `GET /api/notifications?page=`, `GET /api/notifications/unread-count`, `POST /api/notifications/read { ids } | { all: true }`

## ขั้นที่ 7: Web
- **ตะกร้า (`components/cart/cart-view.tsx`)**: ช่องคูปองต่อร้าน (ใส่/ลบ, แสดงส่วนลดหรือเหตุผลที่ใช้ไม่ได้) และแถว "คูปองร้าน" ในสรุปยอด
- **checkout (`components/checkout/checkout-view.tsx`)**: ช่องคูปองต่อร้าน + ข้อความ blocker `coupon_invalid`
- **Seller Center**: `/seller/orders` (แท็บสถานะ: ต้องแพ็ก/รอส่ง/ส่งแล้ว/สำเร็จ, ค้นเลขออเดอร์) · `/seller/orders/[id]` (รายการ, ที่อยู่, ปุ่มแพ็ก, dialog ส่งของเลือกขนส่ง + เลขพัสดุ, ปุ่มพิมพ์ใบแพ็ก ใช้ `@media print`) · `/seller/coupons` (ตาราง + dialog สร้าง/แก้) · `/seller/notifications` · กระดิ่งพร้อมจำนวนที่ยังไม่อ่านใน nav ของ Seller Center · หน้าภาพรวมเพิ่ม "ออเดอร์ที่ต้องแพ็ก/ส่ง"
- **ลูกค้า**: `/account/orders/[id]` ไทม์ไลน์การจัดส่งต่อร้าน + เลขพัสดุ + ปุ่มรับสินค้า (confirm dialog)
- ข้อความทั้งหมดใน `messages/{th,en}.json` · หน้าใหม่อยู่ใต้ `/seller` ที่ `proxy.ts` ตั้ง `private, no-store` แล้ว · `bun --bun next typegen` หลังเพิ่มหน้า

## ขั้นที่ 8: Tests
- **Unit:** `couponDiscount`, `quoteOrder` กับคูปอง (ขอบทุกกรณีในขั้นที่ 2), ตรวจรูปแบบโค้ด, ลิงก์ติดตามตาม carrier, state machine fulfillment
- **Integration:**
  - คูปอง: ใส่ในตะกร้า → checkout → ชำระ → `redeemed`, ยอด order/seller order/items ตรงกันทุกสตางค์ · ยกเลิกทั้ง 3 ทาง → `released`, `used_count` กลับ · `usage_limit = 1` สั่งพร้อมกัน 2 ออเดอร์ → สำเร็จ 1, อีกออเดอร์ 409 และไม่มีสต็อกค้างจอง · สิทธิ์ต่อคน · หมดอายุ/ยอดไม่ถึง → blocker · คูปองร้าน A ใช้กับร้าน B ไม่ได้ · ผู้ขายแก้มูลค่าคูปองที่ถูกใช้แล้ว → 409
  - ออเดอร์: ผู้ขายเห็นเฉพาะร้านตัวเอง (ร้านอื่น 404, ออเดอร์ที่ยังไม่ชำระไม่แสดง) · pack → ship → ลูกค้ารับ → ออเดอร์ `completed` · ข้ามขั้น/กดซ้ำ 409 · auto-deliver ผ่าน internal endpoint (signature ผิด 401) · อีเมลส่งของอยู่ใน outbox · audit
  - แจ้งเตือน: ชำระแล้วสมาชิกร้านได้ `order.new` + อีเมล · ขายจนต่ำกว่าเกณฑ์ได้ `stock.low` ครั้งเดียว · อ่านแล้ว count ลด · ผู้ใช้อื่นอ่านของคนอื่นไม่ได้
- **E2E (`e2e/seller-orders.spec.ts`, desktop + มือถือ):** ผู้ขายสร้างคูปอง → ลูกค้าใส่โค้ดในตะกร้า เห็นส่วนลด → checkout + ชำระ mock → ผู้ขายเห็นกระดิ่ง + ออเดอร์ใหม่ → แพ็ก → ส่งพร้อมเลขพัสดุ → ลูกค้าเห็นเลขพัสดุและกดรับ → ออเดอร์สำเร็จ · โค้ดผิดแสดงเหตุผล · teardown ลบคูปอง/ออเดอร์ของ e2e
- ตรวจ `catalog.spec`/`checkout.spec` เดิมยังผ่าน (ยอดเงินไม่เปลี่ยนเมื่อไม่มีคูปอง)

## ขั้นที่ 9: เอกสารและ commit
- `docs/phases/phase-5b.md` (แผนนี้), ER diagram, ADR (คูปองในลำดับเงิน + การเกลี่ย, จอง/ปลดคูปองตามวงจรออเดอร์, 1 seller order = 1 shipment + ปิดอัตโนมัติ 7 วัน, แจ้งเตือนในแอป + อีเมลออเดอร์ใหม่)
- `progress.md`, roadmap (5B ✅, Phase 6 ถัดไป), `activeContext.md`, `systemPatterns.md`, `techContext.md`, README (คูปองตัวอย่างจาก seed)
- ถามผู้ใช้ก่อน commit

## ไฟล์หลัก
- `packages/db/src/schema/{orders,cart}.ts` + ไฟล์ใหม่ `coupons.ts`, `shipping.ts`, `notifications.ts` · `packages/db/src/coupons.ts` · migration ใหม่ · seed
- `packages/contracts/src/{cart,checkout,orders,seller-orders,coupons,notifications}.ts`
- `apps/api/src/modules/pricing/index.ts`, `checkout/queries.ts`, `orders/{place,queries,routes,emails}.ts`, `payments/settle.ts`, `cart/{queries,routes}.ts`, `seller/{orders,coupons,routes}.ts`, `coupons/*`, `notifications/*`, `internal/routes.ts`
- `apps/worker/src/jobs/{maintenance,shipments}.ts`
- `apps/web/src/app/[locale]/seller/{orders,coupons,notifications}/**`, `account/orders/[id]`, `components/{cart,checkout,seller}/*`, messages
- **ใช้ของเดิม:** `quoteOrder`/`allocate`/`vatIncluded`, `assertTransition` (`orders/state.ts`), `stock` primitives, `sellerContext`/`guarded`/`DomainError`, `audit()`, `enqueueOutbox()`, `email-layout.ts`, `verifyWebhookSignature`/`assertPayload` (internal route), `sellerGet`/`requireMe`/`NoAccess`, components `seller/ui.tsx`, E2E helpers `withDb`/`setRole`/`adminSession`

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- SQL: `orders.discount_amount` = ผลรวม seller orders, `seller_orders.coupon_amount` = ผลรวม `order_items.coupon_amount` · `coupons.used_count` = จำนวน redemption `reserved`+`redeemed` · ledger สต็อกตรง, `reserved` = 0
- Mailpit: อีเมลออเดอร์ใหม่ถึงผู้ขาย และอีเมลส่งของถึงลูกค้า (มีเลขพัสดุ)
- worker log เห็น `shipments.auto_deliver`
- เปิดด้วยตาที่ 1280px และ 375px: ตะกร้า/checkout พร้อมคูปอง, ออเดอร์ของร้าน, ใบแพ็ก (print preview), คูปอง, แจ้งเตือน, หน้าคำสั่งซื้อของลูกค้า · ใช้คีย์บอร์ดได้

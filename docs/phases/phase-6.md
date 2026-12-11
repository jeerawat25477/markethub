# Phase 6: หลังการขาย + Ledger (ยกเลิก, คืนสินค้า/คืนเงิน, รีวิว, ยอดเงินผู้ขาย)

## Context
Phase 5B commit แล้ว (`d34b0ab`): ผู้ขายส่งของได้ ลูกค้ากดรับได้ แต่ยังขาดทุกอย่างหลังการขาย
- ยกเลิกหลังจ่ายเงิน คืนสินค้า และคืนเงินบางส่วน ยังทำไม่ได้ (ตอนนี้มีแค่ refund อัตโนมัติทั้งออเดอร์ใน `settle()`)
- รีวิวยังไม่มี: `products.rating_avg/rating_count` เป็น 0 ทั้งหมด · `sold_count` ไม่เคยถูกเพิ่ม
- ผู้ขายยังไม่เห็นยอดขาย ค่าธรรมเนียม และยอดคงเหลือ (Master Prompt §6: Ledger ตรวจย้อนหลังได้ แยกยอดขาย/ค่าธรรมเนียม/Refund/ยอดจ่ายออก **ห้ามจำลองว่าโอนเงินจริง**)
- §5.3 รีวิวจากผู้ซื้อจริง · §5.6 รีวิวสินค้าที่ซื้อแล้ว, ขอคืนสินค้าและติดตามการคืนเงิน · §9 `reviews`, `returns`, `return_items`, `seller_ledger_entries`

**ตัดสินใจกับผู้ใช้แล้ว (2026-12-11)**
- ค่าธรรมเนียม = **% เดียวทั้งแพลตฟอร์มของยอดสินค้าหลังส่วนลด/คูปอง** (ไม่คิดจากค่าส่ง) · คืนค่าธรรมเนียมตามสัดส่วนเมื่อคืนเงิน
- คืนสินค้า = **ผู้ขายอนุมัติ + ลูกค้าส่งของกลับพร้อมเลขพัสดุ** → ผู้ขายกดได้รับของ → คืนเงิน (mock) + คืนสต็อก · ขอได้ภายใน 7 วันหลังได้รับ
- ลูกค้า **ยกเลิกเองได้ก่อนร้านแพ็ก** (ทีละร้าน) คืนเงินทันที · ผู้ขายยกเลิกได้ก่อนส่ง (ต้องมีเหตุผล)
- ยอดผู้ขาย **"รอดำเนินการ" จนพ้นช่วงคืน 7 วันหลังได้รับ แล้วเป็น "พร้อมถอน"** · มีรายงานกระทบยอด + CSV · ไม่มีปุ่มโอน (admin บันทึก payout ที่โอนนอกระบบใน Phase 7)

**ค่าเริ่มต้นที่ผมเลือก (แก้ได้ตอนอนุมัติแผน)**
- อัตราค่าธรรมเนียม 5% (`COMMISSION_RATE_BPS=500` ใน env/config) และ **snapshot ไว้ใน `seller_orders`** ตอนสั่งซื้อ เปลี่ยนอัตราภายหลังไม่กระทบออเดอร์เก่า
- คืนสินค้าไม่คืนค่าส่ง (ยกเลิกทั้งร้านก่อนส่ง คืนค่าส่งด้วย) · คูปอง: ยกเลิก → คืนสิทธิ์ (`couponUses.release`), คืนสินค้า → ไม่คืนสิทธิ์
- รีวิว 1 ครั้งต่อรายการสินค้าที่ได้รับแล้ว (คะแนน 1–5 + ข้อความ) แก้ได้ · ผู้ขายตอบได้ 1 ครั้ง · ยังไม่มีรูปในรีวิว
- ขอคืนแบบข้อความ + เหตุผลจากรายการ (ยังไม่มีแนบรูป) · ผู้ขายไม่ตอบคำขอ → admin จัดการใน Phase 7

**ไม่อยู่ใน 6:** การโอนเงิน/บันทึก payout (Phase 7 admin), ข้อพิพาท/admin ตัดสินคำขอคืน, ตั้งค่าอัตราค่าธรรมเนียมผ่านหน้าเว็บ, รูปในรีวิว/คำขอคืน

---

## ขั้นที่ 1: Schema + state machines
| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `seller_orders` (แก้) | + `commission_bps`, `commission_amount` (snapshot ตอนสั่ง), `cancelled_at`, `cancel_reason`, `cancelled_by` (`customer`/`seller`), `released_at` (ยอดพ้นช่วงรอแล้ว) |
| `refunds` (แก้) | + `seller_order_id`, `return_id` (nullable) · ยอดคืนรวมต่อ payment ≤ `payments.amount` (ตรวจใน transaction) |
| `returns` | `seller_order_id`, `order_id`, `user_id`, `status`, `reason` (`damaged`/`wrong_item`/`not_as_described`/`changed_mind`/`other`), `note`, `reject_reason`, `return_carrier`, `return_tracking`, `refund_amount`, `restocked`, เวลาแต่ละขั้น · check เหตุผล/ยอด |
| `return_items` | `return_id`, `order_item_id`, `quantity`, `amount` · รวมที่คืนต่อ order_item ≤ จำนวนที่ซื้อ (ตรวจใน tx) |
| `reviews` | `product_id`, `order_item_id` (unique), `user_id`, `rating` 1–5, `body`, `seller_reply`, `replied_at`, `status` (`visible`/`hidden`), timestamps · index `(product_id, created_at)` |
| `seller_ledger_entries` | `store_id`, `seller_order_id`, `return_id`/`refund_id` (nullable), `type` (`sale`/`commission`/`refund`/`commission_reversal`/`release`/`payout`/`adjustment`), `bucket` (`pending`/`available`), `amount` (มีเครื่องหมาย), `currency`, `created_at` · **append-only** (ไม่มี `updated_at`, ไม่มี update/delete ในโค้ด) · unique `(seller_order_id, type)` สำหรับ `sale`/`commission`/`release` กันเขียนซ้ำ |

- **Ledger แบบ 2 ถัง ไม่แก้แถวเดิม:** ตอนชำระ `sale` (+ยอด seller order) และ `commission` (−) ลงถัง `pending` · พ้นช่วงรอ → `release` 2 แถว (pending −สุทธิ, available +สุทธิ) · คืนเงินก่อน release หักจาก `pending` หลัง release หักจาก `available` (ติดลบได้ แสดงชัด) · ยอดคงเหลือ = `sum(amount) group by bucket`
- State machines (`apps/api/src/modules/orders/state.ts` + unit test):
  - fulfillment: `unfulfilled|packed → cancelled`
  - order: `processing → cancelled` · ออเดอร์ `cancelled` เมื่อทุก seller order ยกเลิก, `completed` เมื่อที่เหลือ delivered
  - payment: `succeeded → partially_refunded → refunded`, `succeeded → refunded`
  - return (ใหม่): `requested → approved|rejected|cancelled` · `approved → shipped_back` · `shipped_back → received` · `received → refunded`
- migration ผ่าน `bun run db:generate` · ไม่ backfill ledger ของออเดอร์ dev เก่า (seed ไม่มีออเดอร์ · ER diagram อัปเดต)

## ขั้นที่ 2: เงิน: ค่าธรรมเนียมและยอดคืน (`apps/api/src/modules/pricing`)
- pure ใหม่: `commission(itemsAfterDiscounts, bps)` = half-up · `returnAmounts(items, quantities)` = ต่อรายการ `(lineTotal − couponShare)` × qty/qtyซื้อ เกลี่ยด้วย `allocate()` ให้รวมตรงทุกสตางค์และคืนครบเมื่อคืนทั้งหมด · `commissionReversal(refundItems, bps)` ปรับให้รวมแล้วไม่เกินค่าธรรมเนียมเดิม
- `placeOrder` บันทึก `commission_bps/amount` ต่อร้าน
- unit test: ขอบปัดเศษ, คืนทีละชิ้นจนครบ = คืนทั้งหมด, ค่าธรรมเนียมคืนสะสมไม่เกินของเดิม, คูปองลดยอดคืน
- ADR: ค่าธรรมเนียม + ลำดับยอดคืน

## ขั้นที่ 3: Ledger (`packages/db/src/ledger.ts` แบบ `stock`/`couponUses` + `apps/api/src/modules/ledger`)
- primitive `ledger.recordSale(tx, sellerOrderId)`, `ledger.recordRefund(tx, {sellerOrderId, refundId, returnId?, amount, commissionBack})`, `ledger.release(tx, sellerOrderId)` เลือกถังจาก `released_at` เอง
- เรียกใน `settle()` ตอนชำระสำเร็จ (พร้อมเพิ่ม `products.sold_count`) · ทุกการคืนเงินผ่าน helper เดียว `refundSellerOrder(tx, …)` (`modules/refunds/`): mock `paymentProvider.refund` → `refunds` → payment status → ledger → audit → outbox อีเมลลูกค้า
- worker cron `ledger.release` (ทุกชั่วโมง) → internal endpoint ที่เซ็น HMAC `POST /api/internal/jobs/ledger-release` (ADR-034) ปล่อย seller order ที่ `delivered_at + 7 วัน ≤ now` ไม่มีคำขอคืนค้าง และยังไม่ release · ทีละ batch
- ADR: ledger 2 ถัง + ช่วงรอ + ไม่จำลองการโอน

## ขั้นที่ 4: ยกเลิกหลังชำระ
- ลูกค้า `POST /api/orders/:id/seller-orders/:soId/cancel { reason }` เฉพาะ `unfulfilled` · ผู้ขาย `POST /api/seller/orders/:id/cancel { reason }` เมื่อ `unfulfilled|packed`
- ใน tx เดียว (lock seller order): fulfillment → `cancelled` → คืนสต็อก `stock.adjust` reason ใหม่ `cancel` (movement) → `couponUses.release` ของ seller order → `refundSellerOrder` เต็มยอดร้าน (รวมค่าส่ง) → ledger refund + คืนค่าธรรมเนียมทั้งหมด → ลด `sold_count` → ปรับสถานะออเดอร์ → แจ้งเตือนร้าน (`order.cancelled`, ADR-039 ในแอป) + อีเมลลูกค้า
- ซ้ำ/ผิดสถานะ 409 `wrong_state` · audit `order.cancel`

## ขั้นที่ 5: คืนสินค้า (`apps/api/src/modules/returns`)
- ลูกค้า: `POST /api/orders/:id/seller-orders/:soId/returns { items[{orderItemId, quantity}], reason, note }` ภายใน 7 วันหลัง `delivered_at` (เกิน 409 `return_window_closed`) · คำขอเปิดได้ 1 ใบต่อ seller order พร้อมกัน · `POST /api/returns/:id/ship-back { carrier, trackingNumber }` · `POST /api/returns/:id/cancel` · `GET /api/returns` (ของฉัน)
- ผู้ขาย: `GET /api/seller/returns?status=`, `GET /:id`, `POST /:id/approve`, `POST /:id/reject { reason }`, `POST /:id/receive { restock: boolean }` → คืนสต็อก (reason `return`) ถ้าเลือก → `refundSellerOrder` ยอด `return_items` → `refunded`
- ทุกขั้น `assertTransition("return")` + lock + audit · แจ้งเตือนร้าน `return.requested`/`return.shipped_back` (ในแอป) · อีเมลลูกค้าเมื่ออนุมัติ/ปฏิเสธ/คืนเงินแล้ว
- คำขอคืนค้างทำให้ `ledger.release` รอ

## ขั้นที่ 6: รีวิว (`apps/api/src/modules/reviews`)
- `GET /api/catalog/products/:slug/reviews?page=&rating=` (สาธารณะ, cache สั้น) + สรุปคะแนน/histogram
- `GET /api/account/reviews/pending` (รายการที่ได้รับแล้วแต่ยังไม่รีวิว) · `POST /api/reviews { orderItemId, rating, body }` เฉพาะเจ้าของ + seller order `delivered` · `PATCH /api/reviews/:id`
- ทุกการเขียนคำนวณ `products.rating_avg/rating_count` ใหม่จาก `reviews` ใน tx เดียวกัน (ไม่สะสมทีละขั้น จึงไม่เพี้ยน)
- ผู้ขาย: `GET /api/seller/reviews`, `POST /api/seller/reviews/:id/reply` (1 ครั้ง) · ซ่อนรีวิวเป็นงาน admin Phase 7

## ขั้นที่ 7: ยอดเงินผู้ขาย (`/api/seller/finance`)
- `GET /summary` → ถัง `pending`, `available`, ยอดขาย/ค่าธรรมเนียม/คืนเงินของเดือนที่เลือก
- `GET /entries?month=&page=` · `GET /report.csv?month=` รายงานกระทบยอดต่อ seller order (ยอดขาย, ค่าธรรมเนียม, คืนเงิน, สุทธิ, สถานะถัง) กันสูตร spreadsheet แบบเดียวกับ `errors.csv`
- ข้อความบนหน้าชัดเจน: "ยังไม่มีการโอนเงินอัตโนมัติ"

## ขั้นที่ 8: Web
- **ลูกค้า** `/account/orders/[id]`: ปุ่มยกเลิก (confirm dialog + เหตุผล) ต่อร้านที่ยังไม่แพ็ก · ปุ่มขอคืน (เลือกรายการ/จำนวน/เหตุผล) ภายในช่วง · สถานะคำขอคืน + ฟอร์มใส่เลขพัสดุส่งกลับ · ยอดคืนเงินแต่ละครั้ง · ปุ่มรีวิวต่อรายการที่ได้รับ
- `/account/returns` (รายการคำขอคืน) · `/account/reviews` (รอรีวิว + รีวิวของฉัน)
- **PDP**: สรุปดาว + histogram + รายการรีวิว (badge "ผู้ซื้อจริง", คำตอบร้าน, แบ่งหน้า) และ `aggregateRating` ใน structured data เมื่อมีรีวิว · การ์ดสินค้าแสดงดาวจริง
- **Seller Center**: `/seller/returns` (+ รายละเอียด: อนุมัติ/ปฏิเสธ/ได้รับของ + ติ๊กคืนสต็อก) · ปุ่มยกเลิกในหน้าออเดอร์ · `/seller/reviews` (ตอบ) · `/seller/finance` (การ์ดรอดำเนินการ/พร้อมถอน, ตาราง entries, ดาวน์โหลด CSV) · nav + แจ้งเตือนชนิดใหม่
- th/en ครบคู่ · `bun --bun next typegen`

## ขั้นที่ 9: Tests
- **Unit:** `commission`, `returnAmounts`, `commissionReversal`, state machine ใหม่ทุก transition
- **Integration:**
  - ledger: จ่ายแล้วได้ `sale` + `commission` ใน pending · release หลัง 7 วัน (ผ่าน internal endpoint, signature ผิด 401) · คำขอคืนค้างไม่ release · เรียกซ้ำไม่เขียนซ้ำ
  - ยกเลิก: ลูกค้าก่อนแพ็ก → คืนเงินเต็มร้าน, สต็อก/คูปองคืน, ledger สุทธิ 0, payment `partially_refunded` (หลายร้าน) / `refunded` (ร้านเดียว) · หลังแพ็ก 409 · ผู้ขายยกเลิกหลังส่ง 409 · ออเดอร์ของคนอื่น 404
  - คืนสินค้า: ครบวงจรคืนบางชิ้น → ยอดคืนตรง, สต็อก +, ค่าธรรมเนียมคืนตามสัดส่วน · เกินช่วง 7 วัน / จำนวนเกิน / คำขอซ้อน 409 · ร้านอื่น 404 · คืนหลัง release หักจาก available
  - รีวิว: เฉพาะผู้ซื้อที่ได้รับแล้ว, ซ้ำ 409, avg/count ถูกหลังแก้, ผู้ขายตอบได้ครั้งเดียว
  - ทุกเทสเช็ค: ผลรวม refunds ≤ payment, ผลรวม ledger ต่อ seller order = ยอดร้าน − ค่าธรรมเนียม − คืนเงิน + ค่าธรรมเนียมคืน, movements = inventory
- **E2E (`e2e/after-sales.spec.ts`, desktop + มือถือ):** ลูกค้ายกเลิกร้านหนึ่งก่อนแพ็ก เห็นยอดคืน · ออเดอร์อีกใบ ส่ง → ได้รับ → รีวิว 4 ดาว เห็นบน PDP → ขอคืน 1 ชิ้น → ผู้ขายอนุมัติ → ลูกค้าใส่เลขพัสดุ → ผู้ขายรับของ → เห็นยอดคืน · `/seller/finance` เห็นยอดรอดำเนินการ/ค่าธรรมเนียม/คืนเงิน และดาวน์โหลด CSV · teardown ลบ reviews/returns/ledger ของ e2e

## ขั้นที่ 10: เอกสารและ commit
- `docs/phases/phase-6.md`, ER diagram, ADR (ค่าธรรมเนียม snapshot + ยอดคืน, ledger 2 ถัง/ช่วงรอ/ไม่จำลองการโอน, ยกเลิกหลังชำระ, วงจรคืนสินค้า, รีวิวผู้ซื้อจริง + คำนวณคะแนนใหม่)
- `systemPatterns` (§ เงิน: ยอดคืน/ค่าธรรมเนียม, § ledger), `techContext`, `progress.md`, roadmap (6 ✅), `activeContext.md`, README (`COMMISSION_RATE_BPS` ใน `.env.example`)
- ถามผู้ใช้ก่อน commit

## ไฟล์หลัก
- `packages/db/src/schema/{orders,payments}.ts` + ใหม่ `returns.ts`, `reviews.ts`, `ledger.ts` · `packages/db/src/ledger.ts` · `stock.ts` (reason `cancel`/`return`) · migration ใหม่
- `packages/config` (`COMMISSION_RATE_BPS`) · `packages/contracts/src/{returns,reviews,finance}.ts` + แก้ `orders.ts`, `catalog.ts`
- `apps/api/src/modules/orders/{state,place,queries,routes}.ts`, `payments/settle.ts`, ใหม่ `refunds/`, `returns/`, `reviews/`, `ledger/`, `seller/{routes,finance}.ts`, `internal/routes.ts`, `pricing/index.ts`
- `apps/worker/src/jobs/maintenance.ts` (`ledger.release`)
- `apps/web/src/app/[locale]/{account/orders/[id],account/returns,account/reviews,seller/returns,seller/reviews,seller/finance,p/[slug]}` + components
- **ใช้ของเดิม:** `assertTransition`, `stock.adjust`, `couponUses.release`, `paymentProvider.refund` (`payments/provider.ts`), `allocate()`, `sellerContext`/`guarded`/`DomainError`, `audit()`, `enqueueOutbox()`, `email-layout.ts`, `notifyStore`, `signed()` ใน internal routes, CSV writer ของ imports, `<Dialog>`/`seller/ui.tsx`, E2E helpers + flow ร้าน/สินค้าใน `seller-orders.spec.ts`

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- SQL: ผลรวม `refunds` ต่อ payment ≤ `amount` · ledger ต่อ seller order ตรงสูตรข้างบน · ไม่มี `release` ซ้ำ · `rating_avg/count` = ค่าที่คำนวณจาก `reviews` · `sold_count` = ผลรวมที่ขายสุทธิ · movements = inventory, `reserved` = 0
- Mailpit: อีเมลยกเลิก/คืนเงิน, อนุมัติ/ปฏิเสธคำขอคืน · worker log/Redis เห็น `ledger.release`
- ตรวจด้วยตาที่ 1280px และ 375px: หน้าออเดอร์ลูกค้า (ยกเลิก/คืน/รีวิว), PDP รีวิว, Seller Center คืนสินค้า/รีวิว/การเงิน · คีย์บอร์ดใน dialog

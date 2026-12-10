# Phase 4: Checkout, Inventory, Mock Payment และ Order (MVP → ส่งข้อ 2.4)

## Context
Phase 3 (ตะกร้า + Wishlist) เสร็จแล้ว (commit `0b8c14b`) แต่ยังซื้อจริงไม่ได้: ปุ่มชำระเงินในตะกร้าและ PDP เป็นข้อความ "การชำระเงินจะเปิดให้ใช้ใน Phase ถัดไป"
Phase 4 ทำให้เส้นทางหลักครบ: ค้นหา → PDP → ตะกร้า → checkout → จ่าย mock → เห็นออเดอร์ และสต็อกลดถูกต้อง ครอบคลุม Master Prompt §5.5 (Checkout), §9 (ตาราง order/payment/inventory, snapshot, ประวัติสต็อก/เงิน), §10 (กัน oversell, จอง/ปลดจอง, จ่ายหลังหมดอายุ, state machine) และ ADR-002 (mock provider หลัง interface `PaymentProvider`)

**ตัดสินใจแล้วกับผู้ใช้ (2026-12-10):**
- จองสต็อก 15 นาที **ตอนกด "สั่งซื้อ"** (สร้าง order `pending_payment`) หน้า checkout แค่คำนวณยอด
- **ต้อง login** ก่อน checkout (ตะกร้า guest merge ให้แล้วจาก Phase 3)
- ค่าส่งต่อร้าน: **ธรรมดา ฿40 (ฟรีเมื่อยอดร้านนั้นครบ ฿500) · ด่วน ฿80** เก็บใน `shipping_methods` (Phase 7 แก้ได้)
- หน้าจ่ายเงินจำลอง **หน้าเดียว สำเร็จ/ล้มเหลว** มีป้าย "จำลองเท่านั้น" แล้วยิง webhook ที่มี signature

**ไม่อยู่ใน Phase 4:** คูปอง (Phase 5) · seller จัดการ fulfillment (Phase 5) · ยกเลิก/คืนสินค้าโดยลูกค้า (Phase 6) · หน้า admin ดู payment/movement (Phase 7) · payout ผู้ขาย

---

## ขั้นที่ 1: Schema (`packages/db/src/schema/{orders,inventory,payments,system}.ts`) + migration
| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `shipping_methods` | `store_id` (null = ค่ากลางของแพลตฟอร์ม), `code` (`standard`/`express`), ชื่อ th/en, `fee_amount`, `free_threshold_amount` (nullable), `eta_days_min/max`, `is_active` · unique `(store_id, code)` |
| `checkout_sessions` | `user_id`, `source` (`cart`/`buy_now`), `buy_now_variant_id` + `buy_now_quantity`, `address_id`, `shipping` jsonb `{storeId: code}`, `status` (`open`/`completed`), `expires_at` (1 ชม.) · check ว่า buy_now มี variant+จำนวน |
| `stock_reservations` | `order_id`, `variant_id`, `quantity`, `status` (`active`/`committed`/`released`), `expires_at` · index `(status, expires_at)` |
| `inventory_movements` | `variant_id`, `delta_on_hand`, `delta_reserved`, `reason` (`initial`/`reserve`/`release`/`sale`/`adjust`), `order_id` nullable, `created_at` (append-only) |
| `orders` | `number` (unique, เช่น `MH-261210-7K3Q`), `user_id`, `status`, `currency`, `subtotal/discount/shipping/vat/total_amount`, `shipping_address` jsonb (snapshot), `payment_expires_at`, `paid_at`, `cancelled_at`, `cancel_reason` |
| `seller_orders` | `order_id`, `store_id`, `store_name` (snapshot), `fulfillment_status`, `shipping_method` (snapshot code/ชื่อ/ค่าส่ง), ยอดย่อยทุกตัว |
| `order_items` | `seller_order_id`, `variant_id` (set null), snapshot `product_title`, `sku`, `options`, `image_key`, `regular_unit_amount`, `unit_amount`, `discount_amount`, `quantity`, `line_total_amount`, `vat_amount` |
| `payments` | `order_id`, `provider`, `provider_ref` (unique), `status`, `amount`, `currency` · partial unique: order ละ 1 payment ที่ `pending`/`succeeded` |
| `payment_events` | `payment_id`, `provider_event_id` (unique → webhook ซ้ำไม่ถูกประมวลผลซ้ำ), `type`, `payload` jsonb, `received_at` |
| `refunds` | `payment_id`, `amount`, `status`, `reason`, `provider_ref` |
| `idempotency_keys` | `user_id`, `key`, `scope`, `request_hash`, `response_status`, `response_body` jsonb, `created_at` · unique `(user_id, scope, key)` |
| `audit_logs` | `actor_type` (`user`/`system`), `actor_id`, `action`, `entity`, `entity_id`, `data` jsonb, `created_at` |

- เงินทุกคอลัมน์เป็น integer สตางค์ + check `>= 0` · status ทุกตัวมี check ตามค่าใน state machine
- seed: เพิ่ม `shipping_methods` กลาง 2 ตัว และเขียน movement `initial` ทุก variant (re-seed dev DB หลัง migrate)

## ขั้นที่ 2: State machine + pricing (pure, unit test)
- `apps/api/src/modules/orders/state.ts` (ไฟล์เดียว) ตาม `systemPatterns.md`: `canTransition(machine, from, to)` + `assertTransition()` สำหรับ Order / Payment / Fulfillment / Refund
- `modules/pricing` เพิ่ม `shippingFee(method, storeSubtotal)`, `vatIncluded(amount)` = half-up ของ `amount × 7 / 107`, `allocate(total, weights)` (เกลี่ยตามสัดส่วน ยกเศษให้รายการสุดท้าย) และ `quoteOrder(groups, shippingChoice)` → ยอดต่อร้าน/ต่อรายการ/รวม ตามลำดับ: ราคา × จำนวน → ส่วนลด flash deal → ค่าส่ง → VAT 7% รวมในราคา (แสดงแยก)

## ขั้นที่ 3: Checkout + Order API (`modules/checkout`, `modules/orders`, `{ auth: true }`)
| Route | ทำอะไร |
|---|---|
| `POST /api/checkout/sessions` | `{ source: "cart" }` หรือ `{ source: "buy_now", variantId, quantity }` → session (ที่อยู่ default + ส่งธรรมดาเป็นค่าเริ่มต้น) |
| `GET /api/checkout/sessions/:id` | quote: รายการแยกร้าน, ที่อยู่, ตัวเลือกส่งต่อร้าน, ยอด (สินค้า/ส่วนลด/ค่าส่ง/VAT/รวม) และ `blockers` (ราคาเปลี่ยนยังไม่รับทราบ, ของหมด/ไม่พอ/ปิดขาย, ไม่มีที่อยู่) |
| `PATCH /api/checkout/sessions/:id` | เปลี่ยน `addressId` (ต้องเป็นของตัวเอง) / วิธีส่งของร้าน |
| `POST /api/orders` | `{ sessionId }` + header **`Idempotency-Key`** (ไม่มี → 400) |
| `GET /api/orders` · `GET /api/orders/:id` | ประวัติ (แบ่งหน้า) และรายละเอียด (เฉพาะของตัวเอง ไม่ใช่ → 404) |

**สร้าง order (transaction เดียว):**
1. idempotency: insert key แบบ on conflict → ถ้ามีแล้วและ `request_hash` ตรง ตอบ response เดิม ต่างกัน → 422 · กำลังทำอยู่ → 409
2. คำนวณ quote ใหม่จาก DB (ไม่เชื่อ client) ถ้ามี blocker → 409 พร้อมรายการ
3. จองทีละ variant (เรียงตาม id กัน deadlock): `UPDATE inventory SET reserved = reserved + q WHERE variant_id = v AND on_hand - reserved >= q` ถ้าไม่ได้แถว → rollback ทั้งหมด → 409 `OUT_OF_STOCK`
4. เขียน `stock_reservations` (TTL 15 นาที), `inventory_movements` (`reserve`), `orders` + `seller_orders` + `order_items` (snapshot), `payments` (`pending`) ผ่าน `PaymentProvider.createPayment()` → ได้ `redirectUrl`
5. session → `completed` · บันทึก response ใน idempotency key · ตอบ `{ orderId, number, paymentUrl }`
- rate limit การสั่งซื้อต่อ user (ADR-007) · ตะกร้ายังไม่ถูกลบจนจ่ายสำเร็จ

## ขั้นที่ 4: Payment (`modules/payments`)
- `PaymentProvider` interface: `createPayment(order) → { providerRef, redirectUrl }`, `verifyWebhook(headers, rawBody) → ProviderEvent`, `refund(payment, amount)` · เลือกด้วย env `PAYMENT_PROVIDER=mock` (ตัวเดียวตอนนี้)
- **Mock gateway** (จำลองฝั่ง provider, ปิดใน production ถ้าไม่ได้ตั้ง mock):
  - web หน้า `/pay/mock/[ref]` แสดงยอด, เลขออเดอร์, เวลาที่เหลือ และป้าย "ระบบจำลอง ไม่มีการตัดเงินจริง" + ปุ่ม "จ่ายสำเร็จ" / "จ่ายไม่สำเร็จ"
  - `POST /api/payments/mock/:ref/complete { outcome }` → ใส่ outbox `payment.mock_webhook` → worker ยิง `POST /api/payments/webhook/mock` พร้อม `X-Mock-Signature: t=<ts>,v1=<HMAC-SHA256(secret, ts.body)>` (retry ด้วย BullMQ) · กดซ้ำหลังผลสุดท้าย → 409
- **Webhook** `POST /api/payments/webhook/:provider`: ตรวจ signature + เวลาไม่เกิน 5 นาที (ผิด → 401) → insert `payment_events` on conflict do nothing (ซ้ำ → 200 เฉยๆ) → lock payment `FOR UPDATE` แล้ว:
  - **สำเร็จ + การจองยัง active:** `on_hand -= q, reserved -= q` (conditional) · reservation `committed` · movement `sale` · order `paid` · ลบรายการที่ซื้อออกจากตะกร้า (source cart) · outbox อีเมลยืนยัน
  - **สำเร็จหลังการจองหมดอายุ (ปลดแล้ว):** ลองตัดสต็อกใหม่ด้วย conditional update ทุกรายการ → ได้ครบ = `paid` · ไม่ได้ = `refunds` อัตโนมัติผ่าน provider (payment `refunded`) + order `cancelled` (`out_of_stock_after_payment`) + `audit()` + อีเมลแจ้ง
  - **ล้มเหลว:** payment `failed` · ปลดการจอง (movement `release`) · order `cancelled` (`payment_failed`) · ของยังอยู่ในตะกร้าให้สั่งใหม่ได้
- ทุก transition ผ่าน `assertTransition()` · `audit()` helper (`apps/api/src/lib/audit.ts`) บันทึก refund/ยกเลิกอัตโนมัติ

## ขั้นที่ 5: Worker
- คิว `maintenance` เพิ่ม job `reservations.release` ทุก 1 นาที: เลือก reservation `active` ที่ `expires_at < now()` ด้วย `FOR UPDATE SKIP LOCKED` แล้ว**ตรวจสถานะ order และเวลาจาก DB อีกครั้ง**ก่อนปลด (`reserved -= q`, movement `release`) · order ยังเป็น `pending_payment` (provider อาจยังจ่ายช้าได้ → ใช้นโยบายจ่ายหลังหมดอายุด้านบน) หน้า mock จะไม่ให้จ่ายแล้ว
- job `orders.expire` ทุก 15 นาที: order `pending_payment` ที่เลย `payment_expires_at` + 1 ชม. → `cancelled` (`payment_timeout`), payment `failed`
- outbox route ใหม่ `payment.mock_webhook` และอีเมล `order.confirmed` / `order.refunded` (template th/en ผ่าน `email.send` เดิม)

## ขั้นที่ 6: Web
- **ตะกร้า:** ปุ่ม "ดำเนินการชำระเงิน" (ปิดพร้อมเหตุผลถ้า `hasIssues`) → guest ไป sign-in `?next=/cart` · member สร้าง session → `/checkout/[sessionId]`
- **PDP `BuyBox`:** ปุ่ม **Buy Now** (session `buy_now` ไม่แตะตะกร้า) แทนข้อความ `checkoutSoon`
- **`/checkout/[id]`** (render ต่อ request, `private, no-store`): เลือกที่อยู่จากสมุด (+ ลิงก์เพิ่มที่อยู่แล้วกลับมา), radio วิธีส่งต่อร้าน (ราคา/ฟรี/ระยะเวลา), รายการต่อร้าน, สรุป (สินค้า, ส่วนลด, ค่าส่ง, รวม, "รวม VAT 7% แล้ว ฿x"), แสดง blockers · ปุ่ม "สั่งซื้อ" สร้าง `Idempotency-Key` ครั้งเดียวต่อการโหลดหน้า ปิดปุ่มระหว่างส่ง
- **`/pay/mock/[ref]`** ตามขั้นที่ 4 → กลับ `/account/orders/[id]?placed=1` แสดง "กำลังยืนยันการชำระเงิน" แล้ว refresh จนสถานะเปลี่ยน → หน้าสั่งซื้อสำเร็จ
- **`/account/orders`** (รายการ + สถานะ badge) และ **`/account/orders/[id]`** (แยกร้าน, สถานะ fulfillment, ที่อยู่ snapshot, ยอดเงิน, สถานะจ่าย/คืนเงิน, ปุ่ม "ชำระเงิน" ถ้ายัง pending และยังไม่หมดเวลา)
- Header: ลิงก์ **"คำสั่งซื้อ" (Orders)** · `account-nav`/`AccountMenu` · `proxy.ts` เพิ่ม `/checkout`, `/pay` ใน `PRIVATE` · ข้อความทั้งหมดใน `messages/{th,en}.json`
- `.env.example`: `PAYMENT_PROVIDER=mock`, `MOCK_PAYMENT_SECRET=<placeholder>` (+ `@repo/config` schema)

## ขั้นที่ 7: Tests
- **Unit:** state machine ทุก transition (ถูก/ผิด), `vatIncluded`, `allocate` (ผลรวมตรงทุกสตางค์), `shippingFee` (ขอบ ฿500), `quoteOrder`, signature (ถูก/ผิด/หมดเวลา)
- **Integration:**
  - **concurrency:** 20 request พร้อมกัน กับ variant ที่เหลือ 5 → ได้ order 5 ใบพอดี ที่เหลือ 409 · `reserved` = 5 · `on_hand - reserved` ไม่ติดลบ · movements รวมตรงกับ inventory
  - Idempotency-Key ซ้ำ → order เดียวและ response เดิม · key เดิม body ต่าง → 422 · ไม่มี key → 400
  - blockers: ราคาเปลี่ยนยังไม่รับทราบ / ของหมด → 409 · ที่อยู่ของคนอื่น → 404
  - webhook: signature ผิด 401 · event ซ้ำไม่ตัดสต็อกซ้ำ · สำเร็จ → on_hand ลด, reserved คืน, order `paid`, ตะกร้าถูกลบรายการ, outbox อีเมล · ล้มเหลว → ปลดจอง + `cancelled`
  - หมดอายุ: `reservations.release` ปลดเฉพาะที่หมดเวลาจริง · จ่ายหลังหมดอายุ + ยังมีของ → `paid` · ของหมดแล้ว → refund อัตโนมัติ + audit log
  - ยอดเงิน order (ค่าส่งฟรีเมื่อครบ, ด่วน, VAT) ตรงกับ quote · order ของคนอื่น → 404
- **E2E (`e2e/checkout.spec.ts`, desktop + มือถือ):**
  - **Done ของ roadmap:** ค้นหา → PDP → Add to Cart → ตะกร้า → checkout (เลือกที่อยู่ + ส่งด่วน) → สั่งซื้อ → mock "จ่ายสำเร็จ" → หน้าสำเร็จ → `/account/orders` เห็นออเดอร์ → PDP สต็อกลดตามจำนวนที่ซื้อ
  - Buy Now → checkout มีชิ้นเดียว ตะกร้าไม่เปลี่ยน · mock "จ่ายไม่สำเร็จ" → order ยกเลิก ของยังอยู่ในตะกร้า · ดับเบิลคลิก "สั่งซื้อ" ได้ order เดียว
  - `/checkout`, `/pay` มี `private, no-store` · E2E เดิมผ่านทั้งหมด

## ขั้นที่ 8: เอกสารและ commit
- `docs/phases/phase-4.md` (แผนนี้), ER Diagram (ตารางใหม่ทั้งหมด), ADR: จองตอนสั่งซื้อ + นโยบายจ่ายหลังหมดอายุ, ค่าส่ง/VAT/การปัดเศษ, mock gateway + webhook ผ่าน worker, idempotency keys, Buy Now ด้วย checkout session
- `progress.md`, roadmap Phase 4 ✅ / Phase 5 ถัดไป, `activeContext.md`, กับดักใหม่ใน `techContext.md`, README (mock payment, env ใหม่)
- ถามผู้ใช้ก่อน commit

## ไฟล์หลัก
- `packages/db/src/schema/{orders,inventory,payments,system}.ts`, seed, migration · `packages/contracts/src/{checkout,orders}.ts` · `packages/queue` (routes ใหม่) · `packages/config` (env)
- `apps/api/src/modules/{checkout,orders,payments,pricing}/*`, `apps/api/src/lib/{audit,idempotency}.ts`, `app.ts`
- `apps/worker/src/jobs/{maintenance,payments,email}.ts`
- `apps/web/src/app/[locale]/{checkout/[id],pay/mock/[ref],account/orders,account/orders/[id]}/*`, `components/{checkout,orders}/*`, `buy-box.tsx`, `cart-view.tsx`, header, `proxy.ts`, messages
- **ใช้ของเดิม:** `loadLines`/`VARIANT_NOW`/`VARIANT_JOINS`/`lineState` (cart), `effectivePrice`/`cartSummary` (pricing), `enqueueOutbox` (`lib/outbox.ts`), `authPlugin` + `guarded()`, สมุดที่อยู่และ `geo` (account), `apiGet`/`apiSend`, `Price`, helper test `Client`/`verifiedClient` (`apps/api/src/testing/client.ts`) และ E2E `createVerifiedUser`/`otherSession`

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- SQL ตรวจหลัง E2E: `on_hand` ของ variant ที่ซื้อลดตามจำนวน และ `sum(inventory_movements)` ต่อ variant ตรงกับ `inventory`
- worker log เห็น `reservations.release` และ `payment.mock_webhook` ทำงาน · `curl -I` `/checkout/...` ใน production ได้ `private, no-store`
- เปิดด้วยตาที่ 1280px และ 375px: checkout, หน้าจ่าย mock, หน้าสำเร็จ, ประวัติ/รายละเอียดออเดอร์ และใช้คีย์บอร์ดได้ครบ

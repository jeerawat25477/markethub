# System Patterns

## สถาปัตยกรรม
Modular monolith บน Bun workspaces (เป้าหมายตาม master-prompt §8)

```
browser ──► web (Next 16, :3000) ──rewrite /api/*──► api (Elysia, :4000) ──► Postgres 18
                                                         │  └─ outbox_events ─┐
                                                         └─► S3 (MinIO/R2)    ▼
                                              worker (BullMQ) ◄── Redis 8 ◄── outbox dispatcher
```

| Workspace | หน้าที่ | สถานะ |
|---|---|---|
| `apps/web` | UI ทั้งหมด (storefront/account/seller/admin) | มีแล้ว |
| `apps/api` | HTTP API, Better Auth, business logic, **เขียน DB ที่เดียว** | มีแล้ว |
| `apps/worker` | BullMQ workers + outbox dispatcher | Phase 0 (ตอนนี้อยู่ที่ `apps/api/src/worker.ts`) |
| `packages/db` | Drizzle schema, migrations, client | มีแล้ว |
| `packages/{config,auth,storage,queue,contracts,ui}` | ตาม §8 | Phase 0 |

โค้ด API แยกตาม domain ไว้ใน `apps/api/src/modules/<domain>/` (catalog, cart, checkout, orders, payments, seller, admin, pricing)

## กฎความเป็นเจ้าของ
- Elysia เป็นเจ้าของ business logic และการเขียน DB ส่วน Next ทำแค่ render และเรียก API ผ่าน Eden Treaty
- Server Actions และ Client Components ต้องไม่แตะ DB หรือ secret
- Request/response schema อยู่ใน `packages/contracts` (TypeBox / `t` ของ Elysia) และ DTO ต้องแยกจาก Drizzle model
- Same-origin: Next rewrite `/api/*` → api ทั้ง dev และ prod ทำให้ cookie ของ Better Auth อยู่ origin เดียว
- หน้า account/cart/checkout ตอบ `Cache-Control: no-store` และห้ามใช้ static/ISR

## เงิน
- เก็บเป็น integer หน่วยสตางค์ คู่คอลัมน์ `currency` (ค่าเริ่มต้น `THB`) และห้ามใช้ float/`numeric` ในการคำนวณ
- คำนวณใน `apps/api/src/modules/pricing` ที่เดียว ไม่เชื่อยอดที่ client ส่งมา
- ลำดับ: ราคาต่อหน่วย × จำนวน → หักส่วนลดระดับสินค้า → หักคูปองระดับร้าน/ออเดอร์ → บวกค่าส่ง → VAT 7% แบบรวมในราคา (แสดงแยก)
- การปัดเศษ: เกลี่ยส่วนลดตามสัดส่วน ปัดแบบ half-up และยกเศษที่เหลือให้รายการสุดท้าย เพื่อให้ผลรวมตรงทุกสตางค์
- Order เก็บ snapshot ของชื่อ/SKU/ราคา/ส่วนลด/ภาษี/ที่อยู่ ณ ตอนซื้อ

## สต็อกและความสอดคล้องของข้อมูล
- `inventory` แยก `on_hand`, `reserved` และ available = on_hand − reserved
- จองด้วย conditional update ใน transaction: `UPDATE inventory SET reserved = reserved + :q WHERE variant_id = :v AND on_hand - reserved >= :q` แล้วเช็คจำนวนแถวที่ถูกแก้
- ทุกการเปลี่ยนสต็อกต้องเขียน `inventory_movements` ทุกการเปลี่ยนเงินฝั่งผู้ขายต้องเขียน `seller_ledger_entries` (append-only)
- Reservation มี TTL 15 นาที worker ที่ปลดการจองต้องอ่านสถานะและเวลาจาก DB ทุกครั้ง
- จ่ายสำเร็จหลังการจองหมดอายุ: ลองจองใหม่ ถ้าไม่ได้ให้ refund อัตโนมัติ
- Redis lock ใช้เสริมได้ แต่ห้ามเป็นกลไกเดียวที่กันสต็อกติดลบ
- งาน async ส่งผ่าน **Outbox**: เขียน `outbox_events` ใน transaction เดียวกับข้อมูล แล้ว dispatcher จึงส่งต่อเข้า BullMQ
- การสร้าง order และการจ่ายเงินใช้ header `Idempotency-Key` ร่วมกับตาราง `idempotency_keys`

## State machines (ไฟล์เดียว + unit test)
- Order: `pending_payment → paid → processing → completed` · `pending_payment|paid → cancelled`
- Payment: `pending → succeeded | failed` · `succeeded → refunded`
- Fulfillment (ต่อ seller_order): `unfulfilled → packed → shipped → delivered`
- Refund: `requested → approved → succeeded` · `requested → rejected`

## UI
- Header สีเข้ม ช่องค้นหาใหญ่ CTA สีเด่น พื้นเทาอ่อน และการ์ดสินค้าสีขาว
- สี ระยะห่าง ขอบ และเงา ใช้ design tokens เป็น CSS variables ใน `apps/web/src/app/globals.css`
- แบรนด์ (ชื่อ/โลโก้/สี/ข้อมูลบริษัท) อยู่ใน `brand.config.ts` ที่เดียว
- ทุกหน้าต้องมี loading (skeleton), empty, error และ success (toast) state
- ค้นหาภาษาไทยใช้ `pg_trgm` + GIN เพราะ `tsvector` ตัดคำไทยไม่ได้

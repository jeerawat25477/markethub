# Phase 7A: Admin ดูแลธุรกรรม

> แผนที่อนุมัติแล้ว (2026-12-11) · Phase 7B (ตั้งค่าร้านค้า: หมวด/แบรนด์, banner, flash deal + ดูแลคูปองร้าน, ค่าส่ง/ภาษี/ค่าธรรมเนียม, export CSV) วางแผนแยกหลัง 7A commit


## Context
Phase 6 commit แล้ว (`bdd426e`). Admin ตอนนี้มีแค่หน้าอนุมัติคำขอเปิดร้าน (`/admin/seller-applications`) แต่ master prompt §7 ต้องการ Dashboard เต็ม และงานที่ค้างจาก Phase 6 ต้องมี admin มาทำต่อ: บันทึก payout, คำขอคืนที่ร้านไม่ตอบ, ซ่อนรีวิว
- ผู้ขายกด "เผยแพร่" ตอนนี้ขึ้นร้านทันที (`draft → active` ใน `seller/products.ts`) แม้ schema มี `pending_review`/`rejected` อยู่แล้ว
- role/permission เป็น map ในโค้ด (`packages/auth/src/permissions.ts`, admin ได้ทุกสิทธิ์) · Better Auth admin plugin มี `user.banned/ban_reason` แล้ว

**ตัดสินใจกับผู้ใช้แล้ว (2026-12-11)**
- แบ่ง **7A ดูแลธุรกรรม** (แผนนี้) และ **7B ตั้งค่าร้านค้า** (หมวด/แบรนด์/attribute, banner/หน้าแรก, flash deal + ดูแลคูปองร้าน, ค่าส่ง/ภาษี/ค่าธรรมเนียม, export CSV) วางแผนแยกหลัง 7A commit
- อนุมัติสินค้า **ก่อนขึ้นร้าน**: ผู้ขายส่งตรวจ → `pending_review` → admin อนุมัติ (`active`) หรือปฏิเสธพร้อมเหตุผล (`rejected`) · แก้สินค้าที่ขายอยู่ยังขายต่อได้ แต่ admin ระงับได้ทุกเมื่อ
- Role **คงที่ 3 ตัว** (ลูกค้า/ผู้ขาย/ผู้ดูแล) ในโค้ด · admin ค้นผู้ใช้ เปลี่ยน role ระงับ/ปลดระงับ และเห็นตารางสิทธิ์ของแต่ละ role
- โปรโมชันของ admin = flash deal + ดูแลคูปองร้าน (ไม่มีคูปองที่แพลตฟอร์มออกเงิน) → อยู่ใน 7B

**ค่าเริ่มต้นที่ผมเลือก (แก้ได้ตอนอนุมัติแผน)**
- สินค้าที่ `active` อยู่แล้ว (seed และของเดิม) ไม่ต้องตรวจซ้ำ · สินค้าที่ถูกปฏิเสธ ผู้ขายแก้แล้วส่งตรวจใหม่ได้ · admin "ระงับ" สินค้าที่ขายอยู่ = `rejected` พร้อมเหตุผล (หายจากหน้าร้าน ตะกร้าเดิมขึ้นว่าซื้อไม่ได้)
- ระงับร้าน = `stores.status = suspended` (ของเดิม: เขียนไม่ได้) + สินค้าทั้งร้านหายจากหน้าร้าน (catalog กรอง `stores.status = 'active'`) · ออเดอร์ที่จ่ายแล้วยังต้องส่งต่อ (pack/ship/ยกเลิก ทำได้)
- ระงับผู้ใช้ = `banned` + ลบ session ทั้งหมด (ออกจากระบบทันที) · ห้ามระงับ/ลด role ตัวเอง และต้องเหลือ admin อย่างน้อย 1 คน
- Payout = admin **บันทึก** ว่าโอนนอกระบบแล้ว (ยอด ≤ ยอดพร้อมถอน, เลขอ้างอิง, หมายเหตุ) → ledger `payout` ถัง `available` · ไม่มีการโอนจริง
- คำขอคืนที่ร้านไม่ตอบเกิน 3 วัน (`requested`) หรือไม่กดรับของเกิน 7 วันหลังส่งคืน (`shipped_back`): admin ทำแทนร้านได้ (อนุมัติ/ปฏิเสธ/รับของ+คืนเงิน) บันทึกว่า admin ทำ
- ซ่อนรีวิวพร้อมเหตุผล (คำนวณ rating ใหม่) และเลิกซ่อนได้
- Queue: ดูจำนวนงานทุกคิว, รายการ failed, retry ทีละงาน/ทั้งหมด (สิทธิ์ `queues:manage`)

**ไม่อยู่ใน 7A:** ทุกอย่างของ 7B ข้างบน · admin สั่งคืนเงิน/ยกเลิกออเดอร์เอง (ดูได้อย่างเดียว ยกเว้นคำขอคืนที่ค้าง) · role ที่แก้ได้ใน DB

---

## ขั้นที่ 1: Schema + สิทธิ์
- `products.reject_reason` (text, null) + check: มีเหตุผลเมื่อ `rejected` · `products.submitted_at`, `reviewed_at`, `reviewed_by`
- `seller_payouts`: `store_id`, `amount` (> 0), `currency`, `reference`, `note`, `created_by`, `created_at` · `seller_ledger_entries.payout_id` (FK, unique กับ type `payout`)
- `reviews.hidden_reason`, `hidden_at`, `hidden_by` (check สอดคล้องกับ `status = hidden`)
- `stores.suspended_reason`, `suspended_at`
- notifications เพิ่ม `product.approved`, `product.rejected`, `payout.recorded`
- state machine ใหม่ใน `orders/state.ts`: product `draft → pending_review → active | rejected` · `rejected → pending_review` · `active → rejected` (admin ระงับ) · `active|rejected|draft → archived` (ผู้ขาย) + unit test
- สิทธิ์ที่ใช้ (มีอยู่แล้ว): `catalog:manage` อนุมัติสินค้า/ซ่อนรีวิว, `users:manage`, `sellers:approve` ร้าน+payout, `orders:read:any`, `queues:manage` · เพิ่ม `finance:manage` สำหรับ payout
- migration ผ่าน `bun run db:generate`

## ขั้นที่ 2: อนุมัติสินค้า
- ผู้ขาย: ปุ่ม "เผยแพร่" → "ส่งตรวจ" (`draft|rejected → pending_review` ตรวจ `publishIssues` เดิม) · แสดงสถานะ "รอตรวจ" และเหตุผลที่ถูกปฏิเสธในหน้าสินค้าผู้ขาย
- Admin `GET /api/admin/products?status=pending_review|active|rejected&q=&store=` · `GET /:id` (ข้อมูลเต็ม รูป ตัวเลือก ราคา ร้าน) · `POST /:id/approve` · `POST /:id/reject {reason}` (ใช้ทั้งปฏิเสธและระงับ) → audit + แจ้งเตือนสมาชิกร้าน
- CSV import: สินค้าใหม่ยังเป็น draft (ของเดิม) ไม่กระทบ
- ปรับ E2E helper ที่เผยแพร่สินค้า (`seller.spec`, `seller-orders.spec`, `after-sales.spec`) ให้ admin อนุมัติ

## ขั้นที่ 3: ผู้ขายและผู้ใช้
- `GET /api/admin/stores?status=&q=` (ยอดขาย, จำนวนสินค้า, ยอดพร้อมถอน) · `GET /:id` · `POST /:id/suspend {reason}` · `POST /:id/reinstate` · ย้ายหน้าอนุมัติคำขอเปิดร้านเข้า layout ใหม่
- catalog/search/PDP/cart/checkout กรองร้าน `suspended` ออก (ตรวจใน `quoteOrder` ด้วย)
- `GET /api/admin/users?q=&role=&banned=` · `GET /:id` (ออเดอร์ล่าสุด, ร้าน) · `PATCH /:id/role {role}` · `POST /:id/ban {reason}` · `POST /:id/unban` · หน้า "สิทธิ์ของแต่ละ role" อ่านจาก `GRANTS` (export จาก `packages/auth`)
- ทุก action → `audit()`

## ขั้นที่ 4: ออเดอร์ เงิน และสต็อก (ดูได้)
- `GET /api/admin/orders?status=&q=&from=&to=` · `GET /:id` (seller orders, payment + events, refunds, returns, shipments, ledger ของแต่ละร้าน, audit ที่เกี่ยวข้อง)
- `GET /api/admin/payments`, `/refunds`, `/returns?status=&stale=1` (ค้างเกินกำหนด)
- `GET /api/admin/inventory/movements?variant=&reason=&order=` · `/reservations?status=active`
- คำขอคืนที่ค้าง: `POST /api/admin/returns/:id/approve|reject|receive` ใช้ `modules/returns/actions.ts` เดิม (เปิดให้ scope ไม่ผูกร้าน + เช็คว่าค้างเกินกำหนด) actor = admin

## ขั้นที่ 5: Payout, รีวิว, audit, queue
- `POST /api/admin/stores/:id/payouts {amount, reference, note}` ใน tx: lock ร้าน → ยอด available ≥ amount (409 `insufficient_available`) → `seller_payouts` + ledger `payout` → audit → แจ้งเตือนร้าน · `GET /api/admin/payouts` · ผู้ขายเห็น "โอนออก" ใน `/seller/finance` (มีอยู่แล้วใน types)
- `GET /api/admin/reviews?status=&q=` · `POST /:id/hide {reason}` · `POST /:id/unhide` → คำนวณ rating ใหม่ (`recompute` ใน `modules/reviews`)
- `GET /api/admin/audit-logs?entity=&action=&actor=&from=&to=` แบ่งหน้าด้วย cursor (`created_at, id`)
- `GET /api/admin/queues` (counts ของทุกคิวใน `QUEUES` + scheduler + outbox ที่ค้าง) · `GET /:name/failed` · `POST /:name/jobs/:id/retry` · `POST /:name/retry-failed` → audit

## ขั้นที่ 6: Dashboard
- `GET /api/admin/dashboard?days=30`: ยอดขาย (ชำระแล้ว − คืนเงิน), จำนวนออเดอร์, ลูกค้าใหม่, สินค้าที่ขายอยู่, ค่าธรรมเนียมรวม, ยอดต่อวัน 30 วัน, งานรอทำ (คำขอเปิดร้าน, สินค้ารอตรวจ, คืนสินค้าค้าง, failed jobs) · คำนวณจาก DB ตรง (ตามวันในเวลาไทย)
- กราฟยอดต่อวันเป็น SVG เบา ๆ (อ่าน skill `dataviz` ก่อนเขียน)

## ขั้นที่ 7: Web (`/admin/*`)
- layout ใหม่: sidebar (มือถือเลื่อนแนวนอน) แบบ Seller Center: ภาพรวม · สินค้ารอตรวจ · ร้านค้า (+คำขอเปิดร้าน) · ผู้ใช้ · ออเดอร์ · คืนสินค้า · การเงิน (payout) · รีวิว · สต็อก · Audit log · คิวงาน
- แต่ละหน้าใช้ `requireMe()` + `sellerGet()` (403 → `<NoAccess kind="admin"/>`) · ตาราง + filter ใน URL + แบ่งหน้า · dialog ยืนยันพร้อมเหตุผลสำหรับปฏิเสธ/ระงับ/ซ่อน/payout
- Header: ลิงก์ "ผู้ดูแลระบบ" ในเมนูบัญชีเมื่อมีสิทธิ์ · th/en ครบคู่ · `bun --bun next typegen`

## ขั้นที่ 8: Tests
- **Unit:** state machine สินค้า, ตัวคำนวณ KPI (ช่วงวันเวลาไทย)
- **Integration** (`admin.integration.test.ts`): ทุก route admin ตอบ 403 กับลูกค้า/ผู้ขาย · ส่งตรวจ → อนุมัติ → ขึ้นค้นหา / ปฏิเสธ → ไม่ขึ้น, ผู้ขายแก้แล้วส่งใหม่ · ระงับสินค้าที่อยู่ในตะกร้า → checkout ไม่ผ่าน · ระงับร้าน → สินค้าหาย, ออเดอร์จ่ายแล้วยังส่งได้ · ระงับผู้ใช้ → session หาย login ไม่ได้, ห้ามระงับตัวเอง/admin คนสุดท้าย · payout เกิน available 409, พร้อมกัน 2 ครั้งไม่ทำให้ติดลบ, ledger ถูก · ซ่อนรีวิว → rating ใหม่ถูก · admin จัดการคำขอคืนที่ค้าง (ยังไม่ค้าง 409) · retry failed job · audit มีทุก action
- **E2E** (`e2e/admin.spec.ts`, desktop + มือถือ): ผู้ขายส่งตรวจ → admin อนุมัติ → ลูกค้าเห็นสินค้า · admin ระงับร้าน → สินค้าหาย → ปลดระงับ · admin บันทึก payout → ผู้ขายเห็นใน `/seller/finance` · dashboard แสดงตัวเลข · audit log เห็นรายการ

## ขั้นที่ 9: เอกสารและ commit
- `docs/phases/phase-7a.md` (สำเนาแผนนี้), roadmap แยกแถว 7A/7B, ADR (อนุมัติสินค้าก่อนขึ้นร้าน, ระงับร้าน/ผู้ใช้, payout แบบบันทึก, admin ทำแทนร้านในคำขอคืนที่ค้าง, queue retry), ER diagram, systemPatterns, techContext, progress, activeContext
- ถามผู้ใช้ (ภาษาไทย) ก่อน commit

## ไฟล์หลัก
- `packages/db/src/schema/{catalog,ledger,reviews,seller}.ts` + `payouts` · `packages/auth/src/permissions.ts` · `packages/contracts/src/admin.ts` (ใหม่)
- `apps/api/src/modules/admin/` (ใหม่: `products, stores, users, orders, payouts, reviews, audit, queues, dashboard`) · แก้ `seller/products.ts`, `catalog/queries.ts` (กรองร้าน suspended), `checkout`/`pricing` (สินค้า/ร้านใช้ไม่ได้), `returns/actions.ts` (scope admin), `reviews/index.ts` (export `recompute`)
- `apps/web/src/app/[locale]/admin/**` + `components/admin/*` · แก้หน้าสินค้าผู้ขาย (ส่งตรวจ/เหตุผล), header account menu
- **ใช้ของเดิม:** `guarded`/`DomainError`, `audit()`, `notifyStore`, `assertTransition`, `ledger.balances`, `sellerGet`/`NoAccess`, `Panel`/`StatusPill`/dialog ของ `seller/ui.tsx`, `toCsv`, `createQueue` จาก `@repo/queue`, admin helpers ใน E2E (`adminSession`)

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- SQL: ทุก action ของ admin มี `audit_logs` · ledger ต่อร้าน `available` ไม่ติดลบเพราะ payout · `rating_avg/count` = ค่าจากรีวิวที่ `visible` · ไม่มีสินค้า `active` ของร้าน `suspended` โผล่ในค้นหา
- worker: สร้าง job ที่ล้มจริง (เช่นอีเมลไป host ที่ไม่มี) แล้ว retry จากหน้า admin
- ตรวจด้วยตาที่ 1280px และ 375px: dashboard, คิวสินค้ารอตรวจ, รายละเอียดออเดอร์, payout dialog, หน้าคิวงาน · คีย์บอร์ดใน dialog

---

## สิ่งที่ทำจริง (ต่างจากแผน)
- ใช้สิทธิ์ `finance:manage` กับ payout **และ** การทำแทนร้านในคำขอคืนที่ค้าง (`sellers:approve` ใช้กับระงับ/ปลดระงับร้าน)
- ผู้ขายถอนการส่งตรวจได้ (`pending_review → draft`) ผ่าน `/unpublish` เดิม · endpoint เผยแพร่เปลี่ยนชื่อเป็น `POST /api/seller/products/:id/submit`
- notifications เพิ่ม `store.suspended`, `store.reinstated` นอกเหนือจากแผน
- Dashboard ช่วงวัน 7/30/90 วัน (ค่าเริ่มต้น 30) นับวันตามเวลาไทย · กราฟแท่งสีเดียว (SVG) มี tooltip และตารางสำรอง
- หน้าเว็บ: `/admin` (ภาพรวม), `products`, `stores`, `seller-applications`, `orders`, `returns`, `payments` (การชำระ/การคืนเงิน), `payouts`, `reviews`, `inventory` (ความเคลื่อนไหว/การจอง), `users`, `roles`, `audit`, `queues`

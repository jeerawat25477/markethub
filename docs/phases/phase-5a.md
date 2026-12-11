# Phase 5A: Seller Center ส่วนที่ 1: สมัครเปิดร้าน, จัดการร้าน, สินค้า, รูป, สต็อก, CSV

## Context
Phase 4 (MVP) commit แล้ว (`4d21254`) ตอนนี้ร้านทั้งหมดมาจาก seed (`stores.owner_user_id` ว่าง) ไม่มีทางให้ผู้ใช้เปิดร้านหรือขายของเองได้
Master Prompt §6 (Seller Center) + §9 (`seller_applications`, `store_members`, `media_assets`, `audit_logs`) ต้องการ: สมัครเป็นผู้ขายแล้วรอ admin อนุมัติ, จัดการข้อมูลร้าน, เพิ่ม/แก้สินค้า, variant/SKU/รูป/ราคา/สต็อก และนำเข้า CSV พร้อมรายงานข้อผิดพลาด

**ตัดสินใจกับผู้ใช้แล้ว (2026-12-10):**
- **แบ่งเป็น 5A / 5B** ตรวจและ commit แยกกัน · แผนนี้คือ **5A** · 5B (ออเดอร์ของร้าน + tracking, แจ้งเตือน, คูปอง) จะวางแผนละเอียดหลัง 5A commit
- อนุมัติร้านผ่าน **หน้า admin ขั้นต่ำ** `/admin/seller-applications` (Phase 7 ขยายเป็น dashboard เต็ม)
- สินค้าใหม่ **ขายได้ทันทีเมื่อผู้ขายกดเผยแพร่** (`draft → active`) admin ระงับ/ตรวจย้อนหลังใน Phase 7
- (5B) คูปอง **1 โค้ดต่อร้านต่อออเดอร์**

**ไม่อยู่ใน 5A:** ออเดอร์ของร้าน/แพ็ก/tracking, notifications, คูปอง (5B) · ยอดขาย/ค่าธรรมเนียม/ledger (Phase 6) · admin dashboard เต็ม, จัดการหมวดหมู่/แบรนด์/attribute (Phase 7) · หน้าร้านสาธารณะ `/s/[slug]`

---

## ขั้นที่ 1: Schema + migration (`packages/db/src/schema/seller.ts` ใหม่ และแก้ catalog/media)
| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `seller_applications` | `user_id`, `store_name`, `store_slug`, `description`, `contact_phone`, `business_type` (`individual`/`company`), `status` (`pending`/`approved`/`rejected`), `reviewed_by`, `reviewed_at`, `reject_reason`, timestamps · partial unique: user มีคำขอ `pending` ได้ 1 ใบ · check slug `^[a-z0-9-]{3,40}$` |
| `store_members` | `store_id`, `user_id`, `role` (`owner`/`staff`), `created_at` · PK `(store_id, user_id)` · unique `user_id` (ตอนนี้ 1 คน 1 ร้าน) |
| `stores` (แก้) | + `logo_media_id`, `shipping_policy`, `return_policy`, `contact_email`, `contact_phone` · `owner_user_id` คงไว้ (seed ไม่มีเจ้าของ) |
| `media_assets` (แก้) | + `status` (`pending`/`ready`/`failed`), `thumb_key`, `store_id` (เจ้าของไฟล์ฝั่งร้าน) |
| `product_imports` | `store_id`, `created_by`, `file_key`, `status` (`queued`/`processing`/`completed`/`failed`), `total_rows`, `created_count`, `updated_count`, `error_count`, `errors` jsonb `[{row, column, message}]`, timestamps |

- `inventory_movements.reason` มี `adjust` แล้ว เพิ่ม `import` · re-seed dev DB หลัง migrate

## ขั้นที่ 2: สมัครเปิดร้าน + อนุมัติ (`apps/api/src/modules/sellers`)
| Route | สิทธิ์ | ทำอะไร |
|---|---|---|
| `POST /api/seller-applications` | login + ยืนยันอีเมล | สร้างคำขอ (slug ซ้ำกับร้าน/คำขอที่รอ → 409, มีคำขอรออยู่แล้ว → 409, เป็นผู้ขายแล้ว → 409) |
| `GET /api/seller-applications/mine` | login | สถานะคำขอล่าสุด (+ เหตุผลถ้าถูกปฏิเสธ แล้วยื่นใหม่ได้) |
| `GET /api/admin/seller-applications?status=` | `sellers:approve` | รายการคำขอ (แบ่งหน้า) |
| `POST /api/admin/seller-applications/:id/approve` | `sellers:approve` | transaction: lock คำขอ (`pending` เท่านั้น ไม่งั้น 409) → สร้าง `stores` (`active`) + `store_members` (`owner`) → `user.role = 'seller'` (ถ้ายังเป็น customer) → `audit()` → outbox อีเมลแจ้งผล |
| `POST /api/admin/seller-applications/:id/reject` | `sellers:approve` | `{ reason }` → `rejected` + audit + อีเมล |

- role อ่านจาก DB ทุก request (ไม่มี cookie cache) จึงมีผลทันทีหลังอนุมัติ
- สคริปต์ dev `bun run user:role <email> <customer|seller|admin>` (เขียน audit ด้วย actor `system`) ไว้ตั้ง admin คนแรก · README อธิบาย

## ขั้นที่ 3: Seller API (`apps/api/src/modules/seller`, `{ permission: "store:manage" }`)
- helper `sellerStore(user)` หา store จาก `store_members` ทุก request (ไม่มี/ร้าน `suspended` → 403) · ทุก query กรอง `store_id` สินค้าของร้านอื่น → 404
- **ร้าน:** `GET/PATCH /api/seller/store` ชื่อ, คำอธิบาย, โลโก้, นโยบายจัดส่ง/คืนสินค้า, ติดต่อ (slug แก้ไม่ได้หลังอนุมัติ)
- **สินค้า:** `GET /api/seller/products` (ค้น/กรองสถานะ/แบ่งหน้า), `POST` (สร้าง `draft`, slug สร้างจากชื่อ + suffix กันซ้ำ), `GET/PATCH /:id` (ชื่อ, คำอธิบาย, หมวดหมู่ใบ, แบรนด์, ข้อมูลจำเพาะจาก `attributes`), `POST /:id/publish` (ตรวจ: มีหมวด, variant ที่เปิดขาย ≥ 1, รูป ≥ 1 → `active`), `POST /:id/unpublish` (→ `draft`), `DELETE /:id` (→ `archived` ไม่ลบจริง)
- **Variant:** `POST /:id/variants`, `PATCH /variants/:vid` (SKU unique ทั้งระบบ → 409, ราคา > 0, compare-at > ราคา, ตัวเลือก color/size), ปิดขาย (`is_active=false`) แทนการลบ · ลบจริงได้เฉพาะ variant ที่ไม่เคยอยู่ในออเดอร์/ตะกร้า
- **สต็อก:** `POST /variants/:vid/stock { mode: "set"|"add", quantity, note }` ผ่าน primitive ใหม่ `stock.adjust()` ใน `@repo/db` (conditional: `on_hand + delta >= reserved` ไม่งั้น 409 `below_reserved`) + movement `adjust` + `audit()`
- ทุกการแก้ชื่อ/แบรนด์/หมวด/SKU เรียก `buildSearchText` (`packages/db/src/search.ts`, ADR-012) · ราคาเปลี่ยน, เผยแพร่/ซ่อน/เก็บ และสต็อก → `audit()` (`apps/api/src/lib/audit.ts`)
- หลังแก้สินค้า `revalidateTag`/cache: PDP cache 60 วิ (ADR-014) ยอมรับได้ บันทึกไว้ใน README

## ขั้นที่ 4: รูปสินค้า (presigned upload + worker ทำ thumbnail)
- `POST /api/seller/uploads/presign { purpose: "product_image"|"store_logo"|"import_csv", contentType, size }` ตรวจชนิด (jpeg/png/webp ≤ 5 MB, csv ≤ 2 MB) → key `public/stores/<storeId>/…` (รูป) หรือ `private/imports/<storeId>/…` (CSV) ใช้ `buildObjectKey` + `storage.presignUpload` เดิม
- `POST /api/seller/products/:id/images { key, alt }` → API `HEAD` object ตรวจขนาด/ชนิดจริง และ key อยู่ใต้ prefix ของร้าน → `media_assets` (`pending`) + `product_images` → outbox `media.process`
- worker คิว `media` (ใหม่) ใช้ **sharp** (มีใน `trustedDependencies` แล้ว) อ่านขนาด + ทำ thumbnail WebP 400px → อัปเดต `media_assets` (`ready`, width/height/thumb_key) ล้มเหลว → `failed` (BullMQ retry 3 ครั้ง)
- `PATCH /images/order`, `DELETE /images/:imageId` (ลบแถว + ลบไฟล์ผ่าน outbox) · การ์ดสินค้า/PDP ใช้ thumb เมื่อมี

## ขั้นที่ 5: นำเข้า CSV
- รูปแบบไฟล์ (UTF-8, มี header): `handle,title,category,brand,description,sku,color,size,price,compare_at,stock` 1 แถว = 1 variant แถวที่ `handle` เดียวกันรวมเป็นสินค้าเดียว · ราคาเป็นบาท (ทศนิยม 2 ตำแหน่ง) แปลงเป็นสตางค์ด้วย integer · มีไฟล์ตัวอย่างดาวน์โหลดได้
- parser CSV (RFC 4180, quote/escape, BOM) เขียนเอง เป็น pure function + unit test ใน `packages/contracts` (ไม่เพิ่ม dependency)
- `POST /api/seller/imports { key }` → `product_imports` (`queued`) + outbox `catalog.import` → worker เรียก `POST /api/internal/jobs/catalog-import/:id` ที่เซ็นด้วย HMAC (`INTERNAL_JOB_SECRET`, ใช้ `signWebhook`/`verifyWebhookSignature` เดิมใน `packages/queue`) → **logic และการเขียน DB อยู่ใน api** (ADR ใหม่)
- ตรวจทุกแถวก่อน: ช่องบังคับ, ราคา, หมวด/แบรนด์มีจริง, SKU ซ้ำในไฟล์หรือเป็นของร้านอื่น → error รายแถว · แถวที่ผ่านเขียนเป็น batch ใน transaction: SKU ของร้านเดิม → อัปเดต, ใหม่ → สร้าง (`draft`) · สต็อกเปลี่ยนผ่าน `stock.adjust` (movement `import`) · จำกัด 1,000 แถว
- `GET /api/seller/imports` ประวัติ + `GET /:id` ผล + `GET /:id/errors.csv` รายงาน error

## ขั้นที่ 6: Web
- **`/sell`**: อธิบายการขาย + ฟอร์มสมัคร (ต้อง login) แสดงสถานะคำขอ (รอ/ถูกปฏิเสธ + เหตุผล + ยื่นใหม่/อนุมัติแล้ว → ไป Seller Center)
- **`/admin/seller-applications`** (`sellers:approve`): ตารางคำขอ + ปุ่มอนุมัติ / ปฏิเสธ (dialog ใส่เหตุผล) · layout `/admin` เรียบ ๆ ให้ Phase 7 ต่อยอด
- **`/seller`** (layout + nav ด้านข้าง/ด้านบนบนมือถือ, ตรวจสิทธิ์ใน server ด้วย `requireMe` + permission): ภาพรวม (จำนวนสินค้าตามสถานะ, สต็อกใกล้หมด) · `/seller/products` (ตาราง + ค้น + กรองสถานะ) · `/seller/products/new` และ `/seller/products/[id]` (ข้อมูลหลัก, หมวด/แบรนด์, ข้อมูลจำเพาะ, ตาราง variant ราคา/สต็อก + dialog ปรับสต็อก, อัปโหลดรูปลากเรียงลำดับ, ปุ่มเผยแพร่/ซ่อน/เก็บ) · `/seller/imports` (อัปโหลด, ประวัติ, ดาวน์โหลด error) · `/seller/store` (ข้อมูลร้าน + โลโก้)
- Header/AccountMenu: ผู้ขายเห็น "Seller Center" · คนอื่นเห็น "ขายสินค้ากับเรา" (`/sell`) ใน footer และเมนูบัญชี · admin เห็นลิงก์ admin
- `proxy.ts`: เพิ่ม `seller|admin|sell` ใน `PRIVATE` · ข้อความทั้งหมดใน `messages/{th,en}.json` · ปุ่มสำคัญใช้ `useHydrated()`

## ขั้นที่ 7: Tests
- **Unit:** CSV parser (quote, ขึ้นบรรทัดใหม่ในช่อง, BOM, แถวว่าง), แปลงราคาบาท → สตางค์, ตรวจแถวนำเข้า, slugify ไทย/อังกฤษ, validation การเผยแพร่
- **Integration:**
  - สมัคร → admin อนุมัติ → role `seller` + ร้าน + member + audit + อีเมลใน outbox · ปฏิเสธพร้อมเหตุผลแล้วยื่นใหม่ได้ · อนุมัติซ้ำ 409 · customer เรียก admin route 403 · ยื่นซ้ำตอนรอ 409 · slug ซ้ำ 409
  - ผู้ขายแก้สินค้า/variant/สต็อกของร้านอื่นไม่ได้ (404) · customer เรียก seller route 403 · ร้าน `suspended` 403
  - สร้าง → เพิ่ม variant + รูป → เผยแพร่ → ค้นหาเจอ/PDP เปิดได้ · ขาดรูป/variant เผยแพร่ไม่ได้ (422) · SKU ซ้ำ 409
  - ปรับสต็อกต่ำกว่า reserved → 409 · movement `adjust` + audit · ผลรวม movements = inventory
  - CSV: ไฟล์ผสมแถวดี/เสีย → สร้าง/อัปเดตเฉพาะแถวดี, error ระบุแถว/คอลัมน์, SKU ของร้านอื่นเป็น error · เรียก internal endpoint โดยไม่มี signature → 401
  - รูป: key นอก prefix ของร้าน → 403 · media job ทำ thumbnail จริงกับ RustFS
- **E2E (`e2e/seller.spec.ts`, desktop + มือถือ):** สมัครเปิดร้านที่ `/sell` → admin (สร้างผ่าน helper ที่ตั้ง role ใน DB) อนุมัติ → ผู้ขายเข้า Seller Center → สร้างสินค้า + 2 variant + อัปโหลดรูป → เผยแพร่ → ลูกค้าค้นหาเจอ เพิ่มลงตะกร้าได้ · ปรับสต็อกแล้ว PDP/ API เห็นค่าใหม่ · นำเข้า CSV ที่มี 1 แถวเสีย → เห็นรายงาน error · customer เปิด `/seller` ถูกปฏิเสธ · teardown ลบร้าน/สินค้าทดสอบ (ปลดสต็อกก่อน)

## ขั้นที่ 8: เอกสารและ commit
- `docs/phases/phase-5a.md` (แผนนี้), ER Diagram (กลุ่มผู้ขาย + ตารางใหม่), ADR: การอนุมัติร้าน/role, เผยแพร่ทันที, รูป + worker thumbnail, CSV import ผ่าน internal endpoint ที่เซ็น, `stock.adjust`
- `progress.md`, roadmap (Phase 5 แยก 5A ✅ / 5B ถัดไป), `activeContext.md`, `techContext.md`, `systemPatterns.md`, README (`user:role`, env `INTERNAL_JOB_SECRET`, คิว `media`, รูปแบบ CSV) · `.env.example` + `@repo/config`
- ถามผู้ใช้ก่อน commit

## ไฟล์หลัก
- `packages/db/src/schema/{seller,catalog,media,inventory}.ts`, `packages/db/src/stock.ts` (`adjust`), migration ใหม่, seed
- `packages/contracts/src/{seller,admin}.ts` (+ CSV parser), `packages/queue` (routes `media.process`, `catalog.import`, คิว `media`), `packages/config` (env)
- `apps/api/src/modules/{sellers,seller,admin}/*`, `apps/api/src/app.ts`, `scripts/user-role.ts`
- `apps/worker/src/jobs/{media,imports}.ts`, `apps/worker/src/index.ts`
- `apps/web/src/app/[locale]/{sell,seller/**,admin/seller-applications}/*`, `components/{seller,admin}/*`, header/menu/footer, `proxy.ts`, messages
- **ใช้ของเดิม:** `authPlugin` macro `permission` + `can()` (`packages/auth/src/permissions.ts`), `audit()`, `enqueueOutbox()`, `idempotent()` (ถ้าต้องการ), `stock` primitives, `buildSearchText`, `buildObjectKey`/`storage.presignUpload`/`PUBLIC_PREFIX` (`@repo/storage`), `signWebhook`/`verifyWebhookSignature`, `guarded()` pattern (account routes), `ProductImage`, `useHydrated`, test helpers `verifiedClient` + E2E `createVerifiedUser`

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- SQL: ผลรวม `inventory_movements` = `inventory` ทุก variant · `audit_logs` มี approve/price/stock/publish
- RustFS console: รูปต้นฉบับ + thumbnail อยู่ใต้ `public/stores/<id>/` · worker log เห็น `media.process` และ `catalog.import`
- `curl -I` `/seller` และ `/admin/...` ใน production ได้ `private, no-store`
- เปิดด้วยตาที่ 1280px และ 375px: `/sell`, หน้า admin, Seller Center ทุกหน้า และใช้คีย์บอร์ดได้

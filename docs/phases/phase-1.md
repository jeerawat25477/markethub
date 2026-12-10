# Phase 1 — Catalog และหน้าร้าน

> แผนที่ผู้ใช้อนุมัติเมื่อ 2026-12-10 · สถานะดูได้ที่ `../roadmap.md` และหลักฐานอยู่ที่ `../memory-bank/progress.md`

## Context
Phase 0 เสร็จแล้ว (commit `cbd4ef7`): infra, outbox → worker, storage, i18n และ E2E ใช้งานได้จริง แต่หน้าเว็บยังเป็นแค่หน้า "กำลังเตรียมเปิดร้าน"
Phase 1 คือส่วนแรกของข้อ 2.4 ("หน้าสินค้าต้องทำงานได้จริง") ตาม master-prompt §5.1–5.3 และ §9 (ตาราง catalog)
ผลลัพธ์ที่ต้องได้: Guest ค้นหาสินค้าภาษาไทยได้ กรอง/เรียง/แบ่งหน้าได้ เปิดหน้ารายละเอียดได้ และเลือก variant แล้วราคากับสต็อกเปลี่ยนตาม ทั้งหมดใช้ข้อมูลจริงจาก Postgres

**ตัดสินใจแล้วกับผู้ใช้ (2026-12-10):** รูปสินค้าเป็น placeholder SVG ที่สร้างเอง · ชื่อและรายละเอียดสินค้าเก็บภาษาเดียว (taxonomy มีไทย+อังกฤษ) · คะแนนรีวิวและยอดขายใน seed เริ่มที่ 0

**ไม่อยู่ใน Phase 1** (ห้ามมีปุ่มที่กดแล้วไม่เกิดผล จึงยังไม่แสดงปุ่มเหล่านี้):
- Add to Cart / Buy Now / Wishlist / cart badge → Phase 3
- Account / Orders ใน header → Phase 2
- Admin จัดการ banner/สินค้า → Phase 7 (ตอนนี้ใช้ seed)

---

## ขั้นที่ 1: Spike การค้นหาภาษาไทย (ทำก่อน เพราะกำหนด schema)
- `CREATE EXTENSION pg_trgm` แล้วทดสอบ `show_trgm('เสื้อยืดคอกลม')` บน DB จริง (locale `en_US.utf8`, musl)
- เทียบ `ILIKE '%เสื้อ%'` และ `word_similarity` ทั้งแบบมี/ไม่มี GIN index แล้วดู `EXPLAIN ANALYZE` บนข้อมูล ~5,000 แถว (สร้างชั่วคราว)
- **ถ้า trigram แยกไทยได้:** ใช้ GIN `gin_trgm_ops` บนคอลัมน์ `search_text`
- **ถ้าแยกไม่ได้** (สระ/วรรณยุกต์ตัด token): ทำคอลัมน์ `search_text` ที่ normalize แล้ว ใช้ `ILIKE` กับ GIN trigram ซึ่ง PG รองรับ `%…%` ผ่าน index ได้แม้คำจะไม่ตรง trigram ของคำ หรือถ้ายังไม่ได้อีกก็ scan ตรง ๆ (พอสำหรับ catalog ขนาดหลักหมื่น)
- บันทึกผล, ข้อจำกัด และตัวเลข EXPLAIN เป็น ADR-012 พร้อมกับดักใน `techContext.md`

## ขั้นที่ 2: Schema (`packages/db/src/schema/catalog.ts` + `media.ts`)
แทนที่ `products.ts` ตัวเดิมจาก scaffold ที่ใช้ `numeric`

| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `stores` | slug unique, name, description, status (`active`/`suspended`), owner_user_id (nullable จนถึง Phase 5) |
| `categories` | parent_id (tree), slug unique, name_th, name_en, sort_order, icon |
| `brands` | slug unique, name |
| `attributes` | code unique (`color`, `size`, `material`…), name_th, name_en, is_variant_axis |
| `media_assets` | storage key unique, content_type, size_bytes, width, height, uploaded_by |
| `products` | store_id, category_id, brand_id, slug unique, title, description, status (`draft`/`pending_review`/`active`/`rejected`/`archived`), is_featured, rating_avg (int ×100), rating_count, sold_count, search_text, timestamps, deleted_at (soft delete) |
| `product_variants` | product_id, sku unique, options jsonb (`{"color":"แดง","size":"M"}`), price_amount (สตางค์), compare_at_amount, currency, is_default, position |
| `product_images` | product_id, variant_id (nullable), media_asset_id, alt, position |
| `product_attribute_values` | product_id, attribute_id, value (ใช้ทำ spec table) |
| `inventory` | variant_id PK, on_hand, reserved, low_stock_threshold |
| `banners` | image media_asset_id, title_th/en, link, sort_order, starts_at, ends_at (hero ที่ Admin จะจัดการใน Phase 7) |
| `flash_deals` | variant_id, deal_amount, starts_at, ends_at |

- **Constraints:** `price_amount > 0` · `compare_at_amount is null or > price_amount` · `deal_amount < price` (เช็คใน API) · `on_hand >= 0` · `0 <= reserved <= on_hand` · `rating_avg between 0 and 500` · `ends_at > starts_at`
- **Index:** GIN บน `search_text` (ตามผล spike) · `(status, category_id)` · `(status, created_at)` · `(status, sold_count)` · btree ราคาที่ variant
- `search_text` = title + brand + sku ทุกตัว + ชื่อหมวด (ไทย+อังกฤษ) โดย API อัปเดตตอนเขียนสินค้า (ไม่ใช้ trigger เพื่อให้ logic อยู่ใน api)
- "ราคาขาย" ของสินค้าในหน้า list = ราคาต่ำสุดของ variant ที่ active โดยคิด flash deal ที่กำลังมีผลด้วย ซึ่งคำนวณใน query ฝั่ง API ที่เดียว

## ขั้นที่ 3: Seed + รูป placeholder
- `bun run db:seed` (`packages/db/src/seed/`) ต้อง idempotent: ล้างเฉพาะข้อมูล catalog แล้วสร้างใหม่
- **ข้อมูล:**
  - 6 หมวดหลัก × 2–4 หมวดย่อย (แฟชั่น, อิเล็กทรอนิกส์, บ้าน, ความงาม, กีฬา, หนังสือ)
  - 3 ร้าน, ~15 แบรนด์สมมติ
  - ~60 สินค้าชื่อไทยสมจริง (เช่น "เสื้อยืดคอกลม Cotton 100%") และ 1–6 variant ต่อชิ้น
  - สต็อกหลากหลาย ทั้งหมด, ใกล้หมด และมีเยอะ, 5 รายการ flash deal (หมดเวลาใน 1–3 วัน), 3 banner, 8 ชิ้น `is_featured`
- **รูป:** สร้าง SVG ในโค้ด (สีพื้นตามหมวด + ไอคอน + ชื่อสินค้าสั้น ๆ) แล้วอัปโหลดเข้า storage ที่ `public/catalog/…` พร้อมบันทึก `media_assets`
- **การแสดงรูปแบบ public:**
  - เพิ่ม env `STORAGE_PUBLIC_URL` (dev = `http://localhost:9000/markethub` · prod = โดเมน public ของ R2)
  - `storage:init` ตั้ง bucket policy ให้อ่าน `public/*` ได้
  - `next.config` เพิ่ม `images.remotePatterns` และใช้ `unoptimized` กับ SVG

## ขั้นที่ 4: API module `catalog` (`apps/api/src/modules/catalog/`)
schema ทั้งหมดอยู่ใน `packages/contracts/src/catalog.ts`

| Route | ทำอะไร |
|---|---|
| `GET /api/catalog/categories` | tree หมวดหมู่ (ใช้กับ mega menu) |
| `GET /api/catalog/search` | `q, category, brand[], store[], minPrice, maxPrice, rating, inStock, sort(relevance/price_asc/price_desc/newest/best_selling), page, pageSize` → items + total + facets (นับตาม brand/store/category และช่วงราคา) |
| `GET /api/catalog/suggest?q=` | autocomplete: สินค้า 5 + หมวด 3 + แบรนด์ 3 |
| `GET /api/catalog/products/:slug` | รายละเอียด + variants + สต็อกต่อ variant (available = on_hand − reserved) + รูป + spec + breadcrumb + ร้าน + flash deal |
| `GET /api/catalog/products?ids=` | ใช้กับ recently viewed |
| `GET /api/catalog/products/:slug/related` | สินค้าหมวดเดียวกัน |
| `GET /api/catalog/home` | banners ที่กำลังมีผล, หมวดยอดนิยม, featured, ขายดี (sold_count), ใหม่ (created_at), flash deals |

- แยกไฟล์ `queries.ts` (SQL/Drizzle), `mappers.ts` (DB → DTO ตามกฎ "DTO แยกจาก model") และ `routes.ts`
- แสดงเฉพาะสินค้า `status='active'` และ `deleted_at is null`
- relevance: title ตรงทั้งคำ > ขึ้นต้นด้วยคำค้น > similarity แล้วตามด้วย `sold_count`
- เงินใน DTO เป็น `{ amount, currency }` สตางค์ และ web จัดรูปแบบด้วย `formatMoney` (`@repo/contracts`)

## ขั้นที่ 5: การเรียก API จาก web
- ทำ `apiFetch` แบบมี type ใน `apps/web/src/lib/api.ts` (ต่อยอดจาก `API_INTERNAL_URL` ที่มีอยู่) โดยใช้ `Static<>` จาก `@repo/contracts`
- **ไม่ใช้ Eden Treaty:** web จะได้ไม่ต้อง import source ของ api (ซึ่งต้องใช้ Bun types) และ contracts เป็นแหล่งเดียวของ schema อยู่แล้ว บันทึกเป็น ADR-013
- **การ cache:** home และ PDP ใช้ `revalidate: 60` · search ใช้ `no-store` (ขึ้นกับ query) · categories ใช้ `revalidate: 300`

## ขั้นที่ 6: UI (`apps/web/src/app/[locale]/…`)
- shadcn ที่จะเพิ่ม: input, sheet, dialog, checkbox, select, skeleton, badge, separator, breadcrumb, pagination, sonner (toast), command (autocomplete)
- **Header:**
  - โลโก้ + ช่องค้นหาขนาดใหญ่ + autocomplete (debounce 200ms) และประวัติค้นหาใน localStorage
  - แถบหมวดหมู่ + mega menu (hover/คลิก/คีย์บอร์ดบน desktop และ drawer บนมือถือ)
- **Homepage (`/`):** hero carousel จาก banners, หมวดยอดนิยม, Flash Deals แบบนับถอยหลัง, แนะนำ (featured), ขายดี, ใหม่, Recently Viewed (localStorage) และ footer เดิม
  - อธิบายหลักการจัดอันดับไว้ใต้หัวข้อ เช่น "คัดเลือกโดยทีมงาน" หรือ "เรียงตามยอดขาย"
- **Listing (`/search`, `/c/[slug]`):** ใช้ component เดียวกัน
  - filter ฝั่งซ้ายบน desktop และ sheet บนมือถือ
  - sort, pagination และจำนวนผลลัพธ์
  - เก็บทุก filter ใน URL (`useSearchParams` + `router.replace`)
  - Product card: รูป, ชื่อ, ราคา, ราคาเดิม/% ลด, ดาว (หรือ "ยังไม่มีรีวิว") และชื่อร้าน
- **PDP (`/p/[slug]`):**
  - gallery + zoom (hover บน desktop และ dialog บนมือถือ) และ breadcrumb
  - เลือก variant (ปุ่ม option ที่ disable ถ้าเป็นชุดที่ไม่มีหรือหมดสต็อก) แล้วราคา/สต็อกเปลี่ยน และ sync `?variant=sku` ใน URL
  - buy box: ราคา, สถานะสต็อก ("เหลือ 3 ชิ้น"), ร้าน และข้อความ "คำนวณค่าส่งตอนชำระเงิน"
  - spec table, สินค้าที่เกี่ยวข้อง, `generateMetadata` และ JSON-LD `Product`/`Offer` (ใส่ `aggregateRating` เฉพาะเมื่อมีรีวิวจริง)
  - บันทึก recently viewed
- **ทุกหน้า:**
  - `loading.tsx` (skeleton), `error.tsx` และ empty state (เช่น "ไม่พบสินค้า" + ปุ่มล้างตัวกรอง)
  - `not-found.tsx` ของ PDP
- ข้อความ UI ทั้งหมดอยู่ใน `messages/{th,en}.json` และชื่อหมวดเลือกจาก `name_th`/`name_en` ตาม locale

## ขั้นที่ 7: Tests
- **Unit (`bun test`):** ตัวแปลง query params → filter object, การเลือก effective price (deal/variant ต่ำสุด), mapper DTO, slug และตัว generate SVG
- **API integration:** ใช้ฐาน `markethub_test` แยกจาก dev (script `db:test:prepare` = create + migrate + seed) แล้วทดสอบ search ภาษาไทย ("เสื้อ", "หูฟัง"), filter ราคา, sort, pagination, facets และ 404 ของสินค้าที่ไม่ active
- **E2E (Playwright, desktop + มือถือ):** `e2e/catalog.spec.ts`
  - ค้นหา "เสื้อ" → autocomplete โผล่ → กรองราคา → เรียงราคาต่ำ→สูง (ตรวจลำดับจริง) → URL เก็บ filter → ย้อนกลับแล้ว filter ยังอยู่
  - เปิด PDP → เลือก variant แล้วราคาและสต็อกเปลี่ยน → recently viewed โผล่บนหน้าแรก
  - mega menu ใช้คีย์บอร์ดได้ และ filter drawer บนมือถือใช้ได้
  - E2E เดิม (`foundation.spec.ts`) ต้องยังผ่าน โดยปรับเพราะหน้าแรกเปลี่ยนแล้ว: ย้าย system status ไป `/status`

## ไฟล์หลักที่จะแก้/สร้าง
- `packages/db/src/schema/{catalog,media}.ts`, `packages/db/src/seed/*`, migration ใหม่ใน `packages/db/drizzle/`
- `packages/contracts/src/catalog.ts`, `packages/storage/src/index.ts` (`publicUrl()`), `packages/config` (`STORAGE_PUBLIC_URL`)
- `apps/api/src/modules/catalog/{routes,queries,mappers}.ts`, `apps/api/src/index.ts`
- `apps/web/src/app/[locale]/{page,search,c/[slug],p/[slug],status}/…`, `apps/web/src/components/{layout,catalog,product}/…`, `apps/web/src/lib/api.ts`
- `scripts/init-storage.ts` (public-read policy), `.env.example`, `next.config.ts` (images)

## การตรวจสอบ (Definition of done)
```
bun run infra:up && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun run test
bun run e2e
bun run build && docker compose --profile app up --build   # แล้วรัน e2e กับ container อีกรอบ
```
- เปิดด้วยตาใน browser ทั้ง desktop และมือถือ (375px): ค้นหาไทย, filter drawer, PDP variant, คีย์บอร์ด tab ผ่าน header/mega menu และดูว่า focus มองเห็นได้
- `EXPLAIN ANALYZE` ของ search ใช้ index ตามที่ ADR-012 บอก
- อัปเดต memory bank: `progress.md` (หลักฐาน), roadmap Phase 1 ✅, ADR-012/013, `activeContext.md` → Phase 2 แล้ว commit แยก

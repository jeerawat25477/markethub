# ER Diagram

> สร้างจาก schema จริงใน Postgres หลัง migration `0011` (Phase 5B, 2026-12-11) อัปเดตทุก Phase ที่เพิ่มตาราง (roadmap §หลักการ)
> ตารางอยู่ใน `packages/db/src/schema/` · `auth.ts` generate จาก Better Auth CLI ห้ามแก้มือ

**อ่านอย่างไร:** `PK` primary key · `FK` foreign key · `UK` unique · `"nullable"` = เว้นว่างได้ · เส้น `A ||--o{ B` = A หนึ่งแถวมี B ได้หลายแถว (ชื่อบนเส้นคือคอลัมน์ FK)
ตารางที่โยงข้ามกลุ่ม (เช่น `user`) จะปรากฏเป็นกล่องเปล่าในกลุ่มอื่น

**ข้อสังเกตที่ไม่เห็นในภาพ**
- เงินทุกช่องเป็นจำนวนเต็มหน่วยสตางค์ + `currency` (`systemPatterns.md`)
- ตาราง auth ใช้ `timestamp` (ไม่มี tz) ตามที่ Better Auth generate แต่ทุก connection ตั้ง `TimeZone=UTC` จึงเก็บเป็น UTC เสมอ ตารางของเราเองใช้ `timestamptz` (ADR-020)
- `addresses`: มี default ได้ 1 ที่ต่อ user (partial unique index `addresses_one_default_idx`) และลบแบบ soft delete (`deleted_at`)
- `cart_items` มีแถวเดียวต่อ `(cart_id, variant_id)` (เพิ่มซ้ำ/merge จะบวกจำนวน) จำนวน 1–10 · `carts` เป็นของ user หรือของ guest (`guest_token_hash`) อย่างใดอย่างหนึ่ง (check `carts_owner_chk`)
- `geo_subdistricts.search_text` มี GIN trigram index ไว้ค้นหาชื่อ/รหัสไปรษณีย์
- `orders` เก็บ snapshot ที่อยู่ (`shipping_address`) และ `order_items` เก็บ snapshot ชื่อ/SKU/ตัวเลือก/รูป/ราคา จึงไม่เปลี่ยนตามสินค้าหรือที่อยู่ที่แก้ทีหลัง · `order_items.variant_id` เป็น null ได้ถ้า variant ถูกลบ
- check ในตาราง: `orders.total = subtotal − discount + shipping` และ status ทุกตัวต้องอยู่ในรายการของ state machine (`apps/api/src/modules/orders/state.ts`)
- `payments` มีได้แค่ 1 แถวที่ `pending`/`succeeded` ต่อ order (partial unique `payments_order_live_uq`) · `payment_events.provider_event_id` unique จึงประมวลผล webhook ซ้ำไม่ได้
- `inventory_movements` เพิ่มได้อย่างเดียว ผลรวม `delta_on_hand`/`delta_reserved` ต่อ variant = `inventory.on_hand`/`reserved` เสมอ (seed เขียน `initial`)
- `shipping_methods.store_id` null = ค่ากลางของแพลตฟอร์ม (unique `(store_id, code)` แบบ nulls not distinct) · `idempotency_keys` unique `(user_id, scope, key)`
- `seller_applications`: คำขอ `pending` ได้ 1 ใบต่อ user และ slug ที่รออยู่ห้ามซ้ำ (partial unique) · ปฏิเสธต้องมี `reject_reason` (check) · `store_id` ชี้ร้านที่สร้างตอนอนุมัติ
- `store_members`: PK `(store_id, user_id)` และ `user_id` unique (ตอนนี้ 1 คน 1 ร้าน) · ร้านของผู้ขายหาจากตารางนี้ ไม่ใช่ `stores.owner_user_id` (ADR-031)
- `media_assets.status` `pending` → `ready`/`failed` โดย worker (`thumb_key` = รูปย่อ WebP) · `store_id` = ร้านเจ้าของไฟล์ (ADR-033)
- คูปอง: `coupons` unique `(store_id, code)` (code ตัวพิมพ์ใหญ่ `^[A-Z0-9-]{4,20}# ER Diagram

> สร้างจาก schema จริงใน Postgres หลัง migration `0011` (Phase 5B, 2026-12-11) อัปเดตทุก Phase ที่เพิ่มตาราง (roadmap §หลักการ)
> ตารางอยู่ใน `packages/db/src/schema/` · `auth.ts` generate จาก Better Auth CLI ห้ามแก้มือ

**อ่านอย่างไร:** `PK` primary key · `FK` foreign key · `UK` unique · `"nullable"` = เว้นว่างได้ · เส้น `A ||--o{ B` = A หนึ่งแถวมี B ได้หลายแถว (ชื่อบนเส้นคือคอลัมน์ FK)
ตารางที่โยงข้ามกลุ่ม (เช่น `user`) จะปรากฏเป็นกล่องเปล่าในกลุ่มอื่น

**ข้อสังเกตที่ไม่เห็นในภาพ**
- เงินทุกช่องเป็นจำนวนเต็มหน่วยสตางค์ + `currency` (`systemPatterns.md`)
- ตาราง auth ใช้ `timestamp` (ไม่มี tz) ตามที่ Better Auth generate แต่ทุก connection ตั้ง `TimeZone=UTC` จึงเก็บเป็น UTC เสมอ ตารางของเราเองใช้ `timestamptz` (ADR-020)
- `addresses`: มี default ได้ 1 ที่ต่อ user (partial unique index `addresses_one_default_idx`) และลบแบบ soft delete (`deleted_at`)
- `cart_items` มีแถวเดียวต่อ `(cart_id, variant_id)` (เพิ่มซ้ำ/merge จะบวกจำนวน) จำนวน 1–10 · `carts` เป็นของ user หรือของ guest (`guest_token_hash`) อย่างใดอย่างหนึ่ง (check `carts_owner_chk`)
- `geo_subdistricts.search_text` มี GIN trigram index ไว้ค้นหาชื่อ/รหัสไปรษณีย์
- `orders` เก็บ snapshot ที่อยู่ (`shipping_address`) และ `order_items` เก็บ snapshot ชื่อ/SKU/ตัวเลือก/รูป/ราคา จึงไม่เปลี่ยนตามสินค้าหรือที่อยู่ที่แก้ทีหลัง · `order_items.variant_id` เป็น null ได้ถ้า variant ถูกลบ
- check ในตาราง: `orders.total = subtotal − discount + shipping` และ status ทุกตัวต้องอยู่ในรายการของ state machine (`apps/api/src/modules/orders/state.ts`)
- `payments` มีได้แค่ 1 แถวที่ `pending`/`succeeded` ต่อ order (partial unique `payments_order_live_uq`) · `payment_events.provider_event_id` unique จึงประมวลผล webhook ซ้ำไม่ได้
- `inventory_movements` เพิ่มได้อย่างเดียว ผลรวม `delta_on_hand`/`delta_reserved` ต่อ variant = `inventory.on_hand`/`reserved` เสมอ (seed เขียน `initial`)
- `shipping_methods.store_id` null = ค่ากลางของแพลตฟอร์ม (unique `(store_id, code)` แบบ nulls not distinct) · `idempotency_keys` unique `(user_id, scope, key)`
- `seller_applications`: คำขอ `pending` ได้ 1 ใบต่อ user และ slug ที่รออยู่ห้ามซ้ำ (partial unique) · ปฏิเสธต้องมี `reject_reason` (check) · `store_id` ชี้ร้านที่สร้างตอนอนุมัติ
- `store_members`: PK `(store_id, user_id)` และ `user_id` unique (ตอนนี้ 1 คน 1 ร้าน) · ร้านของผู้ขายหาจากตารางนี้ ไม่ใช่ `stores.owner_user_id` (ADR-031)
- `media_assets.status` `pending` → `ready`/`failed` โดย worker (`thumb_key` = รูปย่อ WebP) · `store_id` = ร้านเจ้าของไฟล์ (ADR-033)
) · `kind` `percent` ใช้ `percent_off` 1–90 (+ `max_discount_amount` ได้) `amount` ใช้ `amount_off` อย่างเดียว (check) · `used_count ≤ usage_limit` · `coupon_redemptions` 1 แถวต่อ seller order (`seller_order_id` unique) สถานะ `reserved` → `redeemed`/`released` และ `used_count` = จำนวนที่ `reserved`+`redeemed` เสมอ (ADR-037)
- `carts.coupons` / `checkout_sessions.coupons` jsonb `{ storeId: code }` · `seller_orders.coupon_amount` รวมอยู่ใน `discount_amount` และ = ผลรวม `order_items.coupon_amount` (ADR-036)
- `shipments` 1 แถวต่อ seller order (`seller_order_id` unique) · `tracking_number` `^[A-Za-z0-9-]{6,40}# ER Diagram

> สร้างจาก schema จริงใน Postgres หลัง migration `0011` (Phase 5B, 2026-12-11) อัปเดตทุก Phase ที่เพิ่มตาราง (roadmap §หลักการ)
> ตารางอยู่ใน `packages/db/src/schema/` · `auth.ts` generate จาก Better Auth CLI ห้ามแก้มือ

**อ่านอย่างไร:** `PK` primary key · `FK` foreign key · `UK` unique · `"nullable"` = เว้นว่างได้ · เส้น `A ||--o{ B` = A หนึ่งแถวมี B ได้หลายแถว (ชื่อบนเส้นคือคอลัมน์ FK)
ตารางที่โยงข้ามกลุ่ม (เช่น `user`) จะปรากฏเป็นกล่องเปล่าในกลุ่มอื่น

**ข้อสังเกตที่ไม่เห็นในภาพ**
- เงินทุกช่องเป็นจำนวนเต็มหน่วยสตางค์ + `currency` (`systemPatterns.md`)
- ตาราง auth ใช้ `timestamp` (ไม่มี tz) ตามที่ Better Auth generate แต่ทุก connection ตั้ง `TimeZone=UTC` จึงเก็บเป็น UTC เสมอ ตารางของเราเองใช้ `timestamptz` (ADR-020)
- `addresses`: มี default ได้ 1 ที่ต่อ user (partial unique index `addresses_one_default_idx`) และลบแบบ soft delete (`deleted_at`)
- `cart_items` มีแถวเดียวต่อ `(cart_id, variant_id)` (เพิ่มซ้ำ/merge จะบวกจำนวน) จำนวน 1–10 · `carts` เป็นของ user หรือของ guest (`guest_token_hash`) อย่างใดอย่างหนึ่ง (check `carts_owner_chk`)
- `geo_subdistricts.search_text` มี GIN trigram index ไว้ค้นหาชื่อ/รหัสไปรษณีย์
- `orders` เก็บ snapshot ที่อยู่ (`shipping_address`) และ `order_items` เก็บ snapshot ชื่อ/SKU/ตัวเลือก/รูป/ราคา จึงไม่เปลี่ยนตามสินค้าหรือที่อยู่ที่แก้ทีหลัง · `order_items.variant_id` เป็น null ได้ถ้า variant ถูกลบ
- check ในตาราง: `orders.total = subtotal − discount + shipping` และ status ทุกตัวต้องอยู่ในรายการของ state machine (`apps/api/src/modules/orders/state.ts`)
- `payments` มีได้แค่ 1 แถวที่ `pending`/`succeeded` ต่อ order (partial unique `payments_order_live_uq`) · `payment_events.provider_event_id` unique จึงประมวลผล webhook ซ้ำไม่ได้
- `inventory_movements` เพิ่มได้อย่างเดียว ผลรวม `delta_on_hand`/`delta_reserved` ต่อ variant = `inventory.on_hand`/`reserved` เสมอ (seed เขียน `initial`)
- `shipping_methods.store_id` null = ค่ากลางของแพลตฟอร์ม (unique `(store_id, code)` แบบ nulls not distinct) · `idempotency_keys` unique `(user_id, scope, key)`
- `seller_applications`: คำขอ `pending` ได้ 1 ใบต่อ user และ slug ที่รออยู่ห้ามซ้ำ (partial unique) · ปฏิเสธต้องมี `reject_reason` (check) · `store_id` ชี้ร้านที่สร้างตอนอนุมัติ
- `store_members`: PK `(store_id, user_id)` และ `user_id` unique (ตอนนี้ 1 คน 1 ร้าน) · ร้านของผู้ขายหาจากตารางนี้ ไม่ใช่ `stores.owner_user_id` (ADR-031)
- `media_assets.status` `pending` → `ready`/`failed` โดย worker (`thumb_key` = รูปย่อ WebP) · `store_id` = ร้านเจ้าของไฟล์ (ADR-033)
 · `delivered_by` `customer`/`auto` (ADR-038) · `seller_orders.packed_at/shipped_at/delivered_at` บันทึกเวลาของแต่ละขั้น
- `notifications` ของแต่ละ user (`order.new`, `stock.low`) · `read_at` null = ยังไม่อ่าน (partial index) (ADR-039)
- `product_imports.errors` เป็น jsonb `[{row, column, message}]` (เก็บสูงสุด 2,000 รายการ) · `inventory_movements.reason` มี `adjust` และ `import` (ADR-034, ADR-035)


## Auth (Better Auth)

```mermaid
erDiagram
  user {
    text id PK
    text name
    text email UK
    boolean email_verified
    text image "nullable"
    timestamp created_at
    timestamp updated_at
    text role "nullable"
    boolean banned "nullable"
    text ban_reason "nullable"
    timestamp ban_expires "nullable"
    text locale "nullable"
  }
  session {
    text id PK
    timestamp expires_at
    text token UK
    timestamp created_at
    timestamp updated_at
    text ip_address "nullable"
    text user_agent "nullable"
    text user_id FK
    text impersonated_by "nullable"
  }
  account {
    text id PK
    text account_id
    text provider_id
    text user_id FK
    text access_token "nullable"
    text refresh_token "nullable"
    text id_token "nullable"
    timestamp access_token_expires_at "nullable"
    timestamp refresh_token_expires_at "nullable"
    text scope "nullable"
    text password "nullable"
    timestamp created_at
    timestamp updated_at
  }
  verification {
    text id PK
    text identifier
    text value
    timestamp expires_at
    timestamp created_at
    timestamp updated_at
  }
  rate_limit {
    text id PK
    text key UK
    integer count
    bigint last_request
  }
  user ||--o{ account : "user_id"
  user ||--o{ session : "user_id"
```

## บัญชีผู้ใช้

```mermaid
erDiagram
  user_profiles {
    text user_id PK,FK
    text phone "nullable"
    boolean marketing_opt_in
    timestamptz created_at
    timestamptz updated_at
  }
  addresses {
    uuid id PK
    text user_id FK
    text label "nullable"
    text recipient_name
    text phone
    text line1
    text line2 "nullable"
    integer subdistrict_id FK
    text postal_code
    boolean is_default
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at "nullable"
  }
  geo_subdistricts ||--o{ addresses : "subdistrict_id"
  user ||--o{ addresses : "user_id"
  user ||--o{ user_profiles : "user_id"
```

## เขตปกครองไทย

```mermaid
erDiagram
  geo_provinces {
    integer id PK
    text name_th
    text name_en
  }
  geo_districts {
    integer id PK
    integer province_id FK
    text name_th
    text name_en
    text prefix_th
    text prefix_en
  }
  geo_subdistricts {
    integer id PK
    integer district_id FK
    text name_th
    text name_en
    text prefix_th
    text prefix_en
    text postal_code
    text search_text
  }
  geo_provinces ||--o{ geo_districts : "province_id"
  geo_districts ||--o{ geo_subdistricts : "district_id"
```

## Catalog

```mermaid
erDiagram
  stores {
    uuid id PK
    text slug UK
    text name
    text description "nullable"
    text status
    text owner_user_id FK "nullable"
    timestamptz created_at
    timestamptz updated_at
    uuid logo_media_id FK "nullable"
    text shipping_policy "nullable"
    text return_policy "nullable"
    text contact_email "nullable"
    text contact_phone "nullable"
  }
  categories {
    uuid id PK
    uuid parent_id FK "nullable"
    text slug UK
    text name_th
    text name_en
    text icon "nullable"
    integer sort_order
    timestamptz created_at
    timestamptz updated_at
  }
  brands {
    uuid id PK
    text slug UK
    text name
    timestamptz created_at
    timestamptz updated_at
  }
  products {
    uuid id PK
    uuid store_id FK
    uuid category_id FK
    uuid brand_id FK "nullable"
    text slug UK
    text title
    text description
    text status
    boolean is_featured
    integer rating_avg
    integer rating_count
    integer sold_count
    text search_text
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at "nullable"
  }
  product_variants {
    uuid id PK
    uuid product_id FK
    text sku UK
    jsonb options
    integer price_amount
    integer compare_at_amount "nullable"
    text currency
    boolean is_default
    boolean is_active
    integer position
    timestamptz created_at
    timestamptz updated_at
  }
  inventory {
    uuid variant_id PK,FK
    integer on_hand
    integer reserved
    integer low_stock_threshold
    timestamptz updated_at
  }
  attributes {
    uuid id PK
    text code UK
    text name_th
    text name_en
    boolean is_variant_axis
    integer sort_order
  }
  product_attribute_values {
    uuid product_id PK,FK
    uuid attribute_id PK,FK
    text value
  }
  product_images {
    uuid id PK
    uuid product_id FK
    uuid variant_id FK "nullable"
    uuid media_asset_id FK
    text alt
    integer position
  }
  flash_deals {
    uuid id PK
    uuid variant_id FK,UK
    integer deal_amount
    timestamptz starts_at UK
    timestamptz ends_at
    timestamptz created_at
    timestamptz updated_at
  }
  banners {
    uuid id PK
    uuid media_asset_id FK
    text title_th
    text title_en
    text subtitle_th "nullable"
    text subtitle_en "nullable"
    text href
    integer sort_order
    timestamptz starts_at
    timestamptz ends_at "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  media_assets ||--o{ banners : "media_asset_id"
  categories ||--o{ categories : "parent_id"
  product_variants ||--o{ flash_deals : "variant_id"
  product_variants ||--o{ inventory : "variant_id"
  attributes ||--o{ product_attribute_values : "attribute_id"
  products ||--o{ product_attribute_values : "product_id"
  media_assets ||--o{ product_images : "media_asset_id"
  products ||--o{ product_images : "product_id"
  product_variants ||--o{ product_images : "variant_id"
  products ||--o{ product_variants : "product_id"
  brands ||--o{ products : "brand_id"
  categories ||--o{ products : "category_id"
  stores ||--o{ products : "store_id"
  media_assets ||--o{ stores : "logo_media_id"
  user ||--o{ stores : "owner_user_id"
```

## ตะกร้าและรายการโปรด

```mermaid
erDiagram
  carts {
    uuid id PK
    text user_id FK,UK "nullable"
    text guest_token_hash UK "nullable"
    timestamptz expires_at "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  cart_items {
    uuid id PK
    uuid cart_id FK,UK
    uuid variant_id FK,UK
    integer quantity
    integer price_seen_amount
    text currency
    timestamptz created_at
    timestamptz updated_at
  }
  wishlists {
    uuid id PK
    text user_id FK,UK
    timestamptz created_at
    timestamptz updated_at
  }
  wishlist_items {
    uuid id PK
    uuid wishlist_id FK,UK
    uuid variant_id FK,UK
    timestamptz created_at
  }
  carts ||--o{ cart_items : "cart_id"
  product_variants ||--o{ cart_items : "variant_id"
  user ||--o{ carts : "user_id"
  product_variants ||--o{ wishlist_items : "variant_id"
  wishlists ||--o{ wishlist_items : "wishlist_id"
  user ||--o{ wishlists : "user_id"
```

## Checkout และคำสั่งซื้อ

```mermaid
erDiagram
  shipping_methods {
    uuid id PK
    uuid store_id FK,UK "nullable"
    text code UK
    text name_th
    text name_en
    integer fee_amount
    integer free_threshold_amount "nullable"
    text currency
    integer eta_days_min
    integer eta_days_max
    boolean is_active
    integer position
    timestamptz created_at
    timestamptz updated_at
  }
  checkout_sessions {
    uuid id PK
    text user_id FK
    text source
    uuid buy_now_variant_id FK "nullable"
    integer buy_now_quantity "nullable"
    uuid address_id FK "nullable"
    jsonb shipping
    text status
    timestamptz expires_at
    timestamptz created_at
    timestamptz updated_at
  }
  orders {
    uuid id PK
    text number UK
    text user_id FK
    text status
    text currency
    integer subtotal_amount
    integer discount_amount
    integer shipping_amount
    integer vat_amount
    integer total_amount
    jsonb shipping_address
    timestamptz payment_expires_at
    timestamptz paid_at "nullable"
    timestamptz cancelled_at "nullable"
    text cancel_reason "nullable"
    timestamptz created_at
    timestamptz updated_at
    text source
  }
  seller_orders {
    uuid id PK
    uuid order_id FK,UK
    uuid store_id FK,UK
    text store_name
    text fulfillment_status
    jsonb shipping_method
    integer subtotal_amount
    integer discount_amount
    text coupon_code "nullable"
    integer coupon_amount
    integer shipping_amount
    integer vat_amount
    integer total_amount
    timestamptz packed_at "nullable"
    timestamptz shipped_at "nullable"
    timestamptz delivered_at "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  order_items {
    uuid id PK
    uuid seller_order_id FK
    uuid variant_id FK "nullable"
    text product_slug
    text product_title
    text sku
    jsonb options
    text image_key "nullable"
    integer regular_unit_amount
    integer unit_amount
    integer quantity
    integer discount_amount
    integer line_total_amount
    integer vat_amount
    timestamptz created_at
  }
  addresses ||--o{ checkout_sessions : "address_id"
  product_variants ||--o{ checkout_sessions : "buy_now_variant_id"
  user ||--o{ checkout_sessions : "user_id"
  seller_orders ||--o{ order_items : "seller_order_id"
  product_variants ||--o{ order_items : "variant_id"
  user ||--o{ orders : "user_id"
  orders ||--o{ seller_orders : "order_id"
  stores ||--o{ seller_orders : "store_id"
  stores ||--o{ shipping_methods : "store_id"
```

## สต็อก

```mermaid
erDiagram
  stock_reservations {
    uuid id PK
    uuid order_id FK
    uuid variant_id FK
    integer quantity
    text status
    timestamptz expires_at
    timestamptz created_at
    timestamptz updated_at
  }
  inventory_movements {
    uuid id PK
    uuid variant_id FK
    integer delta_on_hand
    integer delta_reserved
    text reason
    uuid order_id FK "nullable"
    text note "nullable"
    timestamptz created_at
  }
  orders ||--o{ inventory_movements : "order_id"
  product_variants ||--o{ inventory_movements : "variant_id"
  orders ||--o{ stock_reservations : "order_id"
  product_variants ||--o{ stock_reservations : "variant_id"
```

## การชำระเงิน

```mermaid
erDiagram
  payments {
    uuid id PK
    uuid order_id FK
    text provider
    text provider_ref UK
    text status
    integer amount
    text currency
    timestamptz succeeded_at "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  payment_events {
    uuid id PK
    uuid payment_id FK
    text provider_event_id UK
    text type
    jsonb payload
    timestamptz received_at
  }
  refunds {
    uuid id PK
    uuid payment_id FK
    integer amount
    text currency
    text status
    text reason
    text provider_ref "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  payments ||--o{ payment_events : "payment_id"
  orders ||--o{ payments : "order_id"
  payments ||--o{ refunds : "payment_id"
```

## ผู้ขาย

```mermaid
erDiagram
  seller_applications {
    uuid id PK
    text user_id FK
    text store_name
    text store_slug
    text description
    text contact_phone
    text business_type
    text status
    text reviewed_by FK "nullable"
    timestamptz reviewed_at "nullable"
    text reject_reason "nullable"
    uuid store_id FK "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  store_members {
    uuid store_id PK,FK
    text user_id PK,FK
    text role
    timestamptz created_at
  }
  product_imports {
    uuid id PK
    uuid store_id FK
    text created_by FK "nullable"
    text file_key
    text file_name
    text status
    integer total_rows
    integer created_count
    integer updated_count
    integer error_count
    jsonb errors
    text failure_reason "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  user ||--o{ product_imports : "created_by"
  stores ||--o{ product_imports : "store_id"
  user ||--o{ seller_applications : "reviewed_by"
  stores ||--o{ seller_applications : "store_id"
  user ||--o{ seller_applications : "user_id"
  stores ||--o{ store_members : "store_id"
  user ||--o{ store_members : "user_id"
```

## คูปอง การจัดส่ง และแจ้งเตือน (Phase 5B)

```mermaid
erDiagram
  coupons {
    uuid id PK
    uuid store_id FK
    text code
    text kind
    integer percent_off "nullable"
    integer amount_off "nullable"
    integer max_discount_amount "nullable"
    integer min_spend_amount
    text currency
    timestamptz starts_at
    timestamptz ends_at
    integer usage_limit "nullable"
    integer per_user_limit
    integer used_count
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }
  coupon_redemptions {
    uuid id PK
    uuid coupon_id FK
    text user_id FK
    uuid order_id FK
    uuid seller_order_id FK,UK
    integer amount
    text status
    timestamptz created_at
    timestamptz updated_at
  }
  shipments {
    uuid id PK
    uuid seller_order_id FK,UK
    text carrier
    text tracking_number
    text status
    timestamptz shipped_at
    timestamptz delivered_at "nullable"
    text delivered_by "nullable"
    timestamptz created_at
    timestamptz updated_at
  }
  shipment_items {
    uuid id PK
    uuid shipment_id FK
    uuid order_item_id FK
    integer quantity
  }
  notifications {
    uuid id PK
    text user_id FK
    text type
    jsonb data
    text link "nullable"
    timestamptz read_at "nullable"
    timestamptz created_at
  }
  stores ||--o{ coupons : "store_id"
  coupons ||--o{ coupon_redemptions : "coupon_id"
  user ||--o{ coupon_redemptions : "user_id"
  orders ||--o{ coupon_redemptions : "order_id"
  seller_orders ||--o| coupon_redemptions : "seller_order_id"
  seller_orders ||--o| shipments : "seller_order_id"
  shipments ||--o{ shipment_items : "shipment_id"
  order_items ||--o{ shipment_items : "order_item_id"
  user ||--o{ notifications : "user_id"
```

## ไฟล์ งานเบื้องหลัง และระบบ

```mermaid
erDiagram
  media_assets {
    uuid id PK
    text storage_key UK
    text content_type
    integer size_bytes
    integer width "nullable"
    integer height "nullable"
    text uploaded_by FK "nullable"
    timestamptz created_at
    text status
    text thumb_key "nullable"
    uuid store_id FK "nullable"
  }
  outbox_events {
    uuid id PK
    text type
    jsonb payload
    text status
    integer attempts
    text last_error "nullable"
    timestamptz available_at
    timestamptz dispatched_at "nullable"
    timestamptz created_at
  }
  idempotency_keys {
    uuid id PK
    text user_id FK,UK
    text scope UK
    text key UK
    text request_hash
    integer response_status "nullable"
    jsonb response_body "nullable"
    timestamptz created_at
  }
  audit_logs {
    uuid id PK
    text actor_type
    text actor_id "nullable"
    text action
    text entity
    text entity_id
    jsonb data
    timestamptz created_at
  }
  user ||--o{ idempotency_keys : "user_id"
  stores ||--o{ media_assets : "store_id"
  user ||--o{ media_assets : "uploaded_by"
```

## หลังการขาย + Ledger (Phase 6)

- `seller_orders` เพิ่ม `commission_bps/commission_amount` (snapshot, ADR-040), `cancelled_at/cancelled_by/cancel_reason` (ครบทั้งสามเมื่อ `cancelled` เท่านั้น), `released_at` (ADR-041)
- `refunds.seller_order_id` และ `return_id` · ผลรวม `refunds` ต่อ payment ≤ `payments.amount` (ตรวจใน tx) · `payments.status` เพิ่ม `partially_refunded`
- `inventory_movements.reason` เพิ่ม `cancel`, `return` · `notifications.type` เพิ่ม `order.cancelled`, `return.requested`, `return.shipped_back`
- `seller_ledger_entries` เพิ่มได้อย่างเดียว ผลรวมต่อ seller order = `total − commission − refunds + commission_reversal`

```mermaid
erDiagram
  seller_orders ||--o{ returns : "seller_order_id"
  returns ||--o{ return_items : "return_id"
  order_items ||--o{ return_items : "order_item_id"
  order_items ||--o| reviews : "order_item_id (unique)"
  products ||--o{ reviews : "product_id"
  seller_orders ||--o{ refunds : "seller_order_id"
  returns ||--o{ refunds : "return_id"
  stores ||--o{ seller_ledger_entries : "store_id"
  seller_orders ||--o{ seller_ledger_entries : "seller_order_id"
  refunds ||--o{ seller_ledger_entries : "refund_id"
  returns {
    uuid id PK
    uuid seller_order_id FK
    uuid order_id FK
    text user_id FK
    text status
    text reason
    text note
    text reject_reason "nullable"
    integer refund_amount
    text return_carrier "nullable"
    text return_tracking "nullable"
    boolean restocked "nullable"
    timestamptz approved_at "nullable"
    timestamptz shipped_back_at "nullable"
    timestamptz received_at "nullable"
    timestamptz closed_at "nullable"
  }
  return_items {
    uuid id PK
    uuid return_id FK
    uuid order_item_id FK
    integer quantity
    integer amount
  }
  reviews {
    uuid id PK
    uuid product_id FK
    uuid order_item_id FK
    text user_id FK
    integer rating
    text body
    text seller_reply "nullable"
    timestamptz replied_at "nullable"
    text status
  }
  seller_ledger_entries {
    uuid id PK
    uuid store_id FK
    uuid seller_order_id FK "nullable"
    uuid refund_id FK "nullable"
    uuid return_id FK "nullable"
    text type
    text bucket
    integer amount "signed"
    text currency
    timestamptz created_at
  }
```

## Admin ดูแลธุรกรรม (Phase 7A)

- `products` เพิ่ม `reject_reason` (มีเมื่อ `rejected` เท่านั้น, check `products_reject_chk`), `submitted_at`, `reviewed_at`, `reviewed_by` (FK user, set null) · index คิวตรวจ `(status, submitted_at)` (ADR-045)
- `stores` เพิ่ม `suspended_reason`, `suspended_at` · check `stores_suspended_chk`: มีเหตุผล ⇔ `status = suspended` (ADR-046)
- `reviews` เพิ่ม `hidden_reason`, `hidden_at`, `hidden_by` · check `reviews_hidden_chk`: มีเหตุผล ⇔ `status = hidden`
- `seller_payouts` ใหม่ · `seller_ledger_entries.payout_id` (unique, มี ⇔ `type = payout`, check `ledger_payout_chk`) (ADR-047)
- `notifications.type` เพิ่ม `product.approved`, `product.rejected`, `store.suspended`, `store.reinstated`, `payout.recorded`

```mermaid
erDiagram
  stores ||--o{ seller_payouts : "store_id"
  seller_payouts ||--o| seller_ledger_entries : "payout_id (unique)"
  user ||--o{ seller_payouts : "created_by"
  user ||--o{ products : "reviewed_by"
  user ||--o{ reviews : "hidden_by"
  seller_payouts {
    uuid id PK
    uuid store_id FK
    integer amount "> 0"
    text currency
    text reference "1-100 chars"
    text note "nullable"
    text created_by FK "nullable"
    timestamptz created_at
  }
```

## Admin ตั้งค่าร้านค้า (Phase 7B)

- `platform_settings` แถวเดียว (check `id = 1`, `commission_bps` 0–5000) ไม่มีแถว = ใช้ `COMMISSION_RATE_BPS` จาก env (ADR-050)
- `home_sections` (`key` 6 ค่า PK, `is_enabled`, `position`) ไม่มีแถว = ลำดับเดิมเปิดทั้งหมด (ADR-051)
- `categories` เพิ่ม `is_popular`, `popular_position` · `banners` เพิ่ม `is_active` · `flash_deals` เพิ่ม `created_by` (FK user, set null) (ADR-051/052)
- `coupons` เพิ่ม `disabled_reason`, `disabled_at`, `disabled_by` · check `coupons_disabled_chk` (ADR-053)
- `notifications.type` เพิ่ม `coupon.disabled`, `flash_deal.scheduled`

```mermaid
erDiagram
  user ||--o{ platform_settings : "updated_by"
  user ||--o{ flash_deals : "created_by"
  user ||--o{ coupons : "disabled_by"
  platform_settings {
    integer id PK "= 1"
    integer commission_bps "0-5000"
    text updated_by FK "nullable"
    timestamptz updated_at
  }
  home_sections {
    text key PK "banners|categories|flash_deals|featured|best_sellers|new_arrivals"
    boolean is_enabled
    integer position
  }
```

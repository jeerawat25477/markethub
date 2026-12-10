# Phase 3: ตะกร้าและ Wishlist

## Context
Phase 2 (Auth + บัญชี) เสร็จแล้ว (commit `e257738`) แต่ยังซื้อของไม่ได้ เพราะ buy box ใน PDP ยังเป็นข้อความ "การสั่งซื้อจะเปิดให้ใช้เร็ว ๆ นี้"
Phase 3 ครอบคลุม Master Prompt §5.3 (จำนวน + Add to Cart + Wishlist), §5.4 (Guest/Member cart, merge ไม่ซ้ำ, จัดกลุ่มตามร้าน, เพิ่ม/ลด/ลบ, ตรวจราคาและสต็อกล่าสุด, สรุปยอด, แจ้งของหมด/ราคาเปลี่ยน), §5.6 Wishlist, §8 (Cart ห้าม cache ข้ามผู้ใช้) และ §9 (`carts`, `cart_items`, `wishlists`, `wishlist_items`)
**Done เมื่อ (roadmap):** guest ใส่ของ → login → ของอยู่ครบไม่ซ้ำ และ badge อัปเดตทันที

**ตัดสินใจแล้วกับผู้ใช้ (2026-12-10):** Wishlist ต้อง login · กด Add to Cart แล้วแสดง toast ("ดูตะกร้า") + badge อัปเดต · จำนวนต่อรายการไม่เกินสต็อกและไม่เกิน 10 · ปุ่มหัวใจอยู่ใน PDP และมีหน้า `/account/wishlist`

**ไม่อยู่ใน Phase 3:** Buy Now, checkout, การจองสต็อก (Phase 4) · ช่องคูปอง (Phase 5) · หัวใจบนการ์ดสินค้า · save for later

---

## ขั้นที่ 1: Schema (`packages/db/src/schema/cart.ts`) + migration
| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `carts` | id uuid, `user_id` → user (cascade, unique: 1 ตะกร้าต่อ user), `guest_token_hash` (unique, sha256 ของ token ใน cookie), `expires_at` (guest 30 วัน), timestamps · check: มี user_id หรือ guest_token_hash อย่างใดอย่างหนึ่ง |
| `cart_items` | id, `cart_id` (cascade), `variant_id` (cascade), `quantity` (check 1–10), `price_seen_amount` + `currency` (ราคาที่ผู้ใช้เห็นล่าสุด), timestamps · **unique `(cart_id, variant_id)`** |
| `wishlists` | id, `user_id` unique (1 รายการต่อ user ตอนนี้, ตารางรองรับหลายรายการในอนาคต), timestamps |
| `wishlist_items` | id, `wishlist_id` (cascade), `variant_id` (cascade), created_at · unique `(wishlist_id, variant_id)` |

- ใช้ `timestamps` จาก `schema/columns.ts` (timestamptz) แล้ว `bun run db:generate`
- cookie ของ guest เก็บ token สุ่ม 32 ไบต์ ส่วน DB เก็บแค่ hash (ถ้า DB รั่วก็ยึดตะกร้าคนอื่นไม่ได้)

## ขั้นที่ 2: Pricing (`apps/api/src/modules/pricing/`)
- ย้าย `effectivePrice()` จาก `apps/api/src/modules/catalog/mappers.ts` มาไว้ที่นี่ (catalog import กลับไป) ตามกฎ "คำนวณเงินที่ `modules/pricing` ที่เดียว"
- `cartSummary(lines)` เป็น pure function: ยอดสินค้าตามราคาปกติ, ส่วนลด flash deal (ราคาปกติ − ราคา deal) × จำนวน, ยอดรวม และจำนวนชิ้น ใช้ integer สตางค์ล้วน (ยังไม่มีการเกลี่ย/ปัดใน Phase นี้)
- `lineState({ quantity, available, isActive, priceNow, priceSeen })` → `ok | price_changed | quantity_reduced | out_of_stock | unavailable` และ `maxQuantity = min(10, available)` (pure, unit test)

## ขั้นที่ 3: Cart API (`apps/api/src/modules/cart/`)
contracts อยู่ใน `packages/contracts/src/cart.ts` ทุก route ตอบ `Cache-Control: private, no-store`

| Route | ทำอะไร |
|---|---|
| `GET /api/cart` | ตะกร้าจัดกลุ่มตามร้าน: รูป, ชื่อ, ตัวเลือก, SKU, ราคาปัจจุบัน/ขีดฆ่า, สถานะของแต่ละรายการ, `maxQuantity` และสรุปยอด |
| `GET /api/cart/count` | จำนวนชิ้นรวม (สำหรับ badge, เบามาก) |
| `POST /api/cart/items` | `{ variantId, quantity }` บวกเพิ่มถ้ามีอยู่แล้ว ตัดไม่ให้เกิน `min(10, available)` และตอบว่าถูกตัดหรือไม่ · ของหมด/ปิดขายได้ 409 |
| `PATCH /api/cart/items/:variantId` | ตั้งจำนวนใหม่ (1–max) |
| `DELETE /api/cart/items/:variantId` | ลบรายการ |
| `POST /api/cart/acknowledge` | ผู้ใช้รับทราบราคาใหม่ → `price_seen = ราคาปัจจุบัน` (Phase 4 จะไม่ให้ checkout จนกว่าจะรับทราบ) |

- **หาตะกร้า:** ถ้ามี session ใช้ตะกร้าของ user ถ้าไม่มีใช้ cookie `mh.cart` (httpOnly, SameSite=Lax, secure ตาม `APP_URL`, 30 วัน) · GET ไม่สร้างตะกร้าใหม่ ส่วนการเพิ่มของครั้งแรกจะสร้างตะกร้าและตั้ง cookie
- **กันรายการซ้ำ:** `INSERT … ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = least(cart_items.quantity + excluded.quantity, cap)` จึงกดพร้อมกันหลายครั้งก็ไม่ได้แถวซ้ำ
- ราคาและสต็อกคำนวณใหม่ทุกครั้งที่อ่าน (join `inventory`, flash deal ที่กำลังมี) ไม่เชื่อค่าจาก client และ Phase นี้ยังไม่จองสต็อก
- **Merge ตอน login:** `createAuth` รับ callback `onSessionCreated({ userId, headers, setCookie })` (แบบเดียวกับ `sendMail`) แล้วผูกกับ Better Auth `hooks.after` (`createAuthMiddleware`, เช็ค `ctx.context.newSession`) ซึ่งครอบทั้ง sign-in และ auto sign-in หลังยืนยันอีเมล
  - ใน transaction เดียว: lock ตะกร้า user (`pg_advisory_xact_lock`) → `INSERT … SELECT` จากตะกร้า guest แบบ on conflict บวกจำนวนและตัดที่ cap → ลบตะกร้า guest → ลบ cookie
  - ถ้า merge ล้มเหลว ต้องไม่ทำให้ login ล้ม (log แล้วเก็บตะกร้า guest ไว้)
- **ทำความสะอาด:** job ใน worker รายวัน ลบตะกร้า guest ที่หมดอายุ (BullMQ repeatable, ตามขั้นตอนใน `systemPatterns.md`)

## ขั้นที่ 4: Wishlist API (`apps/api/src/modules/wishlist/`, `{ auth: true }`)
| Route | ทำอะไร |
|---|---|
| `GET /api/wishlist` | รายการพร้อมข้อมูลการ์ด ตัวเลือก ราคาปัจจุบัน และสต็อก |
| `GET /api/wishlist/ids` | variantId ทั้งหมด (ให้ PDP แสดงสถานะหัวใจฝั่ง client, หน้า PDP ยัง cache ได้) |
| `PUT /api/wishlist/items/:variantId` / `DELETE …` | เพิ่ม/ลบ แบบ idempotent |
| `POST /api/wishlist/items/:variantId/move-to-cart` | ใส่ตะกร้า (กติกาเดียวกับ cart) แล้วลบออกจาก wishlist ใน transaction เดียว |

## ขั้นที่ 5: Web
- **`CartProvider`** (client, ใน `[locale]/layout.tsx`): เก็บจำนวนชิ้น โหลดจาก `/api/cart/count` ตอนเปิดหน้าและเมื่อสถานะ session เปลี่ยน (หลัง login/merge, logout) และมี `setCount()` ให้ทุกที่ที่แก้ตะกร้าอัปเดต badge ทันทีจาก response
- **Header:** `CartLink` ที่ไอคอนตะกร้า + badge (`data-testid="cart-count"`, `aria-label` บอกจำนวน) ข้าง `AccountMenu`
- **PDP buy box** (`components/product/buy-box.tsx` แทน `cartComing`):
  - ตัวเลือกจำนวน 1–`min(10, available)` · ปุ่ม Add to Cart (ปิดเมื่อของหมด) → toast "เพิ่มลงตะกร้าแล้ว" + ปุ่ม "ดูตะกร้า" และแจ้งถ้าจำนวนถูกตัด
  - ปุ่มหัวใจ (`aria-pressed`): ยังไม่ login จะพาไป `/sign-in?next=<หน้านี้>` · login แล้วโหลดสถานะจาก `/api/wishlist/ids`
  - ไม่มีปุ่ม Buy Now จนถึง Phase 4 (ห้ามมีปุ่มที่ไม่ทำงาน)
- **`/cart`** (render ต่อ request, ส่ง cookie ผ่าน `apiGet({ auth: true })` ซึ่งส่ง cookie guest ไปด้วย):
  - กลุ่มตามร้าน → รายการ (รูป, ชื่อ, ตัวเลือก, ราคา, ตัวเลือกจำนวน, ลบ) และกล่องสรุปยอด (ยอดสินค้า, ส่วนลด flash deal, ยอดรวม)
  - แจ้งชัดต่อรายการ: ราคาเปลี่ยนจาก X เป็น Y (+ ปุ่มรับทราบ), เหลือน้อยกว่าที่ใส่ (ลดให้แล้ว), ของหมด/เลิกขาย (ไม่นับในยอด)
  - empty state + skeleton · ช่องคูปองยังไม่มี (Phase 5) และปุ่มชำระเงินมาใน Phase 4 (ระหว่างนี้แสดงข้อความแทน)
- **`/account/wishlist`**: การ์ดพร้อมปุ่ม "ย้ายลงตะกร้า" และ "ลบ" · เพิ่มใน `account-nav` และ `AccountMenu`
- `proxy.ts` ใส่ `private, no-store` ให้ `/cart` อยู่แล้ว · ข้อความทั้งหมดอยู่ใน `messages/{th,en}.json`

## ขั้นที่ 6: Tests
- **Unit:** `cartSummary`, `lineState`/cap, `effectivePrice` (ย้ายตามมา) และตัวช่วยฝั่ง web ที่เพิ่ม
- **Integration (`cart.integration.test.ts`):**
  - guest เพิ่มของ → ได้ cookie และตะกร้า · เพิ่มซ้ำได้บวกจำนวน · ส่งพร้อมกัน 10 ครั้งได้แถวเดียวและไม่เกิน cap
  - ของหมด/ปิดขายได้ 409 · สต็อกลดลง → สถานะ `quantity_reduced` · แก้ราคา variant → `price_changed` และหายหลัง acknowledge
  - สรุปยอดเมื่อมี flash deal ถูกทุกสตางค์
  - merge ตอน login: รายการที่ซ้ำกันบวกจำนวน (ตัดที่ cap), ไม่มีแถวซ้ำ, ตะกร้า guest ถูกลบ และ cookie ถูกล้าง · ผ่าน auto sign-in หลังยืนยันอีเมลก็ merge
  - cookie ปลอม/ของคนอื่นไม่เห็นตะกร้าใคร · wishlist ไม่ login ได้ 401, เพิ่มซ้ำไม่ซ้ำแถว, move-to-cart
- **E2E (`e2e/cart.spec.ts`, desktop + มือถือ):**
  - guest เปิด PDP → เลือก variant + จำนวน → Add to Cart → badge เปลี่ยนทันที (ไม่ reload) → `/cart` จัดกลุ่มตามร้าน → เพิ่ม/ลด/ลบ แล้วยอดเปลี่ยน
  - user ที่มีของในตะกร้าอยู่แล้ว (สินค้าเดียวกัน 1 ชิ้น) logout → ใส่ของแบบ guest → login → ของครบ ไม่ซ้ำ จำนวนรวมถูก และ badge ถูกทันที
  - หัวใจตอนยังไม่ login → หน้า sign-in → กลับมา → กดหัวใจ → `/account/wishlist` → ย้ายลงตะกร้า
  - variant ที่ของหมดกด Add to Cart ไม่ได้ · response ของ `/cart` มี `private, no-store`
  - E2E เดิม (catalog, account) ต้องยังผ่าน (เช็คว่า test ของ PDP ที่หาข้อความ "เร็ว ๆ นี้" ถูกปรับ)

## ขั้นที่ 7: เอกสารและ commit
- `docs/phases/phase-3.md` (แผนนี้), ER Diagram (เพิ่ม 4 ตาราง), ADR (guest cart token + merge ใน auth hook, การรับทราบราคา, ย้าย pricing), `progress.md`, roadmap Phase 3 ✅ / Phase 4 ถัดไป, `activeContext.md`, กับดักใหม่ใน `techContext.md`
- commit แยกเมื่อผ่านทุกข้อด้านล่าง

## ไฟล์หลัก
- `packages/db/src/schema/cart.ts` (+ index, migration) · `packages/contracts/src/cart.ts`
- `packages/auth/src/index.ts` (hook `onSessionCreated`) · `apps/api/src/lib/auth.ts`
- `apps/api/src/modules/{pricing,cart,wishlist}/*`, `apps/api/src/app.ts`, `apps/worker/src/jobs/` (cleanup)
- `apps/web/src/components/{cart/*,product/buy-box.tsx,layout/cart-link.tsx}`, `app/[locale]/{cart,account/wishlist}/*`, `site-header.tsx`, `product-view.tsx`, `account-nav.tsx`, `account-menu.tsx`, messages
- ใช้ของเดิม: `apiGet({ auth })` (`apps/web/src/lib/api.ts`), `apiSend` (`client-api.ts`), `Toaster`, `Price` (`components/catalog/price.tsx`), `guarded()` แบบใน account routes, `authPlugin` macros, helper E2E `createVerifiedUser`/`otherSession`

## การตรวจสอบ (Definition of done)
```
bun run db:generate && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e
```
- เปิดด้วยตาที่ 1280px และ 375px: buy box, toast, badge, หน้าตะกร้า (จัดกลุ่ม, แจ้งราคาเปลี่ยน/ของหมด), หน้า wishlist และใช้คีย์บอร์ดได้ครบ
- `curl -I` หน้า `/cart` ใน production build ต้องได้ `Cache-Control: private, no-store`

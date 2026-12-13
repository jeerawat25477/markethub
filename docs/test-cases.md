# Test Cases — MarketHub

ตาราง test case ของระบบ แบ่งหมวดตาม Master Prompt (`docs/master-prompt.md`) ทุกข้อชี้ไปที่ไฟล์เทสต์ที่มีอยู่จริง และ **ผลมาจากการรันจริง** ไม่ได้ใส่เอง

## ผลการรันล่าสุด · 2026-12-13

| ชั้น | เครื่องมือ | คำสั่ง | ผล |
|---|---|---|---|
| Unit | `bun test` | `bun run test` | **133 ผ่าน · 0 ไม่ผ่าน** (24 ไฟล์) |
| Integration (API + DB จริง) | `bun test` + Postgres 18 + Redis 8 + RustFS | `bun run test:integration` | **99 ผ่าน · 0 ไม่ผ่าน** (12 ไฟล์) |
| E2E (browser จริง) | Playwright 1.65.2 · Desktop Chrome + Pixel 7 | `E2E_BASE_URL=http://localhost:3000 bun run e2e` | **81 ผ่าน · 0 ไม่ผ่าน · 7 ข้ามตามที่ออกแบบ** (11 ไฟล์) |

รันกับ Docker stack (`docker compose --profile app up --build -d --wait`) · "ข้ามตามที่ออกแบบ" คือเทสต์ที่ตั้งใจรันเฉพาะคอมหรือเฉพาะมือถือ เช่น เมนูหมวดด้วยคีย์บอร์ดมีแค่บนคอม ส่วน drawer มีแค่บนมือถือ

## วิธีอ่านตาราง

- **TC** รหัสหมวด-ลำดับ เช่น `TC-CO-03` = หมวด Checkout ข้อที่ 3
- **วิธีตรวจ**
  - `E2E` = Playwright เปิด browser แล้วกดเว็บแทนคน ไฟล์อยู่ที่ `apps/web/e2e/`
  - `INT` = integration test ยิง API กับฐานข้อมูลจริง ไฟล์อยู่ที่ `apps/api/src/**/*.integration.test.ts`
  - `UNIT` = ตรวจฟังก์ชันย่อย เช่น การคิดเงิน
  - `manual` = คนกดตรวจเองตามขั้นตอน (ท้ายไฟล์)
- **ผล** `PASS (คอม+มือถือ)` = ผ่านทั้ง 2 ขนาดจอ · `PASS (คอม)` = เทสต์นี้รันเฉพาะคอม

## วิธีรันเอง

```powershell
docker compose --profile app up --build -d --wait
```

```powershell
bun run test
```

```powershell
bun run test:integration
```

```powershell
$env:E2E_BASE_URL="http://localhost:3000"; bun run e2e -- --ui
```

`--ui` เปิดหน้าต่าง Playwright ให้กดรันทีละเทสต์และดู browser ทำงานทีละขั้น

---

## 01 — ระบบพื้นฐาน (Master Prompt §1, §2, §8)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-SYS-01 | เว็บเป็นภาษาไทยเป็นค่าเริ่มต้น และ health check ครบ (DB, Redis, storage, worker) | E2E `foundation.spec.ts` | PASS (คอม+มือถือ) |
| TC-SYS-02 | สลับภาษาไทย ↔ อังกฤษ | E2E `foundation.spec.ts` | PASS (คอม+มือถือ) |
| TC-SYS-03 | สมัครและ cookie ทำงานผ่าน `/api` บน origin เดียวกับเว็บ | E2E `foundation.spec.ts` | PASS (คอม+มือถือ) |
| TC-SYS-04 | browser อัปโหลดไฟล์ตรงเข้า object storage (presigned URL) | E2E `foundation.spec.ts` | PASS (คอม+มือถือ) |
| TC-SYS-05 | อัปโหลดต้อง login ก่อน | E2E `foundation.spec.ts` | PASS (คอม+มือถือ) |
| TC-SYS-06 | อีเมลวิ่ง API → outbox → BullMQ → worker → SMTP | E2E `foundation.spec.ts` | PASS (คอม+มือถือ) |
| TC-SYS-07 | ตรวจค่า env ตอนเริ่มระบบ | UNIT `packages/config/src/index.test.ts` (4) | PASS |
| TC-SYS-08 | ชื่อคิวและ payload ของงาน, ลายเซ็น webhook | UNIT `packages/queue/src/*.test.ts` (6) | PASS |
| TC-SYS-09 | storage: key/URL สาธารณะ | UNIT `packages/storage/src/index.test.ts` (5) | PASS |
| TC-SYS-10 | migration รันซ้ำได้โดยไม่เปลี่ยนอะไร | INT `hardening.integration.test.ts` | PASS |

## 02 — หน้าแรก (§5.1)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-HM-01 | section หน้าแรกมีข้อมูลครบ และ flash deal กำลังจัดอยู่ | INT `catalog.integration.test.ts` | PASS |
| TC-HM-02 | admin ปิด section + เพิ่มแบนเนอร์ → ลูกค้าเห็นภายใน 1 นาที | E2E `admin-settings.spec.ts` | PASS (คอม) |
| TC-HM-03 | สินค้าที่ดูล่าสุด (Recently Viewed) ขึ้นบนหน้าแรก | E2E `catalog.spec.ts` | PASS (คอม+มือถือ) |
| TC-HM-04 | เมนูหมวดหมู่ใช้ด้วยคีย์บอร์ดได้ | E2E `catalog.spec.ts` | PASS (คอม) |
| TC-HM-05 | เมนู drawer บนมือถือแสดงหมวดหมู่ | E2E `catalog.spec.ts` | PASS (มือถือ) |
| TC-HM-06 | footer มีลิงก์หน้าช่วยเหลือ, หัวข้อที่ไม่มีได้ 404 | E2E `account.spec.ts` | PASS (คอม+มือถือ) |

## 03 — ค้นหาและรายการสินค้า (§5.2)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-SR-01 | ค้นหาภาษาไทย → กรองราคา → เรียง → ทุกอย่างอยู่ใน URL ย้อนกลับได้ | E2E `catalog.spec.ts` | PASS (คอม+มือถือ) |
| TC-SR-02 | ค้นคำไทยที่อยู่กลางคำได้ ("ยืด" เจอ "เสื้อยืด") | INT `catalog.integration.test.ts` | PASS |
| TC-SR-03 | จัดอันดับ: ชื่อสินค้าตรงมาก่อนเจอแค่ในหมวด | INT `catalog.integration.test.ts` | PASS |
| TC-SR-04 | หลายคำต้องตรงทุกคำ, อักขระพิเศษ `%` `_` ไม่พัง | INT `catalog.integration.test.ts` | PASS |
| TC-SR-05 | กรอง/เรียงราคาใช้ราคาจริงหลังดีล | INT `catalog.integration.test.ts` | PASS |
| TC-SR-06 | หมวดรวมหมวดย่อย พร้อม breadcrumb | INT `catalog.integration.test.ts` | PASS |
| TC-SR-07 | ตัวกรอง (facet) ไม่ตัดตัวเลือกของตัวเอง ทำให้ขยายการเลือกได้ | INT `catalog.integration.test.ts` | PASS |
| TC-SR-08 | แบ่งหน้า: จำนวนรวมถูกแม้เลยหน้าสุดท้าย | INT `catalog.integration.test.ts` | PASS |
| TC-SR-09 | กรองเฉพาะที่มีของ ตัดสินค้าหมดออก | INT `catalog.integration.test.ts` | PASS |
| TC-SR-10 | ค่า query ผิดรูปแบบได้ 422 | INT `catalog.integration.test.ts` | PASS |
| TC-SR-11 | ค้นไม่เจอ มีคำอธิบายและทางไปต่อ | E2E `catalog.spec.ts` | PASS (คอม+มือถือ) |
| TC-SR-12 | การแปลงคำค้นและตัวกรอง | UNIT `db/search.test.ts`, `catalog/filters.test.ts`, `web/lib/catalog.test.ts` (13) | PASS |
| TC-SR-13 | ค้นหาครั้งที่สองจากหน้าผลลัพธ์ ชื่อแท็บต้องเปลี่ยนตาม (ไทย + อังกฤษ, login อยู่) | E2E `catalog.spec.ts` | PASS (คอม+มือถือ) · ล้มก่อนแก้ |

## 04 — หน้าสินค้า (§5.3)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-PD-01 | เลือก variant แล้วราคา สต็อก และ URL เปลี่ยนตาม | E2E `catalog.spec.ts` | PASS (คอม+มือถือ) |
| TC-PD-02 | รายละเอียดสินค้า: variant, สต็อก, ตัวเลือก, breadcrumb | INT `catalog.integration.test.ts` | PASS |
| TC-PD-03 | สินค้า/หมวดที่ไม่มีหรือถูกซ่อน ได้ 404 จริง | E2E `catalog.spec.ts` + INT `catalog.integration.test.ts` | PASS |
| TC-PD-04 | sitemap มีเฉพาะสินค้าที่ขายอยู่ (SEO) | INT `hardening.integration.test.ts` | PASS |
| TC-PD-05 | canonical / hreflang ของหน้า | UNIT `web/lib/seo.test.ts` (3) | PASS |

## 05 — ตะกร้าและรายการโปรด (§5.4)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-CT-01 | guest เพิ่มสินค้า เปลี่ยนจำนวน ลบ | E2E `cart.spec.ts` | PASS (คอม+มือถือ) |
| TC-CT-02 | ตะกร้า guest รวมกับตะกร้าสมาชิกตอน login ไม่หาย ไม่ซ้ำ | E2E `cart.spec.ts` + INT `cart.integration.test.ts` | PASS |
| TC-CT-03 | กดเพิ่มพร้อมกันได้บรรทัดเดียว จำนวนไม่เกิน 10 | INT `cart.integration.test.ts` | PASS |
| TC-CT-04 | cookie ปลอมหรือไม่มี cookie เห็นตะกร้าว่าง | INT `cart.integration.test.ts` | PASS |
| TC-CT-05 | สินค้าหมดเพิ่มไม่ได้ และแสดงว่าหมด | E2E `cart.spec.ts` + INT `cart.integration.test.ts` | PASS |
| TC-CT-06 | สต็อกเหลือน้อยกว่าในตะกร้า นับเท่าที่มี | INT `cart.integration.test.ts` | PASS |
| TC-CT-07 | ราคาเปลี่ยน แจ้งจนกว่าลูกค้ารับทราบ | INT `cart.integration.test.ts` | PASS |
| TC-CT-08 | ส่วนลดจาก flash deal คิดถูกถึงสตางค์ | INT `cart.integration.test.ts` | PASS |
| TC-CT-09 | คูปอง: โค้ดไม่มีถูกปฏิเสธ, ยอดไม่ถึงขั้นต่ำบอกว่าขาดเท่าไร | INT `coupons.integration.test.ts` | PASS |
| TC-CT-10 | wishlist: guest ถูกพาไป login แล้วบันทึกและย้ายลงตะกร้าได้ | E2E `cart.spec.ts` + INT `cart.integration.test.ts` | PASS |
| TC-CT-11 | หน้าตะกร้าไม่ถูก cache ข้ามผู้ใช้ | E2E `cart.spec.ts` | PASS (คอม+มือถือ) |

## 06 — Checkout และชำระเงิน (§5.5, §10)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-CO-01 | ค้นหา → ตะกร้า → checkout → จ่ายเงิน → ได้ออเดอร์ และสต็อกลดจริง | E2E `checkout.spec.ts` | PASS (คอม+มือถือ) |
| TC-CO-02 | Buy Now ไม่แตะตะกร้า, จ่ายไม่สำเร็จแล้วออเดอร์ถูกยกเลิก | E2E `checkout.spec.ts` | PASS (คอม+มือถือ) |
| TC-CO-03 | กดสั่งซื้อรัว 2 ครั้ง ได้ออเดอร์เดียว | E2E `checkout.spec.ts` + INT `orders.integration.test.ts` | PASS |
| TC-CO-04 | ยังไม่ login ถูกพาไปหน้า sign-in, หน้า checkout ไม่ถูก cache | E2E `checkout.spec.ts` | PASS (คอม+มือถือ) |
| TC-CO-05 | ส่งด่วน, ตัดสต็อก, ล้างตะกร้า, ส่งอีเมลยืนยัน | INT `orders.integration.test.ts` | PASS |
| TC-CO-06 | Idempotency key: key เดิมได้ออเดอร์เดิม, key ซ้ำคนละคำขอถูกปฏิเสธ | INT `orders.integration.test.ts` | PASS |
| TC-CO-07 | 20 คนแย่งซื้อของ 5 ชิ้นสุดท้ายพร้อมกัน ได้ 5 ออเดอร์พอดี (ไม่ oversell) | INT `orders.integration.test.ts` | PASS |
| TC-CO-08 | เงื่อนไขที่ห้ามสั่ง: ราคาเปลี่ยน, หมด, ไม่มีที่อยู่, ใช้ของคนอื่น | INT `orders.integration.test.ts` | PASS |
| TC-CO-09 | webhook ซ้ำไม่เปลี่ยนอะไร, ลายเซ็นผิดถูกปฏิเสธ | INT `orders.integration.test.ts` | PASS |
| TC-CO-10 | จ่ายไม่สำเร็จ คืนสต็อก ยกเลิกออเดอร์ ตะกร้ายังอยู่ | INT `orders.integration.test.ts` | PASS |
| TC-CO-11 | worker ปลดการจองที่หมดเวลา, จ่ายช้าแล้วจองใหม่ได้ | INT `orders.integration.test.ts` | PASS |
| TC-CO-12 | จ่ายช้าแต่ของขายไปแล้ว คืนเงินอัตโนมัติและบันทึกไว้ | INT `orders.integration.test.ts` | PASS |
| TC-CO-13 | ออเดอร์ค้างจ่ายเกิน 1 ชม. หลังหมดเวลาถูกยกเลิก | INT `orders.integration.test.ts` | PASS |
| TC-CO-14 | คูปองผ่าน checkout ยอดตรงถึงสตางค์, จ่ายไม่สำเร็จคืนสิทธิ์ใช้คูปอง | INT `coupons.integration.test.ts` | PASS |
| TC-CO-15 | สิทธิ์คูปองสุดท้ายไปถึงผู้ซื้อคนเดียวเมื่อแย่งกัน | INT `coupons.integration.test.ts` | PASS |
| TC-CO-16 | การคิดเงิน: ส่วนลด → ภาษี → ค่าส่ง, ปัดเศษ, VAT 7% | UNIT `pricing/{pricing,checkout,coupon}.test.ts` (26) + `contracts/money.test.ts` (3) | PASS |
| TC-CO-17 | state machine ของ Order / Payment / Fulfillment / Refund | UNIT `orders/state.test.ts` (9) | PASS |

## 07 — บัญชีลูกค้า (§5.6)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-AC-01 | สมัคร → ยืนยันอีเมลจากลิงก์ → login อัตโนมัติ | E2E `account.spec.ts` + INT `account.integration.test.ts` | PASS |
| TC-AC-02 | ยังไม่ยืนยันอีเมล login ไม่ได้, อีเมลตามภาษาของผู้ใช้ | INT `account.integration.test.ts` | PASS |
| TC-AC-03 | ลืมรหัสผ่าน → ลิงก์ทางอีเมล → รหัสใหม่ใช้ได้ รหัสเก่าใช้ไม่ได้ | E2E `account.spec.ts` + INT `account.integration.test.ts` | PASS |
| TC-AC-04 | ออกจากระบบจากเมนูบัญชี | E2E `account.spec.ts` | PASS (คอม+มือถือ) |
| TC-AC-05 | หน้าบัญชีพาไป login แล้วกลับมาหน้าเดิม | E2E `account.spec.ts` | PASS (คอม+มือถือ) |
| TC-AC-06 | ข้อมูลบัญชีไม่ถูก cache ข้ามผู้ใช้ | E2E `account.spec.ts` + INT `hardening.integration.test.ts` | PASS |
| TC-AC-07 | สมุดที่อยู่: เพิ่ม, ตั้งค่าเริ่มต้น, ลบ | E2E `account.spec.ts` + INT `account.integration.test.ts` | PASS |
| TC-AC-08 | ที่อยู่: ค้นตำบลด้วยชื่อไทย/รหัสไปรษณีย์, รหัสไม่ตรงตำบลถูกปฏิเสธ | INT `account.integration.test.ts` | PASS |
| TC-AC-09 | ที่อยู่สูงสุด 10 รายการแม้ส่งพร้อมกัน, ที่อยู่ของคนอื่นมองไม่เห็น | INT `account.integration.test.ts` | PASS |
| TC-AC-10 | แก้โปรไฟล์ ชื่อ เบอร์ ภาษา | INT `account.integration.test.ts` | PASS |
| TC-AC-11 | ผู้ใช้ที่ถูกแบน login ไม่ได้ | INT `account.integration.test.ts` | PASS |
| TC-AC-12 | ข้อความ error ของการ login/สมัคร | UNIT `web/lib/auth-errors.test.ts` (8), `auth/emails.test.ts` (3) | PASS |

## 08 — หลังการขาย: ยกเลิก คืนสินค้า รีวิว (§5.6, §6)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-AS-01 | ยกเลิกก่อนแพ็ก → รับของ → รีวิว → คืน 1 ชิ้น → ร้านเห็นยอดเงิน | E2E `after-sales.spec.ts` | PASS (คอม+มือถือ) |
| TC-AS-02 | ยกเลิกหลังจ่ายก่อนแพ็ก ได้เงินคืนครบ ค่าธรรมเนียมคืนด้วย | INT `after-sales.integration.test.ts` | PASS |
| TC-AS-03 | แพ็กแล้วผู้ซื้อยกเลิกไม่ได้ ร้านยกเลิกได้จนกว่าจะส่ง | INT `after-sales.integration.test.ts` | PASS |
| TC-AS-04 | ขอคืน → อนุมัติ → ส่งคืน → รับคืน → คืนเงินบางส่วนตามสัดส่วน | INT `after-sales.integration.test.ts` | PASS |
| TC-AS-05 | หมดสิทธิ์คืน 7 วันหลังได้รับ, คำขอที่ถูกปฏิเสธปลดสินค้าคืน | INT `after-sales.integration.test.ts` | PASS |
| TC-AS-06 | รีวิวได้เฉพาะคนที่ได้รับของ ครั้งเดียว, คะแนนเฉลี่ยอัปเดต, ร้านตอบได้ครั้งเดียว | INT `after-sales.integration.test.ts` | PASS |
| TC-AS-07 | การคิดเงินคืนและค่าธรรมเนียมคืน | UNIT `pricing/after-sale.test.ts` (8) | PASS |

## 09 — Seller Center (§6)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-SL-01 | สมัครเป็นผู้ขาย → admin อนุมัติ → ลงสินค้า → ลูกค้าซื้อได้ | E2E `seller.spec.ts` + INT `seller.integration.test.ts` | PASS |
| TC-SL-02 | ถูกปฏิเสธเห็นเหตุผลและสมัครใหม่ได้ | INT `seller.integration.test.ts` | PASS |
| TC-SL-03 | นำเข้า CSV สร้างสินค้าร่าง และรายงานแถวที่ผิด | E2E `seller.spec.ts` + INT `seller.integration.test.ts` + UNIT `import-rows.test.ts`, `csv.test.ts` (22) | PASS |
| TC-SL-04 | ไฟล์ CSV ไม่มีคอลัมน์ที่ต้องใช้ ล้มทั้งไฟล์ | INT `seller.integration.test.ts` | PASS |
| TC-SL-05 | ปรับสต็อกบันทึก movement และติดลบเกินที่จองไม่ได้ | INT `seller.integration.test.ts` | PASS |
| TC-SL-06 | ร้านมองไม่เห็นและแก้สินค้าของร้านอื่นไม่ได้ | INT `seller.integration.test.ts` | PASS |
| TC-SL-07 | รูปสินค้าได้ thumbnail จาก worker | INT `seller.integration.test.ts` | PASS |
| TC-SL-08 | ออเดอร์จ่ายแล้ว → แจ้งร้าน → แพ็ก → ส่งพร้อมเลขพัสดุ → ผู้ซื้อยืนยันรับ | E2E `seller-orders.spec.ts` + INT `seller-orders.integration.test.ts` | PASS |
| TC-SL-09 | พัสดุส่งเกิน 7 วัน ปิดอัตโนมัติ | INT `seller-orders.integration.test.ts` | PASS |
| TC-SL-10 | แจ้งเตือนสินค้าใกล้หมดครั้งเดียวจนกว่าจะอ่าน | INT `seller-orders.integration.test.ts` | PASS |
| TC-SL-11 | คูปองร้าน: สร้าง, กันโค้ดซ้ำ, ล็อกค่าเมื่อมีคนใช้แล้ว | INT `seller-orders.integration.test.ts` | PASS |
| TC-SL-12 | ยอดเงินร้านย้ายเป็น "ถอนได้" หลังพ้นช่วงคืนสินค้า ครั้งเดียว (ledger) | INT `after-sales.integration.test.ts` | PASS |
| TC-SL-13 | ลูกค้าเข้า Seller Center และหน้า admin ไม่ได้ | E2E `seller.spec.ts` | PASS (คอม+มือถือ) |

## 10 — Admin (§7)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-AD-01 | ลูกค้าและผู้ขายเข้า route ของ admin ไม่ได้ (401/403) | E2E `admin.spec.ts` + INT `admin.integration.test.ts`, `admin-settings.integration.test.ts` | PASS |
| TC-AD-02 | ตรวจสินค้าก่อนขาย: ปฏิเสธพร้อมเหตุผล → แก้ → ส่งใหม่ → อนุมัติ → ถอด | E2E `admin.spec.ts` + INT `admin.integration.test.ts` | PASS |
| TC-AD-03 | ระงับร้าน สินค้าหายจากหน้าร้าน แต่ออเดอร์ที่จ่ายแล้วยังส่งได้ | E2E `admin.spec.ts` + INT `admin.integration.test.ts` | PASS |
| TC-AD-04 | บันทึกการจ่ายเงินให้ร้าน (payout) จากยอดที่ถอนได้เท่านั้น ทีละรายการ | E2E `admin.spec.ts` + INT `admin.integration.test.ts` | PASS |
| TC-AD-05 | ผู้ใช้: เปลี่ยน role, แบนแล้วออกจากระบบทุกเครื่อง, ปลดแบน, ทำกับตัวเองไม่ได้ | INT `admin.integration.test.ts` | PASS |
| TC-AD-06 | ดูออเดอร์: การชำระ, ส่วนของแต่ละร้าน, ledger, ประวัติ; dashboard นับถูก | E2E `admin.spec.ts` + INT `admin.integration.test.ts` | PASS |
| TC-AD-07 | admin จัดการคืนสินค้าได้เมื่อร้านเลยกำหนด | INT `admin.integration.test.ts` | PASS |
| TC-AD-08 | ซ่อนรีวิว คะแนนเปลี่ยนตาม, แสดงกลับได้ | INT `admin.integration.test.ts` | PASS |
| TC-AD-09 | Audit log แบ่งหน้าและกรองได้; สถานะคิวงาน | INT `admin.integration.test.ts` | PASS |
| TC-AD-10 | หมวดหมู่: สร้าง, slug ไม่ซ้ำ, 2 ระดับ, ลบได้เมื่อไม่มีสินค้า | INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-11 | แบรนด์และ attribute ที่มีสินค้าใช้ลบไม่ได้ | INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-12 | section หน้าแรก, สินค้าแนะนำ, แบนเนอร์ | E2E `admin-settings.spec.ts` + INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-13 | flash deal: ตั้ง → ลูกค้าเห็นราคาดีล → จบดีลราคากลับ | E2E `admin-settings.spec.ts` + INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-14 | ปิดคูปองร้านพร้อมเหตุผล ร้านเห็นเหตุผลและเปิดคืนไม่ได้ | E2E `admin-settings.spec.ts` + INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-15 | ค่าธรรมเนียมใหม่ใช้กับออเดอร์ใหม่เท่านั้น | E2E `admin-settings.spec.ts` + INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-16 | ค่าส่งกลางใหม่มีผลกับ checkout, ต้องเปิดอย่างน้อย 1 วิธี | INT `admin-settings.integration.test.ts` | PASS |
| TC-AD-17 | Export CSV: หัวคอลัมน์, ยอดเป็นบาท, ช่วงวันถูกตรวจ, บันทึก audit | E2E `admin-settings.spec.ts` + INT `admin-settings.integration.test.ts` + UNIT `admin/rules.test.ts` (4) | PASS |

## 11 — ความปลอดภัย (ADR-007, ADR-055, ADR-056)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-SEC-01 | login ถูกจำกัดจำนวนครั้งต่อ IP | INT `account.integration.test.ts` | PASS |
| TC-SEC-02 | ตะกร้าเกิน 60 ครั้ง/นาที ได้ 429 + Retry-After, IP อื่นไม่โดน | INT `rate-limit.integration.test.ts` | PASS |
| TC-SEC-03 | ผู้ใช้ที่ login นับแยกต่อบัญชีแม้อยู่ IP เดียวกัน | INT `rate-limit.integration.test.ts` | PASS |
| TC-SEC-04 | การหา IP ผู้เรียกหลัง proxy, Redis ล่มแล้วไม่บล็อกร้าน | UNIT `rate-limit.test.ts` (6), `auth/index.test.ts` (6) | PASS |
| TC-SEC-05 | security headers: CSP, frame-ancestors, nosniff, ไม่มี x-powered-by | E2E `a11y.spec.ts` + UNIT `security-headers.test.ts` (4) | PASS |
| TC-SEC-06 | ทุก response ของ API มี nosniff, ข้อมูลส่วนตัวเป็น no-store | INT `hardening.integration.test.ts` | PASS |
| TC-SEC-07 | robots.txt ห้ามหน้า checkout/บัญชี, sitemap ใช้ได้ | E2E `a11y.spec.ts` | PASS (คอม+มือถือ) |
| TC-SEC-08 | permission: ไม่มี session ได้ 401, ไม่มีสิทธิ์ได้ 403 | INT `account.integration.test.ts` | PASS |

## 12 — Accessibility (§4)

| TC | สิ่งที่ตรวจ | วิธีตรวจ | ผล |
|---|---|---|---|
| TC-A11Y-01 | หน้าสาธารณะ (หน้าแรก ค้นหา สินค้า ตะกร้า หมวด help sign-in/up `/en`) ไม่มีปัญหาระดับ serious/critical (axe WCAG 2.1 AA) | E2E `a11y.spec.ts` | PASS (คอม+มือถือ) |
| TC-A11Y-02 | หน้าบัญชีและ admin ไม่มีปัญหาระดับ serious/critical | E2E `a11y.spec.ts` | PASS (คอม) |
| TC-A11Y-03 | กด Tab ครั้งแรกเจอ "ข้ามไปที่เนื้อหา" แล้ว focus ย้ายไปเนื้อหา | E2E `a11y.spec.ts` | PASS (คอม) |

## 13 — ตรวจด้วยมือ (manual)

ข้อที่ต้องใช้ตาดู โปรแกรมตรวจแทนไม่ได้ทั้งหมด · เปิด http://localhost:3000 (Docker ต้องรันอยู่) · ผลให้กรอกเองหลังตรวจ และแนบภาพหน้าจอ

| TC | ขั้นตอน | ผลที่คาดไว้ | ผล |
|---|---|---|---|
| TC-MAN-01 | เปิดหน้าแรกที่ความกว้าง 1280px | header สีเข้ม ช่องค้นหาใหญ่ พื้นเทาอ่อน การ์ดสินค้าสีขาว มีแบนเนอร์ หมวดยอดนิยม flash deal นับถอยหลัง | PASS (`test-evidence/MAN-01-home.png`, `MAN-01-flash-countdown.png`) |
| TC-MAN-02 | ย่อจอเป็น 375px (F12 → โหมดมือถือ) เปิดหน้าแรก หน้าค้นหา หน้าสินค้า | ไม่มีแถบเลื่อนแนวนอน, มีปุ่ม ☰, ตัวกรองเปิดเป็น drawer | PASS (`test-evidence/MAN-02-*.png` 4 ภาพ: หน้าแรก, คำแนะนำค้นหา, drawer ตัวกรอง, หน้าสินค้า) |
| TC-MAN-03 | ย่อจอเป็น 768px (แท็บเล็ต) เปิดหน้าแรกและหน้าค้นหา | การ์ดเรียงพอดี ไม่ล้น | PASS (`test-evidence/MAN-03-home-768.png`, `MAN-03-search-768.png`) |
| TC-MAN-04 | หน้าสินค้า: คลิกรูปหลัก แล้วกดรูปย่อ | รูปขยาย (zoom) และเปลี่ยนตามรูปที่เลือก | PASS (`test-evidence/MAN-04-zoom.png`, `MAN-04-thumbnail.png`) |
| TC-MAN-05 | กดเพิ่มลงตะกร้า และบันทึกที่อยู่ | มี toast แจ้งผล และ skeleton ระหว่างโหลด | PASS (`test-evidence/MAN-05-toast.png`, `MAN-05-skeleton.png` ถ่ายที่เน็ตจำลอง 3G) |
| TC-MAN-06 | สลับเป็น EN ที่ header แล้วไล่หน้าหลัก ๆ | ไม่มีข้อความไทยหลงเหลือ ไม่มีคีย์ข้อความดิบ เช่น `Header.cart` | PASS (`test-evidence/MAN-06-*-en.png` 4 ภาพ; ชื่อสินค้า/สี/ชื่อร้านเป็นข้อมูลที่ร้านกรอกเป็นภาษาไทย · พบและแก้ "1 stars" → "1 star") |
| TC-MAN-07 | สมัครสมาชิกแล้วเปิด Mailpit http://localhost:8025 | อีเมลยืนยันอ่านภาษาไทยได้ ไม่เพี้ยน ลิงก์กดได้ | PASS (`test-evidence/MAN-07-email.jpg`, `MAN-07-verified.jpg`) |
| TC-MAN-08 | เปลี่ยนชื่อร้านใน `apps/web/src/config/brand.ts` แล้ว build ใหม่ | ชื่อใหม่ขึ้นที่ header, footer และ title ของหน้า | PASS หลังแก้ (`test-evidence/MAN-08-*.jpg`): เปลี่ยนเป็น "ShopThai" ใน `packages/config/src/brand.ts` ไฟล์เดียว → header, footer, title แท็บ, หน้า EN และอีเมลยืนยัน (หัวโลโก้ + subject + ท้ายอีเมล) เปลี่ยนครบ ไม่เหลือ MarketHub แล้วเปลี่ยนกลับ · **พบ**: ชื่อร้านเขียนตายตัวในข้อความ th/en 18 จุด + h1 หน้าแรก + appName ของ Better Auth (subject อีเมล) → แก้ให้ดึงจาก `brand.ts` |
| TC-MAN-09 | login admin เปิด `/admin` | ตัวเลข dashboard ตรงกับออเดอร์ที่เพิ่งสร้าง | PASS (`test-evidence/MAN-09-before.png` → `MAN-09-after.png`: ซื้อ 1 ออเดอร์ ฿390 แล้วออเดอร์ 3→4, ยอดขาย ฿1,095.30→฿1,485.30, ค่าธรรมเนียม ฿46.77→฿64.27 = +5%) |
| TC-MAN-10 | ใช้แค่คีย์บอร์ด (Tab / Enter / Esc) ไล่ค้นหา → สินค้า → ใส่ตะกร้า | เห็นกรอบ focus ทุกจุด ปิด dialog ด้วย Esc ได้ | PASS หลังแก้ (`test-evidence/MAN-10-*.png`): Tab แรกเจอ "ข้ามไปที่เนื้อหา", ปุ่ม/รูปมีกรอบ focus, dialog รูปรับ focus ที่ปุ่มปิด, Esc ปิดแล้ว focus กลับรูปเดิม · **พบ**: กรอบเหลืองของการ์ดสินค้าถูกตัดหาย (เห็นแค่ขีดเส้นใต้) → แก้ใน `product-card.tsx` |

---

## ข้อบกพร่องที่พบระหว่างรันรอบนี้ (แก้แล้ว)

| พบที่ | อาการ | สาเหตุ | แก้ |
|---|---|---|---|
| TC-MAN-06 (ค้นหา) | ค้นหาครั้งที่สองจากหน้าผลลัพธ์ หัวข้อหน้าเปลี่ยน แต่ชื่อแท็บยังเป็นคำค้นเดิม | server ส่งชื่อใหม่มาแล้ว แต่ router ฝั่ง browser ของ Next 16 ใช้ `<head>` ที่ cache ไว้ของหน้าเดิมเมื่อเปลี่ยนแค่ `?q=` (เกิดตอน login อยู่) | `components/catalog/document-title.tsx` ตั้งชื่อแท็บตามหน้า ใช้ในหน้าค้นหา · เทสต์ TC-SR-13 ล้มก่อนแก้ ผ่านหลังแก้ · ตรวจใน browser ทั้งค้นใหม่และกด Back |
| TC-CO-01 (มือถือ) | หลังจ่ายเงิน หน้าออเดอร์ค้าง "รอชำระเงิน" ไม่ขึ้นข้อความขอบคุณ | หน้าอ่านออเดอร์กับการชำระแยกกัน ถ้าอ่านตรงจังหวะที่การชำระเสร็จพอดี จะเห็นการชำระ "สำเร็จ" แต่ออเดอร์ยัง "รอชำระ" และหยุดรีเฟรช | `account/orders/[id]/page.tsx` รีเฟรชต่อจนกว่าออเดอร์จะเป็น "ชำระแล้ว" (เว้นแต่การชำระล้มเหลว) · checkout รันซ้ำ 3 รอบทั้งคอม+มือถือ ผ่าน 24/24 |
| TC-SL-08 (คอม) | เทสต์เจอช่องกรอกคูปอง 2 ช่อง | ระหว่างหน้า stream มีสำเนาซ่อนชั่วขณะ (กับดักที่รู้อยู่แล้วใน techContext) เป็นปัญหาของเทสต์ ไม่ใช่ของหน้าเว็บ | `seller-orders.spec.ts` ใช้ `.first()` · รันซ้ำ 3 รอบ ผ่าน 6/6 |
| TC-SYS-01 (คอม) | เทสต์เจอรายการสถานะระบบ 2 ชุด (เจอครั้งเดียวตอนรันเต็มชุด) | สำเนาซ่อนตอน stream แบบเดียวกับข้างบน | `foundation.spec.ts` ใช้ `.first()` · รันซ้ำ 3 รอบ ผ่าน 36/36 |
| ซ้อมเดโม | ข้อบกพร่อง 4 จุดที่เจอระหว่างซ้อมเดโม | ดู `docs/demo-script.md` | แก้แล้วพร้อมเทสต์ |
| TC-MAN-08 | เปลี่ยนชื่อใน `brand.ts` แล้วชื่อแท็บ, ปุ่ม "Sell on …", หน้าสมัครสมาชิก และ subject อีเมลยังเป็น MarketHub | ชื่อเขียนตายตัวใน `messages/th.json`/`en.json` (18 จุด), h1 หน้าแรก, `appName` ใน `packages/auth` และ subject อีเมลทดสอบ | ข้อความใช้ `{brand}` แล้ว `i18n/request.ts` ใส่ `brand.name` ตอนโหลด · h1/appName/subject อ่าน `brand.name` · ตรวจด้วยการเปลี่ยนเป็น ShopThai แล้ว build ใหม่ |
| TC-MAN-10 | กด Tab มาที่การ์ดสินค้า ไม่เห็นกรอบเหลืองรอบการ์ด เห็นแค่ชื่อขีดเส้นใต้ | การ์ดตั้ง `overflow-hidden` จึงตัดกรอบที่วาดนอกขอบการ์ด | `product-card.tsx` วาดกรอบด้านในขอบ (`ring-inset` 3px) · ตรวจใน browser ด้วยปุ่ม Tab |
| TC-MAN-06 | "1 stars & up" ในตัวกรองภาษาอังกฤษ | ข้อความไม่ได้แยกเอกพจน์/พหูพจน์ | `en.json` ใช้ ICU plural → "1 star & up" |

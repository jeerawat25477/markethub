# Progress (หลักฐานการตรวจสอบ)

บันทึกเฉพาะสิ่งที่ **ตรวจแล้วว่าทำงานจริง** พร้อมวิธีตรวจ ถ้ายังไม่ได้ตรวจให้เขียนไว้ใน `activeContext.md` แทน
ใหม่อยู่บนสุด · รูปแบบ: `วันที่ · Phase · ผ่านอะไร · ตรวจด้วยอะไร`

## 2026-12-13 · GitHub + CI เขียวครั้งแรก ✅
- ✅ push ขึ้น https://github.com/jeerawat25477/markethub (Public) · CI run 49126456553 (`56ea100`): check, integration, e2e, docker api/worker/web ผ่านทั้งหมด · deploy ผ่านแบบข้าม (ยังไม่มี secret Coolify)
- รอบแรก (`dd2ffd5`) image web ล้ม: `APP_URL` ว่างจาก repository variable ที่ยังไม่ตั้ง → แก้ `||` + เทสต์ `siteUrl` · ตรวจในเครื่องด้วย `docker build --build-arg APP_URL=` ก่อน push

## 2026-12-13 · ตรวจด้วยมือ 10 ข้อ (หมวด 13 ของ `docs/test-cases.md`) ✅
- ✅ ผู้ใช้ตรวจเอง 01–07, 09, 10 พร้อมภาพใน `docs/test-evidence/` · ข้อ 08 (เปลี่ยนชื่อร้าน) ตรวจใน browser: เปลี่ยนเป็น ShopThai ใน `brand.ts` ไฟล์เดียว → header, footer, title, หน้า EN, อีเมลยืนยันเปลี่ยนครบ แล้วเปลี่ยนกลับ
- ✅ แก้ 4 จุดที่พบ: กรอบ focus ของการ์ดสินค้าถูกตัด (`ring-inset`) · ชื่อร้านเขียนตายตัว 21 จุด → `{brand}` · "1 stars" → ICU plural · ชื่อแท็บค้างเมื่อค้นหาครั้งที่สอง (`DocumentTitle`)
- ✅ `bun run typecheck` + web lint ผ่าน · `bun run test` 133 pass · `bun run test:integration` 100 pass · E2E บน Docker `catalog.spec.ts` 12 ผ่าน 2 ข้าม (เทสต์ใหม่ TC-SR-13 ล้มก่อนแก้) · `foundation search` 12 ผ่าน
- ตรวจ "งานในคิวที่ล้มเหลว 3": เป็นงานทดสอบตกค้างช่วงพัฒนา 10–11 ธ.ค. ไม่ใช่บั๊ก (techContext)

## 2026-12-13 · ซ้อมเดโมเส้นทางหลัก (`docs/demo-script.md`) ✅
- ✅ ไล่จริงใน browser บน Docker: ค้นหา → สินค้า (เลือกสี/ขนาด) → ตะกร้า + คูปอง SIAM10 → login กลางทาง → เพิ่มที่อยู่ → ส่งด่วน (฿617.30) → จ่ายจำลอง → ผู้ขายแพ็ก/ส่ง (Kerry + เลขพัสดุ) → ลูกค้ารับของ → รีวิว 5 ดาว ขึ้นหน้าสินค้าพร้อมป้าย "ผู้ซื้อจริง" · Mailpit ได้อีเมลยืนยันและแจ้งส่ง
- ✅ `bun run demo:accounts` สร้างบัญชีเดโม 3 บทบาท (รหัสใน `DEMO_PASSWORD`)
- ✅ แก้ 4 จุด: เลือกที่อยู่ให้เมื่อเพิ่มระหว่าง checkout · ตัวเลขตะกร้าหลังจ่าย · คูปองค้างในตะกร้าหลังจ่าย · ปุ่ม "ไม่ยกเลิก" ในกล่องรีวิว/คืนสินค้า (รายละเอียดใน demo-script)
- ✅ `bun run typecheck` + `bun run --filter web lint` ผ่าน · `bun run test` 133 pass · `bun run test:integration` 100 pass 0 fail (เทสต์ใหม่ 2 จุดล้มก่อนแก้) · E2E เต็มชุดบน Docker `--workers=4` 80 ผ่าน 7 ข้าม 1 ล้ม (foundation: สำเนาซ่อนตอน stream) → แก้เทสต์ด้วย `.first()` แล้ว `foundation --repeat-each=3` 36/36

## 2026-12-13 · ตาราง test case (`docs/test-cases.md`) ✅
- ✅ `bun run test` 133 pass · `bun run test:integration` 99 pass 0 fail · Docker E2E (`E2E_BASE_URL=http://localhost:3000 bun run e2e --reporter=json`) 81 ผ่าน 7 ข้ามตามออกแบบ 0 fail · ผลรายเทสต์จาก JUnit/JSON report สรุปเป็น 131 test case ใน 13 หมวดตาม Master Prompt (+10 ข้อ manual ให้ผู้ใช้ตรวจเอง)
- ✅ แก้ bug: หน้าออเดอร์หลังจ่ายค้าง "รอชำระเงิน" เมื่อ render ตกกลางการ commit → รีเฟรชตามสถานะ order · `checkout --repeat-each=3 --workers=1` 24/24
- ✅ แก้เทสต์ `seller-orders` ช่องคูปองซ้ำชั่วขณะ (`.first()`) · repeat 3 รอบ 6/6
- ✅ Redis ย้าย host port เป็น `REDIS_PORT` (เครื่องนี้ 16379) เพราะ Windows จองช่วงพอร์ตหลัง restart · web lint + tsc ผ่าน

## 2026-12-11 · Phase 8 · Hardening + Deploy (rate limit, security headers, SEO, a11y, prod compose, CI) ✅ ส่วนโค้ด
- ✅ `bun run typecheck` ผ่านทุก workspace · `bun run --filter web lint` ผ่าน · คีย์ th/en ตรงกัน · `bun run test` 133 pass 0 fail (เพิ่ม `rate-limit.test.ts`, `security-headers.test.ts`, `seo.test.ts`)
- ✅ `bun run test:integration` 99 pass 0 fail ใน 12 ไฟล์ รวม `rate-limit.integration.test.ts` (ตะกร้า guest เกิน 60 → 429 + `Retry-After` ≤ 60, IP อื่นยัง 200 · ผู้ใช้ login บน IP เดียวกันนับแยกต่อบัญชี) และ `hardening.integration.test.ts` (`nosniff` ทุก response, `private, no-store` บนตะกร้า/ออเดอร์, sitemap มีเฉพาะสินค้าที่ขายอยู่ + เวลา ISO, migrate รันซ้ำได้)
- ✅ Docker (`docker compose --profile app up --build -d --wait`, `E2E_BASE_URL=http://localhost:3000 bun run e2e`) รอบ 1: 81 ผ่าน 7 ข้าม · รอบ 2: 80 ผ่าน 1 fail (`after-sales` ไปหน้าอื่นก่อนตอบรีวิวบันทึกเสร็จ → แก้ให้รอ response) แล้ว `after-sales --repeat-each=2` ผ่าน 4/4
- ✅ `e2e/a11y.spec.ts` (axe WCAG 2.1 A/AA ไม่มี serious/critical): หน้าแรก ค้นหา PDP ตะกร้า หมวด help sign-in/up `/en` (desktop+mobile) บัญชี/admin (desktop) · skip link ด้วยคีย์บอร์ด · headers (CSP `frame-ancestors 'none'`, `object-src 'none'`, nosniff, DENY, referrer, ไม่มี x-powered-by) · `robots.txt` ห้าม `/checkout` · `sitemap.xml` มี `/p/` + `hreflang="en"` (94 URL)
- ✅ Browser บน Docker: หน้าแรก ค้นหา PDP (th/en) ไม่มี error/CSP violation ใน console
- ✅ prod-local (`docker compose -p markethub-prod -f docker-compose.prod.yml -f docker-compose.prod.local.yml --env-file .env.prod.local up --build -d --wait`): ทุก service healthy · migrate "up to date" 694 ms รันซ้ำ 49 ms · `dist/ops/seed-geo.js` ใน container api ได้ 77/930/7,436 · `/api/health` ok ครบหลัง `storage:init` · CSP ชี้ `http://localhost:9100` ถูก
- ✅ E2E กับ prod-local (`E2E_BASE_URL=http://localhost:3100 E2E_MAILPIT=… E2E_DATABASE_URL=…` หลัง seed): checkout, cart, catalog, a11y ผ่าน (catalog ต้อง recreate web หลัง seed เพราะเมนูหมวด cache 5 นาทีตอน DB ยังว่าง)
- ✅ rate limit ผ่าน proxy จริงของ prod-local: ยิง `POST /api/cart/items` 130 ครั้งพร้อมกันจาก IP เดียว → 83 × 200, 47 × 429 · IP อื่น 200 · ตัวนับใน Redis แยกตามนาทีถูก
- ✅ `bun run storage:check` ผ่าน 5/5 ทั้ง dev RustFS (:9000) และ prod-local (:9100): เขียน/อ่าน/ลบ, CORS preflight จาก APP_URL, presigned PUT, อ่านจาก public URL ไบต์ตรง, ไฟล์นอก `public/` ได้ 403
- ✅ EXPLAIN ค้นหาบนสินค้า 5,103 ชิ้น (ตัวเลขใน techContext) ไม่ต้องเพิ่ม index
- ✅ YAML ของ `ci.yml` และ compose ทั้ง 3 ไฟล์ parse ผ่าน (js-yaml)
- ⚠️ ยังไม่ได้ทำ/ตรวจ: CI บน GitHub (ยังไม่มี remote) · R2 จริง + Coolify (ไม่มีบัญชี ทำตาม `docs/deploy.md`) · Lighthouse (ไม่มีในเครื่อง)

## 2026-12-11 · Phase 7B · Admin ตั้งค่าร้านค้า (หมวด/แบรนด์/attribute, หน้าแรก/แบนเนอร์, flash deal, คูปองร้าน, ค่าธรรมเนียม/ค่าส่ง, CSV) ✅
- ✅ `bun run db:generate` ได้ migration 0014 แล้ว `bun run db:migrate` บน dev DB
- ✅ `bun run typecheck` ผ่านทุก workspace · `bun run --filter web lint` ผ่าน · คีย์ th/en ตรงกัน · `bun run test` 120 pass (เพิ่ม `admin/rules.test.ts`: ช่วงดีล/ซ้อน, ช่วงวันรายงาน, CSV)
- ✅ `bun run test:integration` 94 pass 0 fail ใน 10 ไฟล์ รวม `admin-settings.integration.test.ts` 11 เคส: 401/403 ทุก route ใหม่ · หมวด/แบรนด์ที่มีสินค้าลบไม่ได้, slug ซ้ำ 409, parent วน/ลึกเกิน 422 · ปิด section แล้วหายจาก `/api/catalog/home` ลำดับตรง · แบนเนอร์ปิด/หมดเวลาไม่แสดง, อัปโหลดของคนอื่น 403 · ดีลราคาไม่ต่ำกว่า 422, ซ้อน 409, เริ่มแล้วราคาลดในตะกร้า, จบแล้วราคากลับ · ปิดคูปองแล้วตะกร้าใช้ไม่ได้ ร้านเปิดคืน 409 · เปลี่ยนค่าธรรมเนียมแล้วออเดอร์ใหม่ใช้อัตราใหม่ ของเก่าไม่เปลี่ยน · ค่าส่งกลางใหม่มีผลกับ quote, ปิดวิธีสุดท้าย 409 · CSV หัวคอลัมน์ + ยอดตรง DB + BOM · audit ครบ
- ✅ พบและแก้ bug ของ 7A: cursor ของ audit log พังเมื่อมีเกิน 50 แถว (timestamp จาก SQL ดิบเป็น string) เทสต์ใหม่ใส่ 60 แถวเวลาเดียวกันแล้วไล่หน้าได้ครบไม่ซ้ำ
- ✅ E2E `e2e/admin-settings.spec.ts` (เคสค่ากลาง desktop เท่านั้น): ปิด section + เพิ่มแบนเนอร์ (อัปโหลดรูป) → หน้าแรกเห็นภายใน 1 นาที · ตั้ง flash deal → ลูกค้าเห็นราคาดีลใน PDP → จบดีลราคาคืน · ปิดคูปองร้านพร้อมเหตุผล → ผู้ขายเห็นเหตุผลและไม่มีปุ่มเปิด · เปลี่ยนค่าธรรมเนียม + ดาวน์โหลด CSV ออเดอร์ · dev: 5 ผ่าน 3 ข้าม
- ✅ Docker (`docker compose --profile app up --build -d --wait`, `E2E_BASE_URL=http://localhost:3000 bun run e2e`) ผ่าน 75 ข้าม 5 ไม่มี fail สองรอบติด · ก่อนหน้านั้นมี fail ครั้งคราว "ปุ่ม checkout 2 ปุ่ม" ใน checkout/after-sales/seller-orders: ตรวจแล้วเกิดบน image ของ 7A (`4200f42`) ด้วย (ชุดเต็มไม่รวม spec ใหม่ 1 ใน 2 รอบ) เป็นสำเนาที่ซ่อนจาก Suspense streaming ตามกับดักเดิมใน techContext → ใช้ `.first()`
- ✅ SQL หลังรัน: flash deal ซ้อนช่วงใน variant เดียว 0 · คูปองที่ถูกปิดแต่ไม่มีเหตุผลหรือยังเปิด 0 · audit มี banner.create, flash_deal.create/end, coupon.disable, home.sections, settings.commission, report.export
- ✅ ตรวจด้วยตา 1280px และ 375px ทั้ง 9 หน้าใหม่: ไม่มีหน้าล้นแนวนอน
- ⚠️ ยังไม่ได้ตรวจ: เปิด CSV ใน Excel จริง (ตรวจ BOM/หัวคอลัมน์ด้วยเทสต์), dialog ด้วยคีย์บอร์ดล้วน

## 2026-12-11 · Phase 7A · Admin ดูแลธุรกรรม (dashboard, ตรวจสินค้า, ร้าน/ผู้ใช้, ออเดอร์/เงิน, payout, รีวิว, audit, คิวงาน) ✅
- ✅ `bun run db:generate` ได้ migration 0013 (ตรวจก่อน apply: ไม่มีร้าน suspended/สินค้า rejected/รีวิว hidden ที่จะชน check ใหม่) แล้ว `bun run db:migrate` บน dev DB
- ✅ `bun run typecheck` ผ่านทุก workspace · `bun run --filter web lint` ผ่าน · `bun run test` 116 pass (รวม state machine สินค้า)
- ✅ `bun run test:integration` 83 pass 0 fail (DB `_test` แยก) รวม `admin.integration.test.ts` 10 เคส: ทุก route ตอบ 401/403 กับคนที่ไม่ใช่ admin, ส่งตรวจ → อนุมัติ/ปฏิเสธ/ระงับ, ระงับร้านแล้วสินค้าหายแต่ออเดอร์ที่จ่ายแล้วยังส่งได้, payout เกินยอด 409 และ 2 ครั้งพร้อมกันผ่านครั้งเดียว, แบนแล้ว session หาย/ห้ามแบนตัวเอง/admin คนสุดท้าย, คำขอคืนที่ยังไม่ค้าง 409, ซ่อนรีวิวแล้ว rating ใหม่ถูก, audit cursor, คิวงาน
- ✅ `E2E_BASE_URL=http://localhost:3000 bun run e2e` กับ Docker (`docker compose --profile app up --build -d --wait`) ผ่าน 70 ข้าม 2 ไม่มี fail (1.9 นาที) รวม `e2e/admin.spec.ts` desktop + มือถือ: ลูกค้าเข้า /admin ไม่ได้ · ผู้ขายส่งตรวจ → admin อนุมัติจากคิว → ลูกค้าเห็น → ระงับร้าน PDP 404 → ปลดระงับกลับมา → audit มี · admin บันทึก payout ฿120 จาก ฿500 → ร้านเห็นพร้อมถอน ฿380 ใน /seller/finance
- ✅ `bun run e2e` บน dev servers: `admin.spec.ts` ผ่าน 6/6 · ทั้งชุดมี timeout ช่วง dev server compile ครั้งแรก (ผ่านเมื่อรันซ้ำ ยกเว้น 2 เคสของ account.spec บน desktop ที่ชนงบ 30 วิ เพราะหน้า dev โหลด ~5 วิ ต่อครั้ง และผ่านบน Docker)
- ✅ พบและแก้: PDP ใช้ `revalidate: 60` แต่ Next เก็บเฉพาะ response 200 สินค้าที่ถูกระงับจึงค้างบนหน้าไม่หาย → `getProduct` ไม่ cache แล้ว
- ✅ SQL หลังรัน: payout ทุกใบมี ledger 1 แถวยอดตรง · ไม่มีร้านที่ available ติดลบ · rating ทุกสินค้าตรงกับรีวิว visible · audit มี product.approve, store.suspend/reinstate, payout.record, queue.retry
- ✅ worker: ใส่งาน `media` ที่ payload ผิดให้ล้มจริง (job 82) → หน้า /admin/queues แสดง → กด "ทำซ้ำ" → worker รันใหม่ (ลอง 2 ครั้ง) และ audit `queue.retry`
- ✅ ตรวจด้วยตาใน browser 1280px และ 375px: dashboard (KPI, กราฟ, งานรอทำ), คิวตรวจสินค้า, ร้านค้า (ตารางเลื่อนแนวนอนในกรอบ หน้าไม่ล้น), คิวงาน
- ⚠️ ยังไม่ได้ตรวจด้วยตา: dialog payout ด้วยคีย์บอร์ด, หน้า audit/inventory ที่มีข้อมูลเยอะ (ครอบคลุมด้วย E2E/integration บางส่วน)

## 2026-12-11 · Phase 6 · หลังการขาย + Ledger (ยกเลิก, คืนสินค้า/คืนเงิน, รีวิว, ยอดเงินผู้ขาย) ✅
- ✅ `bun run typecheck` ผ่านทั้ง 10 workspace, `bun run --filter web lint` ผ่าน, คีย์ข้อความ th/en ตรงกันครบ, `bun run test` ผ่าน 115 unit (เพิ่ม `pricing/after-sale.test.ts`: ค่าธรรมเนียม half-up, คืนทีละชิ้นจนครบ = ยอดที่จ่ายจริง, ค่าธรรมเนียมคืนสะสมไม่เกินของเดิม, คูปองลดยอดคืน · `orders/state.test.ts`: transition ใหม่ของ fulfillment/order/payment/return)
- ✅ `bun run test:integration` ผ่าน 74/74 (ไฟล์ใหม่ `returns/after-sales.integration.test.ts` 6 เคส): จ่ายแล้วได้ `sale` + `commission` ใน pending ตรงสูตร · ลูกค้ายกเลิกก่อนแพ็ก → คืนเต็มยอดร้าน, สต็อก/`sold_count` คืน, ledger สุทธิ 0, payment `refunded`, ออเดอร์ `cancelled`, แจ้งเตือนร้าน + อีเมล · กดซ้ำ 409, ไม่มีเหตุผล 422, คนอื่น 404 · หลังแพ็กลูกค้า 409 ผู้ขายยกเลิกได้, หลังส่งผู้ขาย 409 · คืนสินค้าครบวงจร 1 ชิ้นแล้วอีก 2 ชิ้น → ยอดคืนรวม = ยอดสินค้าของร้าน, ค่าธรรมเนียมคืนครบ, payment `partially_refunded`, สต็อก +1 เมื่อเลือกคืนสต็อก · ยังไม่ส่งถึง/เกินจำนวน/รายการแปลก/คำขอซ้อน/เลยช่วง 7 วัน → 409/422 · ปฏิเสธแล้วขอใหม่ได้ · release ผ่าน internal endpoint (signature ผิด 401) ปล่อยเฉพาะที่ไม่มีคำขอค้าง เรียกซ้ำไม่เขียนซ้ำ ยอด summary ย้ายถังตรง · รีวิว: ยังไม่ได้รับ 409, คนอื่น 404, ซ้ำ 409, `rating_avg/count` = ค่าจาก `reviews` หลังเขียนและแก้, ผู้ขายตอบได้ครั้งเดียว ร้านอื่น 404 · ทุกเคสเช็ค ledger ต่อ seller order = ยอดร้าน − ค่าธรรมเนียม − คืนเงิน + ค่าธรรมเนียมคืน และ refunds ≤ payment
- ✅ E2E `e2e/after-sales.spec.ts` (desktop + Pixel 7) ผ่านทั้ง dev และ Docker: ลูกค้ายกเลิกออเดอร์ก่อนแพ็ก เห็นเหตุผล + ยอดคืน → ผู้ขายเห็นในแท็บ "ยกเลิก" + แจ้งเตือน · ออเดอร์ที่ 2 แพ็ก/ส่ง/รับ → รีวิว 4 ดาว เห็นบน PDP (4.0, badge ผู้ซื้อจริง) → ขอคืน 1 ชิ้น → ผู้ขายอนุมัติ → ลูกค้าใส่เลขพัสดุ → ผู้ขายรับของ → ลูกค้าเห็น "คืนเงินแล้ว ฿900" + "คืนเงินบางส่วน" · ผู้ขายตอบรีวิว · `/seller/finance` เห็นยอดรอดำเนินการ, รายการ ledger และดาวน์โหลด CSV ได้
- ✅ ชุด E2E เต็ม: dev 60 ผ่าน + 4 timeout ตอน dev compile ครั้งแรก (rerun spec นั้น 16/16 ผ่าน) · Docker (`docker compose --profile app up --build -d --wait`, `E2E_BASE_URL=http://localhost:3000 bun run e2e`) ผ่าน 64/64 สองรอบ อีกสองรอบมี flake ของ spec เดิม (sign-in/ตะกร้าแขกตอนโหลดหนัก) ซึ่ง rerun เดี่ยวผ่าน 22/22
- ✅ SQL บน dev หลัง E2E: ledger ไม่ตรงสูตร 0, refunds เกิน payment 0, release ไม่เป็นคู่ 0, `rating_avg/count` ไม่ตรงกับ reviews 0, movements ≠ inventory 0
- ✅ Mailpit (ผ่าน Docker worker): "คืนเงินคำสั่งซื้อ MH-…", "คำสั่งซื้อ MH-…: ยกเลิกสินค้าจากร้าน …", "อนุมัติคำขอคืนสินค้า …" ภาษาไทยครบ มีหมายเหตุระบบชำระเงินทดสอบ · Redis มี `bull:maintenance:repeat:ledger.release` · `POST /api/internal/jobs/ledger-release` ไม่เซ็น → 401
- ✅ ตรวจด้วยตา (screenshot จาก Playwright desktop 1280 และ Pixel 7): หน้าออเดอร์ลูกค้า (ยกเลิก/คืน/รีวิว), PDP รีวิว + histogram, `/seller/returns`, `/seller/finance` (ยอดขาย ฿1,500 − ค่าธรรมเนียม ฿75 − คืน ฿1,000 + คืนค่าธรรมเนียม ฿50 = ฿475 = ยอดรอดำเนินการ)
- ⚠️ ยังไม่ได้ทำ: บันทึก payout/โอนเงิน, ข้อพิพาทและซ่อนรีวิว (Phase 7 admin) · ledger ของออเดอร์ dev ที่จ่ายก่อน migration 0012 ไม่ได้ backfill

## 2026-12-11 · Phase 5B · Seller Center: ออเดอร์ของร้าน + tracking, แจ้งเตือน, คูปอง ✅
- ✅ `bun run typecheck` ผ่านทั้ง 10 workspace, `bun run --filter web lint` ผ่าน, `bun run test` ผ่าน 105 unit test (เพิ่ม `pricing/coupon.test.ts`: ขั้นต่ำที่ขอบ, % + เพดาน, ลดบาทเกินยอด, หลุดส่งฟรีเพราะคูปอง, ผลรวมเกลี่ยตรงทุกสตางค์, VAT)
- ✅ `bun run test:integration` ผ่าน 68/68 ใน 7 ไฟล์ · coupons (5): ตะกร้า → checkout → จ่าย → `redeemed` และยอด order/seller order/items ตรงกัน · ยกเลิกทั้ง 3 ทาง → `released` + `used_count` กลับ · `usage_limit=1` สั่งพร้อมกัน → สำเร็จ 1 อีกใบ 409 ไม่มีสต็อกค้าง · สิทธิ์ต่อคน · หมดอายุ/ยอดไม่ถึง → blocker · โค้ดร้าน A ใช้กับร้าน B ไม่ได้ · แก้มูลค่าคูปองที่ใช้แล้ว 409 · seller-orders (4): เห็นเฉพาะร้านตัวเองและเฉพาะที่จ่ายแล้ว (ร้านอื่น 404) · pack → ship → ลูกค้ารับ → `completed`, ข้ามขั้น/กดซ้ำ 409 · auto-deliver ผ่าน internal endpoint (signature ผิด 401) · อีเมลส่งของ + audit · แจ้งเตือน `order.new` + อีเมลถึงสมาชิกร้าน, `stock.low` ครั้งเดียวต่อคน, อ่านแล้ว count ลด, อ่านของคนอื่นไม่ได้
- ✅ `bun run e2e` บน dev servers ผ่าน 62 (2 skip เดิม) และ `E2E_BASE_URL=http://localhost:3000 bun run e2e` กับ Docker (`docker compose --profile app build` + `up -d --wait`) ผ่าน 62 · `e2e/seller-orders.spec.ts` (desktop + Pixel 7): ผู้ขายสร้างคูปอง ฿100 ขั้นต่ำ ฿500 → ลูกค้าใส่โค้ดผิดเห็น "ไม่พบโค้ดนี้ในร้านนี้" แล้วใส่โค้ดถูก (ตัวเล็ก) ได้ลด ฿100 ในตะกร้าและ checkout → จ่าย mock → ผู้ขายเห็นกระดิ่ง + การ์ด "รอแพ็ก" + แจ้งเตือน → อ่านทั้งหมด → แพ็ก → ส่ง Kerry + เลขพัสดุ → ลูกค้าเห็นเลขพัสดุและกดรับ → `completed` · `used_count` = 1
- ✅ Mailpit: "คำสั่งซื้อใหม่ MH-…" ถึงผู้ขาย และ "คำสั่งซื้อ MH-… จัดส่งแล้ว" ถึงลูกค้า มีเลขพัสดุ + ลิงก์ Kerry
- ✅ worker: Redis มี scheduler `bull:maintenance:repeat:shipments.auto_deliver` · เรียก `autoDeliverShipments()` ตรงกับ API จริงได้ `0` (ไม่มีที่ครบ 7 วัน; เคสที่ครบอยู่ใน integration test)
- ✅ SQL หลัง E2E ทั้ง dev และ Docker: `orders.discount_amount` = ผลรวม seller orders, `seller_orders.coupon_amount` = ผลรวม items, `used_count` = redemption ที่ `reserved`+`redeemed`, `reserved` = 0, ผลรวม movements = inventory · `curl` `/seller/orders|coupons|notifications` ได้ `private, no-store`
- ✅ ตรวจด้วยตา (ภาพจาก Playwright ที่ 1280px และ Pixel 7): ตะกร้า + กล่องคูปอง, checkout, คูปองของร้าน, แจ้งเตือน, รายละเอียดออเดอร์ผู้ขาย + dialog ส่งของ, หน้าออเดอร์ลูกค้า (ไทม์ไลน์ + ปุ่มรับสินค้า) ไม่มี overflow แนวนอน
- 🔧 แก้ระหว่างตรวจ: `lowStockCheck` กันซ้ำต่อร้านทำให้สมาชิกบางคนไม่ได้แจ้งเตือน → กันซ้ำต่อคน · ข้อความใต้ยอดรวมในตะกร้ายังบอกว่า "ส่วนลดคูปองคำนวณตอนชำระเงิน" → แก้ · เมนูการแจ้งเตือนบนมือถืออยู่ท้ายแถบที่เลื่อน (มองไม่เห็นกระดิ่ง) → ย้ายเป็นอันดับ 2
- ⚠️ ยังไม่ได้ทำ/ตรวจ: พิมพ์ใบแพ็กจริง (ดูแค่ว่า header/nav มี `print:hidden`), URL ติดตามของแต่ละขนส่งกับเว็บจริง, คีย์บอร์ดใน dialog ส่งของ/คูปอง, หน้าแก้ `shipping_methods` ของร้าน (ไม่อยู่ในแผน 5B)

## 2026-12-11 · Phase 5A · Seller Center: สมัครร้าน, สินค้า, รูป, สต็อก, CSV ✅
- ✅ `bun run typecheck` ผ่านทุก workspace, `bun run --filter web lint` ผ่าน, `bun run test` ผ่าน 98 unit test (เพิ่ม: CSV parser/writer + `bahtToSatang` 17 เคส, `planImport` 5 เคส)
- ✅ `bun run test:integration` ผ่าน 59/59 ใน 5 ไฟล์ · seller (8): สมัคร → อนุมัติ (role, ร้าน, member, audit, อีเมลใน outbox), slug/คำขอซ้ำ 409, customer เรียก admin/seller 403, ปฏิเสธแล้วยื่นใหม่ได้ · เผยแพร่ไม่ได้ถ้าขาด variant/รูป (422) แล้วเผยแพร่ → PDP + ค้นหาเจอ · ตัวเลือกซ้ำ/SKU ซ้ำ 409 · ปิด variant สุดท้ายของสินค้าที่ขาย 409 · ราคาเปลี่ยนเขียน audit · ปรับสต็อก set/add, ติดลบ/ต่ำกว่า reserved 409, ledger ตรง · ร้านอื่นได้ 404, ร้าน suspended 403 · รูปจริงผ่าน RustFS + `processMedia` ได้ thumb WebP, ไฟล์เสีย → `failed`, key ของร้านอื่น 403 · CSV แถวดี/เสียปนกัน, signature ผิด 401, รันซ้ำอัปเดต, ไฟล์ขาดคอลัมน์ `failed`
- ✅ `bun run e2e` บน dev servers ผ่าน 60 (2 skip เดิม) และ `E2E_BASE_URL=http://localhost:3000 bun run e2e` กับ Docker (`docker compose --profile app up --build`) ผ่าน 60 · `e2e/seller.spec.ts` (desktop + Pixel 7): สมัครที่ `/sell` → admin อนุมัติ → สร้างสินค้า + อัปโหลดรูป (รอ thumb จาก worker) + 2 variant + ปรับสต็อก → เผยแพร่ → ลูกค้าเปิด PDP และใส่ตะกร้าได้ · CSV 1 แถวเสียเห็นรายงาน + `errors.csv` · customer เปิด `/seller`, `/admin/...` เห็น "ไม่มีสิทธิ์"
- ✅ Docker: `sharp 0.35.6` โหลดได้ใน worker image, worker log มีคิว `media` และ `imports` · `curl` `/sell`, `/seller`, `/seller/products`, `/admin/seller-applications`, `/en/seller` ได้ `cache-control: private, no-store`
- ✅ SQL หลัง E2E: ผลรวม movements = inventory ทุก variant, `reserved` = 0, ไม่เหลือร้าน `e2e-%` · audit มี `seller_application.approve`, `product.publish`, `stock.adjust`, `catalog.import`, `variant.create`
- ✅ ตรวจด้วยตาใน browser 1280px และ 375px: Seller Center ทุกหน้า, หน้าแก้สินค้า (ตาราง variant เลื่อนแนวนอนในกล่อง), `/sell` ตอนยังไม่ login, admin · ไม่มี overflow แนวนอน · dialog เพิ่มตัวเลือกเปิดด้วย Enter, focus อยู่ที่ช่อง SKU, Esc ปิด
- 🔧 แก้ระหว่างตรวจ: รูปที่ผู้ขายอัปโหลดทำให้ PDP พัง (`next/image` ไม่รู้จัก host ของ storage) → `ProductImage` ใช้ `unoptimized` (ADR-033) · autocomplete เสมอกันทุกค่าแล้วเรียงด้วย uuid สุ่ม ทำให้ `catalog.spec` พังหลัง re-seed → tie-break เป็น `p.slug`
- ⚠️ ยังไม่ได้ทำ/ตรวจ: อีเมลแจ้งผลอนุมัติดูใน Mailpit ด้วยตา, หน้าร้านสาธารณะ, รูปย่อสำหรับ PDP (ยังแสดงต้นฉบับ), ลบไฟล์ใน bucket ของร้าน e2e

## 2026-12-10 · Phase 4 · Checkout + Inventory + Mock Payment + Order (MVP, ข้อ 2.4) ✅
- ✅ `bun run typecheck` ผ่านทุก workspace, `bun run --filter web lint` ผ่าน และ `bun run test` ผ่าน 76 unit test (เพิ่ม: state machine ทุก transition, `vatIncluded`, `allocate`, `shippingFee` ที่ขอบ ฿500, `quoteOrder`, signature ถูก/ผิด/หมดเวลา)
- ✅ `bun run test:integration` ผ่าน 51/51 ใน 4 ไฟล์ (account, cart, catalog, orders) · orders:
  - flow เต็ม: quote → สั่งซื้อ → webhook สำเร็จ → `paid`, on_hand ลด, reserved คืน, ตะกร้าเหลือเฉพาะที่ไม่ได้ซื้อ, outbox อีเมล · webhook ซ้ำไม่ตัดซ้ำ · signature ผิด 401 · จ่ายไม่สำเร็จ → ปลดจอง + `cancelled`
  - 20 คำขอพร้อมกันกับของ 5 ชิ้น → order 5 ใบพอดี ที่เหลือ 409 · ดับเบิลคลิก/key ซ้ำได้ order เดียว · body ต่าง 422 · ไม่มี key 400
  - blockers (ราคาเปลี่ยน/ของหมด) 409 · ที่อยู่/order/หน้าจ่ายของคนอื่น 404 · ปลดจองเฉพาะที่หมดเวลา · จ่ายช้าแต่ยังมีของ → `paid` · ของหมดแล้ว → refund อัตโนมัติ + audit log · เลย 1 ชม. → `payment_timeout`
  - ทุกเทสเช็คผลรวม `inventory_movements` = `inventory`
- ✅ `E2E_BASE_URL=http://localhost:3000 bun run e2e` กับ `docker compose --profile app up --build` ผ่าน 54 (2 skip เดิม) สองรอบ · flow ใหม่ `e2e/checkout.spec.ts` (desktop + Pixel 7): ค้นหา → PDP → เพิ่มลงตะกร้า → checkout (เลือกที่อยู่ที่ 2 + ส่งด่วน) → สั่งซื้อ → mock "จ่ายสำเร็จ" → หน้าขอบคุณ `paid` → `/account/orders` → สต็อกลด 2 · Buy Now ไม่แตะตะกร้า + จ่ายไม่สำเร็จ → `cancelled` สต็อกเท่าเดิม · ดับเบิลคลิกได้ order เดียว · guest ถูกพาไป sign-in · `/checkout`, `/pay` no-store
- ✅ dev servers: `bun run e2e` ผ่าน 52/54 ก่อนเพิ่ม `test.slow()` ให้เทส guest (2 ตัวที่เหลือเกิน 30 วิ ตอน compile) แล้วรันเทสนั้นซ้ำผ่าน 2/2 · ไม่ได้รันชุดเต็มบน dev ซ้ำหลังแก้ variant ต่อ project (รันบน Docker แทน)
- ✅ SQL หลัง E2E: ผลรวม movements ตรงกับ inventory ทั้ง 244 variant และ `reserved` = 0 (ซ่อม 6 ชิ้นที่ค้างจาก order ทดสอบที่ teardown เก่าลบทิ้ง ด้วย movement `adjust`)
- ✅ worker log: `[payments] webhook succeeded … → paid`, `webhook failed … → failed` และ `[email] sent` · job scheduler `reservations.release` (* * * * *) และ `orders.expire` (*/15) ลงทะเบียนตอน start
- ✅ `curl` production: `/checkout/<id>` และ `/pay/mock/<ref>` → `cache-control: private, no-store`
- ✅ ตรวจด้วยตาใน browser: Buy Now → checkout (฿199 + ส่ง ฿40 = ฿239, VAT ฿15.64; ส่งด่วน ฿279) → หน้าจ่ายจำลอง → หน้าขอบคุณ และที่ 375px checkout/รายการ/รายละเอียด order ไม่มี scroll แนวนอน
- ⚠️ ยังไม่ได้ตรวจ: การใช้คีย์บอร์ดครบทุกขั้นของ checkout (radio ใช้ `<input>` จริงจึงควรใช้ได้) · email template แบบ refund ดูแค่ใน test ไม่ได้เปิดใน Mailpit

## 2026-12-10 · Phase 3 · ตะกร้า + Wishlist ✅
- ✅ `bun run typecheck` ผ่านทุก workspace, `bun run --filter web lint` ผ่าน และ `bun run test` ผ่าน 60 unit test (pricing: `lineState`, `cappedQuantity`, `cartSummary`, `effectivePrice` และค่าเพดาน 10 ตรงกันระหว่าง contracts กับ db)
- ✅ `bun run test:integration` ผ่าน 41/41 (เพิ่ม 13 ของตะกร้า/wishlist):
  - guest ได้ cookie httpOnly/SameSite=Lax · เพิ่มซ้ำบวกจำนวน · ส่ง 12 ครั้งพร้อมกันได้แถวเดียวที่ 10 · cookie ปลอมเห็นตะกร้าว่าง · แก้/ลบได้แค่รายการในตะกร้าตัวเอง
  - ของหมด/ปิดขาย 409 และแสดงสถานะ · สต็อกเหลือน้อยกว่าที่ใส่ → `insufficient` และยอดนับแค่ที่เหลือ · ราคาเปลี่ยน → แจ้งจนกว่ารับทราบ · ยอดรวมเมื่อมี flash deal ตรงทุกสตางค์
  - merge ตอน sign-in: สินค้าเดียวกันรวมจำนวน (2+9 → 10), ไม่มีแถวซ้ำ, ตะกร้า guest และ cookie ถูกลบ · merge ผ่านลิงก์ยืนยันอีเมลก็ได้
  - wishlist: ไม่ login 401, เพิ่มซ้ำไม่ซ้ำ, ย้ายลงตะกร้า, ของหมดย้ายไม่ได้และยังอยู่ใน wishlist
- ✅ `bun run e2e` ผ่าน 46 (2 skip เดิม) กับ dev servers และ `E2E_BASE_URL=http://localhost:3000 bun run e2e` ผ่าน 46 กับ `docker compose --profile app up --build`
  - flow ใหม่ (`e2e/cart.spec.ts`, desktop + Pixel 7): guest เพิ่มจาก PDP → badge เปลี่ยนทันที → toast "ดูตะกร้า" → ตะกร้าจัดกลุ่มตามร้าน → เพิ่มจำนวน (ยอดเปลี่ยน) → ลบ → empty state · member มีของ 1 ชิ้น + guest ใส่ 2+1 → login → badge 4, ขาว S = 3, ไม่ซ้ำ, reload ยังอยู่ · หัวใจตอนไม่ login → sign-in → กลับหน้าเดิม → บันทึก → `/account/wishlist` → ย้ายลงตะกร้า · variant ที่หมดกดไม่ได้ · Cache-Control ของ `/cart`
- ✅ `curl -I` production build: `/cart` → 200 + `cache-control: private, no-store`
- ✅ worker: job scheduler `carts.cleanup 0 3 * * *` ลงทะเบียนแล้ว และสั่งรันทันทีได้ `{"removed":1}` (ลบตะกร้า guest ที่หมดอายุ เก็บตัวที่ยังไม่หมด)
- ✅ ตรวจด้วยตาใน browser: PDP (จำนวน, ปุ่มเพิ่มลงตะกร้า, หัวใจ, toast), หน้าตะกร้าที่ ~800px และ 375px (ไม่มี scroll แนวนอน)
- ⚠️ ยังไม่ได้ทำ: Buy Now, checkout, การจองสต็อก (Phase 4) · ช่องคูปอง (Phase 5) · หัวใจบนการ์ดสินค้า (ตัดสินใจไม่ทำ)

## 2026-12-10 · Phase 2 · Auth + บัญชีผู้ใช้ ✅
- ✅ `bun run typecheck` ผ่านทุก workspace, `bun run --filter web lint` ผ่าน และ `bun run test` ผ่าน 53 unit test (integration 28 ข้ามไว้)
- ✅ `bun run test:integration` ผ่าน 28/28 (DB `_test` ที่ migrate + seed + นำเข้าเขตปกครองใหม่): สมัครแล้วมีอีเมลใน outbox และ login ไม่ได้ก่อนยืนยัน (403 `EMAIL_NOT_VERIFIED`), ลิงก์ยืนยันแล้ว login อัตโนมัติ, reset password แล้ว session เก่าใช้ไม่ได้ และรหัสเก่าได้ 401, rate limit ได้ `[401,401,401,429]` (IP อื่นยังได้ 401), user ที่ถูก ban ได้ `BANNED_USER`, macro permission ได้ 401/403/200, `TimeZone` = UTC, geo ค้นด้วยชื่อ/รหัสไปรษณีย์ และที่อยู่ (default มีตัวเดียว, ลบ default แล้วย้าย, ส่ง 12 คำขอพร้อมกันได้ 10 ที่พอดี, ไปรษณีย์ไม่ตรง 422, ที่อยู่คนอื่น 404, ไม่ login 401)
- ✅ `bun run e2e` ผ่าน 36 (2 skip เดิม) กับ dev servers และ `E2E_BASE_URL=http://localhost:3000 bun run e2e` ผ่าน 36 กับ `docker compose --profile app up --build` (production build)
  - flow ใหม่ (`e2e/account.spec.ts`, desktop + Pixel 7): สมัครผ่านฟอร์ม → หน้าเช็คอีเมล → ลิงก์จาก Mailpit → `/verify-email/done` + ชื่อใน header · `/account/addresses` ไม่ login → sign-in (รหัสผิดเห็น error ไทย) → กลับหน้าเดิม · สมุดที่อยู่ เพิ่ม/ตั้ง default/ลบ ผ่าน area picker · ลืมรหัส → Mailpit → ตั้งใหม่ (รหัสเก่า 401) · ออกจากระบบ · footer → หน้าช่วยเหลือ และ `/help/nope` 404 · Cache-Control ของ `/account`
  - teardown ลบ user `e2e-*@example.test` (รอบ dev 82, รอบ Docker 18)
- ✅ `curl -I` production build: `/account` → 307 + `cache-control: private, no-store`, `/en/sign-in` → 200 + `private, no-store`
- ✅ ตรวจด้วยตาใน browser กว้าง ~495px: สมัคร → อีเมลไทยใน Mailpit → ยืนยัน → header "สวัสดี, ชื่อ" → เพิ่มที่อยู่ด้วยคีย์บอร์ด (พิมพ์ "สีลม" → ↓ → Enter) → toast + การ์ด "ที่อยู่หลัก" และ "1 จาก 10 ที่"
- ✅ curl ตรวจมือ: อีเมลยืนยันอังกฤษเมื่อ `locale=en`, `rate_limit` key เป็น `ip|path`, นำเข้าเขตปกครองซ้ำได้ผลเท่าเดิม (77/930/7,436)
- ⚠️ ยังไม่ได้ทำ: ตรวจด้วยตาที่ 1280px ในรอบนี้ (E2E desktop ผ่าน), 2FA/social login (ไม่อยู่ในขอบเขต), หน้าจัดการ user ของ Admin (Phase 7)

## 2026-12-10 · Phase 1 · Catalog + หน้าร้าน ✅
- ✅ Spike ค้นหาไทย: `ILIKE %เสื้อ%` บน GIN trigram ใช้ index ได้ (5,000 แถว 1.7 ms) และกับตาราง products จริง `EXPLAIN` (ปิด seqscan) เป็น Bitmap Index Scan บน `products_search_trgm_idx` (ADR-012)
- ✅ migration 0002–0004 (pg_trgm, ลบตาราง scaffold, catalog 12 ตาราง) apply ได้ และ `bun run db:seed` ได้ 3 ร้าน, 25 หมวด, 14 แบรนด์, 63 สินค้า, 244 variant, 148 รูป รันซ้ำแล้วได้ผลเท่าเดิม
- ✅ รูปใต้ `public/` เปิดตรงได้ 200 `image/svg+xml` ส่วน key อื่นได้ 403 (bucket policy จาก `storage:init`)
- ✅ `bun run typecheck` และ `bun run --filter web lint` ผ่าน, `bun run test` ผ่าน 38 unit (integration 14 ข้ามเพราะไม่ได้ตั้ง DB) และ `bun run build` ผ่าน (ทุกหน้าเป็น dynamic ไม่ต้องมี API ตอน build)
- ✅ `bun run test:integration` ผ่าน 14/14 บนฐาน `web_clone_amazon_test` ที่สร้างใหม่: ค้นไทยแบบ substring, AND หลายคำ, `%` เป็นตัวอักษรธรรมดา, กรอง/เรียงตามราคา deal, หมวดรวมหมวดย่อย, facets, หน้าเกินท้าย, 422, PDP, 404 ของสินค้าที่ archived
- ✅ `bun run e2e` ผ่าน 22 (+2 skip ตามขนาดจอ) กับ dev servers (workers 2) และ `E2E_BASE_URL=http://localhost:3000` ผ่าน 22 กับ `docker compose --profile app up --build` (parallel)
  - flow: ค้น "เสื้อ" → autocomplete → กรองราคา ≤ 500 → เรียงราคาต่ำ→สูง (ตรวจลำดับจริง) → ย้อนกลับแล้ว filter ยังอยู่ · PDP เลือก 256GB ราคาเปลี่ยน, ฟ้า/128GB "เหลือ 4 ชิ้น", reload แล้ว variant คงอยู่ · recently viewed บนหน้าแรก · mega menu ด้วยคีย์บอร์ด · drawer มือถือ · 404 จริงของสินค้า/หมวดที่ไม่มี
- ✅ ตรวจด้วยตาใน browser 1280px และ 375px: หน้าแรก (hero, หมวด, flash deal นับถอยหลัง, rails), ผลค้นหา + filter, drawer มือถือ, PDP เปลี่ยนรูปตามสี
- ✅ API รับ 40 request พร้อมกันได้ใน 185 ms (p50 139 ms)
- ⚠️ ยังไม่ได้ทำ: รีวิวจริง (Phase 6), ยอดขายจริง (Phase 4) ตอนนี้จึงเป็น 0 ทั้งหมดและแสดง "ยังไม่มีรีวิว", Admin จัดการ banner (Phase 7)

## 2026-12-10 · Phase 0 · โครงสร้าง + infra (ข้อ 2.3) ✅
- ✅ `bun run typecheck` ผ่าน 10 workspace, `bun run --filter web lint` ผ่าน, `bun run test` ผ่าน 16 unit test และ `bun run build` ผ่านทั้ง web/api/worker
- ✅ `bun run infra:up` ขึ้นครบ Postgres 18, Redis 8, RustFS และ Mailpit (healthy) และ `storage:init` สร้าง bucket + CORS ได้
- ✅ `GET /api/health` เช็คได้ครบ database, redis, storage (เขียน/ลบไฟล์จริง) และ worker (นับ worker ผ่าน Redis) ส่วน `GET :4001/health` ของ worker ก็ ok
- ✅ `POST /api/dev/test-email` → outbox → BullMQ → worker → Mailpit ได้รับอีเมล 1 ฉบับ ภาษาไทยไม่เพี้ยน และ outbox row เป็น `dispatched`
- ✅ สมัครผ่าน `:3000/api/auth/*` (rewrite) แล้วได้ cookie `better-auth.session_token`, `get-session` คืน user และ presign → PUT จาก browser เข้า RustFS ได้ 200 (อ่านไฟล์กลับและ presigned GET ได้)
- ✅ `bun run e2e` ผ่าน 12/12 (6 เคส × desktop + Pixel 7) ทั้งกับ dev servers และ Docker containers
- ✅ `docker compose --profile app up` (api/worker/web) แล้ว health ok ทั้ง 4 จุด, หน้าเว็บแสดง 4 สถานะ ok และอีเมลผ่าน container ไปถึง Mailpit
- ✅ ตรวจด้วยตาใน browser: `/` เป็นไทย ฟอนต์ Noto Sans Thai, header สีเข้ม พื้นเทา การ์ดขาว และ `/en` เป็นอังกฤษ
- ⚠️ ยังไม่ได้ทดสอบ: R2 จริง (ไม่มี key) และ CI บน GitHub (ยังไม่มี remote)
- ลบ user ทดสอบ (`*@example.test`) ออกจาก DB แล้ว

## 2026-12-10 · Pre-Phase · Scaffold
- ✅ `bun run typecheck` ผ่านทั้ง 3 workspace และ `bun run --filter web lint` ผ่าน
- ✅ `bun run build` ได้ Next standalone และ api bundle
- ✅ `bun run db:generate` + `db:migrate` บน Postgres 18 ได้ตารางของ Better Auth + `products`
- ✅ `curl /health` ตอบ `{"status":"ok"}` และ `POST /api/auth/sign-up/email` สร้าง user ลง DB จริง (ลบ user ทดสอบแล้ว)
- ✅ ส่ง BullMQ job ไปแล้วมี worker รับครบรอบ (หลังเพิ่ม `ioredis`)
- ✅ `docker compose --profile app build` และ `up` แล้ว api `/health` ตอบ 200, web ตอบ 200 และ worker ฟัง queue `email`
- ⚠️ ยังไม่ได้ทดสอบ: R2 จริง (ไม่มี key), deploy ไป Coolify และ CI บน GitHub (ยังไม่มี remote)

# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-11**

## ตอนนี้อยู่ตรงไหน
- **Phase 0–4 commit แล้ว** (`4d21254`) · **Phase 5A เสร็จและตรวจแล้ว** (หลักฐานใน `progress.md`, แผน `../phases/phase-5a.md`, ADR-031–035) · รอผู้ใช้สั่ง commit
- สมัครร้านที่ `/sell` → admin อนุมัติที่ `/admin/seller-applications` (ADR-031) → ผู้ขายใช้ `/seller`: สินค้า (draft → เผยแพร่, ADR-032), variant/ราคา/สต็อก (`stock.adjust`, ADR-035), รูป (presign + worker คิว `media` ทำ thumb, ADR-033), นำเข้า CSV (worker คิว `imports` → internal endpoint ที่เซ็น HMAC, ADR-034), ข้อมูลร้าน + โลโก้
- API: `apps/api/src/modules/{sellers,seller,internal}` · `lib/{errors,email-layout}.ts` · admin คนแรก: `bun run user:role <email> admin`
- Docker app containers (api/worker/web) **ยังรันอยู่** ที่ 3000/4000/4001 ถ้าจะใช้ dev servers ให้ `docker compose --profile app stop api worker web` ก่อน

## ขั้นถัดไป
1. ถ้ายังไม่ได้ commit 5A: ถามผู้ใช้ก่อน (ภาษาไทย)
2. วางแผน **Phase 5B** ให้ผู้ใช้อนุมัติ: ออเดอร์ของร้าน (`seller_orders` ของร้านตัวเอง, `fulfillment_status` ผ่าน `assertTransition()`, tracking), แจ้งเตือน, คูปอง 1 โค้ดต่อร้านต่อออเดอร์ (แทรกใน `quoteOrder()` หลังส่วนลดสินค้าก่อนค่าส่ง), หน้าแก้ `shipping_methods` ของร้าน
3. ใช้รูปแบบเดิมของ 5A: `sellerContext()` + `guarded()` + `DomainError`, หน้าเว็บ `requireMe()` + `sellerGet()` (systemPatterns §ผู้ขาย)

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- production ต้องตั้ง `AUTH_TRUSTED_PROXIES` (ADR-021) และ `MOCK_PAYMENT_SECRET` ที่สุ่มใหม่ (≥32 ตัว)
- provider จริงต้องย้ายการเรียก `createPayment` ออกนอก transaction (ADR-027)
- ยังไม่มีการยกเลิก order โดยลูกค้า (Phase 6) order ที่ยังไม่จ่ายจะถูกยกเลิกเองหลังหมดเวลา 1 ชม.
- ค้นหาไทยยังไม่มีคำพ้อง/ตัดคำ (ADR-012)
- ยังไม่ได้ตรวจ: ลิงก์ "เข้าสู่ระบบ" ใน header หน้า `/en/...` อาจกลับมาเป็นภาษาไทยหลัง login · คีย์บอร์ดครบทุกขั้นของ checkout · อีเมล refund ใน Mailpit
- `.env` ในเครื่องมี secret อยู่แล้ว (รวม `MOCK_PAYMENT_SECRET`, `INTERNAL_JOB_SECRET` ที่เพิ่ม 2026-12-10) ห้าม commit
- ไฟล์ที่ลบผ่าน teardown E2E (รูป/CSV ของร้าน e2e) ยังค้างใน dev bucket · หน้า PDP แสดงรูปต้นฉบับ (≤5 MB) ไม่ใช่ขนาดย่อ

# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-11**

## ตอนนี้อยู่ตรงไหน
- **Phase 0–5A commit แล้ว** (`c1d7922`) · **Phase 5B เสร็จและตรวจแล้ว** (หลักฐานใน `progress.md`, แผน `../phases/phase-5b.md`, ADR-036–039) · **ยังไม่ได้ commit** รอผู้ใช้สั่ง
- คูปองร้าน: ผู้ขายจัดการที่ `/seller/coupons` · ลูกค้าใส่ในตะกร้าหรือ checkout (`<CouponBox>`) · เงินผ่าน `couponDiscount()` ใน `quoteOrder()` (ADR-036) · สิทธิ์ผ่าน `couponUses.hold/redeem/release` (ADR-037) · seed มี `SIAM10`, `GADGET100`, `BAANSUK50`
- จัดส่ง: `/seller/orders` (แท็บ ต้องแพ็ก/รอส่ง/ส่งแล้ว/สำเร็จ/ทั้งหมด) → แพ็ก → ส่ง + เลขพัสดุ (อีเมลลูกค้า) → ลูกค้ากด "ได้รับสินค้าแล้ว" หรือ worker `shipments.auto_deliver` ปิดเองหลัง 7 วัน (ADR-038) · ใบแพ็กพิมพ์จากหน้ารายละเอียด
- แจ้งเตือน: กระดิ่งใน nav ของ Seller Center + `/seller/notifications` · `order.new` (+ อีเมล) และ `stock.low` (ADR-039)
- Docker app containers (api/worker/web) build ใหม่แล้ว **รันอยู่** ที่ 3000/4000/4001 ถ้าจะใช้ dev servers ให้ `docker compose --profile app stop api worker web` ก่อน

## ขั้นถัดไป
1. ถ้ายังไม่ได้ commit 5B: ถามผู้ใช้ก่อน (ภาษาไทย)
2. วางแผน **Phase 6 หลังการขาย + Ledger** ให้ผู้ใช้อนุมัติ: ยกเลิก/คืนสินค้า/คืนเงิน (ต้อง `couponUses.release` + `stock` คืน), รีวิว, `seller_ledger_entries` + ค่าธรรมเนียม
3. ใช้รูปแบบเดิม: `sellerContext()` + `guarded()` + `DomainError`, fulfillment ผ่าน `modules/orders/fulfillment.ts`, งานตามเวลาผ่าน internal endpoint ที่เซ็น HMAC

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- production ต้องตั้ง `AUTH_TRUSTED_PROXIES` (ADR-021) และ `MOCK_PAYMENT_SECRET` ที่สุ่มใหม่ (≥32 ตัว)
- provider จริงต้องย้ายการเรียก `createPayment` ออกนอก transaction (ADR-027)
- URL ติดตามพัสดุของ ไปรษณีย์ไทย/Kerry/Flash/J&T ใน `trackingUrl()` ยังไม่ได้ยืนยันกับเว็บจริง
- ผู้ขายยังแก้ `shipping_methods` ของร้านเองไม่ได้ (ใช้ค่ากลาง) · แยกส่งหลายพัสดุต่อร้านยังไม่รองรับ
- ลูกค้ายังไม่มีกระดิ่งแจ้งเตือน (มีแต่อีเมล)
- ค้นหาไทยยังไม่มีคำพ้อง/ตัดคำ (ADR-012)
- ยังไม่ได้ตรวจ: คีย์บอร์ดครบทุกขั้นของ checkout และ dialog ส่งของ/คูปอง · ลิงก์ "เข้าสู่ระบบ" ใน header หน้า `/en/...`
- `.env` ในเครื่องมี secret อยู่แล้ว (รวม `MOCK_PAYMENT_SECRET`, `INTERNAL_JOB_SECRET`) ห้าม commit
- ไฟล์ที่ลบผ่าน teardown E2E (รูป/CSV ของร้าน e2e) ยังค้างใน dev bucket

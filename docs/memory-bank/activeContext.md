# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-10**

## ตอนนี้อยู่ตรงไหน
- **Phase 0–4 เสร็จและตรวจแล้ว (MVP ข้อ 2.4 ครบ)** หลักฐานอยู่ใน `progress.md` แผนที่อนุมัติอยู่ที่ `../phases/phase-{1,2,3,4}.md` · Phase 4 ยังไม่ commit (รอผู้ใช้สั่ง)
- Checkout (Phase 4): ตะกร้า/Buy Now → `checkout_sessions` (ADR-029) → หน้า `/checkout/[id]` quote จาก API → `POST /api/orders` (Idempotency-Key, ADR-028) จองสต็อก 15 นาที (ADR-025) → หน้าจ่ายจำลอง `/pay/mock/[ref]` → outbox → worker ยิง webhook ที่เซ็น HMAC (ADR-027) → `settle()` ตัดสต็อก/ปลดจอง/refund อัตโนมัติ
- ค่าส่งต่อร้าน (ธรรมดา ฿40 ฟรีเมื่อครบ ฿500, ด่วน ฿80) อยู่ใน `shipping_methods` · VAT 7% รวมในราคาคำนวณต่อร้าน (ADR-026, `quoteOrder()`)
- API: `apps/api/src/modules/{checkout,orders,payments}` · `lib/{idempotency,audit}.ts` · primitive สต็อกที่ `@repo/db` `stock` (ADR-030)
- Worker: คิว `payments` (ส่ง webhook) และ job `reservations.release` (ทุกนาที), `orders.expire` (ทุก 15 นาที), `carts.cleanup`
- Web: หน้า `/account/orders` และ `/account/orders/[id]` (refresh จนจ่ายเสร็จ), ลิงก์ "คำสั่งซื้อ" ใน header/เมนู/บัญชี · ปุ่มสำคัญรอ hydrate (`useHydrated`)

## ขั้นถัดไป: Phase 5 Seller Center (ดู `../roadmap.md`)
- ก่อนเริ่ม: ถามผู้ใช้เรื่อง commit Phase 4 ถ้ายังไม่ได้ commit · ตรวจ Master Prompt ส่วน Seller อีกครั้ง แล้ววางแผนให้ผู้ใช้อนุมัติ
- ต่อจาก Phase 4: seller เห็นเฉพาะ `seller_orders` ของร้านตัวเอง และเปลี่ยน `fulfillment_status` ผ่าน `assertTransition()` · ปรับสต็อกต้องใช้ primitive ใน `@repo/db` และเขียน movement `adjust` · คูปองแทรกใน `quoteOrder()` หลังส่วนลดสินค้าก่อนค่าส่ง · หน้าแก้ `shipping_methods` ของร้าน
- seller CRUD สินค้าต้องเรียก `buildSearchText` (ADR-012)

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- production ต้องตั้ง `AUTH_TRUSTED_PROXIES` (ADR-021) และ `MOCK_PAYMENT_SECRET` ที่สุ่มใหม่ (≥32 ตัว)
- provider จริงต้องย้ายการเรียก `createPayment` ออกนอก transaction (ADR-027)
- ยังไม่มีการยกเลิก order โดยลูกค้า (Phase 6) order ที่ยังไม่จ่ายจะถูกยกเลิกเองหลังหมดเวลา 1 ชม.
- ค้นหาไทยยังไม่มีคำพ้อง/ตัดคำ (ADR-012)
- ยังไม่ได้ตรวจ: ลิงก์ "เข้าสู่ระบบ" ใน header หน้า `/en/...` อาจกลับมาเป็นภาษาไทยหลัง login · คีย์บอร์ดครบทุกขั้นของ checkout · อีเมล refund ใน Mailpit
- `.env` ในเครื่องมี secret อยู่แล้ว (รวม `MOCK_PAYMENT_SECRET`) ห้าม commit

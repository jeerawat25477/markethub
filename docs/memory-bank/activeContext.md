# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-10**

## ตอนนี้อยู่ตรงไหน
- **Phase 0, 1 และ 2 เสร็จและตรวจแล้ว** หลักฐานอยู่ใน `progress.md` และแผนที่อนุมัติอยู่ที่ `../phases/phase-1.md`, `../phases/phase-2.md`
- Auth (Phase 2): สมัคร → ยืนยันอีเมล (outbox → worker → Mailpit) → login, ลืม/ตั้งรหัสผ่านใหม่, เมนูบัญชีใน header (อ่าน session ฝั่ง client, ADR-019), `/account` (ภาพรวม, ข้อมูลส่วนตัว + เปลี่ยนรหัส + ออกจากอุปกรณ์อื่น, สมุดที่อยู่) และหน้าช่วยเหลือ `/help/[topic]`
- API: `apps/api/src/modules/{auth,account,geo}` · สิทธิ์ใช้ `{ auth: true }` / `{ permission: "…" }` (ADR-018) · error ของที่อยู่คืนผ่าน `guarded()`
- ข้อมูล: `user_profiles`, `addresses` (default ได้ 1, soft delete, ไม่เกิน 10), `geo_*` (ADR-017) · ER Diagram ที่ `../er-diagram.md`
- Test: integration `account.integration.test.ts`, E2E `e2e/account.spec.ts` + `e2e/helpers.ts` (`createVerifiedUser`, IP สุ่มต่อ test) และ teardown ลบ user `e2e-*@example.test`

## ขั้นถัดไป: Phase 3 ตะกร้า + Wishlist (ดู `../roadmap.md`)
- ก่อนเริ่ม: ตรวจข้อใน Master Prompt ที่เกี่ยวกับตะกร้า/wishlist อีกครั้ง (ADR-015) แล้ววางแผนให้ผู้ใช้อนุมัติ
- ต้องมี: buy box ใน PDP (จำนวน + Add to Cart + Wishlist) แทนข้อความ "การสั่งซื้อจะเปิดให้ใช้เร็ว ๆ นี้", cart badge ใน header, สรุปยอดคำนวณฝั่ง server (สตางค์)
- ตะกร้าของ guest vs user ที่ login (merge ตอน login) ยังต้องตัดสินใจ
- อัปเดต ER Diagram เมื่อเพิ่มตาราง

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- production ต้องตั้ง `AUTH_TRUSTED_PROXIES` ให้ตรงกับ proxy จริง (ADR-021) ไม่งั้น rate limit จะนับทุกคนเป็น IP เดียว
- Phase 5 (Seller Center) ต้องเรียก `buildSearchText` ทุกครั้งที่สร้าง/แก้สินค้า ไม่งั้นค้นหาไม่เจอ (ADR-012)
- ค้นหาไทยยังไม่มีคำพ้อง/ตัดคำ (ข้อจำกัดใน ADR-012)
- `.env` ในเครื่องมี secret อยู่แล้ว ห้าม commit ค่าใหม่ใน Phase 2 คือ `AUTH_TRUSTED_PROXIES` (มีใน `.env.example`)

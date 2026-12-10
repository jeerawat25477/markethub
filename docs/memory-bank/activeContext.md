# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-10**

## ตอนนี้อยู่ตรงไหน
- **Phase 0 และ Phase 1 เสร็จและตรวจแล้ว** หลักฐานอยู่ใน `progress.md` และแผนที่อนุมัติของ Phase 1 อยู่ที่ `../phases/phase-1.md`
- หน้าร้านใช้งานได้จริง: header (ค้นหา + autocomplete + ประวัติ, mega menu, drawer มือถือ), หน้าแรก, `/search`, `/c/[slug]`, `/p/[slug]` และสถานะระบบย้ายไปอยู่ที่ `/status`
- API: `apps/api/src/modules/catalog` (routes/queries/mappers/filters) และ app ถูกแยกจาก `listen()` ใน `apps/api/src/app.ts`
- Seed: `bun run db:seed` (ข้อมูลสมมติทั้งหมด, รูป SVG สร้างเอง)
- **ยังไม่มีปุ่มตะกร้า/บัญชีผู้ใช้** โดยตั้งใจ (ห้ามมีปุ่มที่ไม่ทำงาน) ใน PDP มีข้อความ "การสั่งซื้อจะเปิดให้ใช้เร็ว ๆ นี้" แทน ให้เปลี่ยนเป็นปุ่มจริงใน Phase 3

## ขั้นถัดไป: Phase 2 Auth + บัญชีผู้ใช้ (ดู `../roadmap.md`)
- วางแผน Phase 2 กับผู้ใช้ก่อนเริ่ม (ทำแบบเดียวกับ Phase 1: plan → อนุมัติ → บันทึกที่ `docs/phases/phase-2.md`)
- Better Auth มีอยู่แล้ว (email/password) ต้องทำหน้า sign-up/sign-in/ลืมรหัส/ยืนยันอีเมล (ส่งผ่าน outbox → worker → Mailpit), เมนูบัญชีใน header, สมุดที่อยู่ และ role
- ตอนเพิ่ม plugin ของ Better Auth ต้อง generate `packages/db/src/schema/auth.ts` ใหม่ (README)

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- Phase 5 (Seller Center) ต้องเรียก `buildSearchText` ทุกครั้งที่สร้าง/แก้สินค้า ไม่งั้นค้นหาไม่เจอ (ADR-012)
- ค้นหาไทยยังไม่มีคำพ้อง/ตัดคำ (ข้อจำกัดใน ADR-012) ถ้าพี่เลี้ยงต้องการคุณภาพการค้นหาสูงกว่านี้ค่อยคุยเรื่อง search engine แยก
- `.env` ในเครื่องมี `BETTER_AUTH_SECRET` แบบสุ่มอยู่แล้ว ห้าม commit และตอนนี้ต้องมี `STORAGE_PUBLIC_URL` เพิ่ม (มีใน `.env.example`)

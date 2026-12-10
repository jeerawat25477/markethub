# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-10**

## ตอนนี้อยู่ตรงไหน
- Scaffold เสร็จและตรวจแล้ว (ดู `progress.md`) แต่ **ยังไม่มี commit เลย** เพราะผู้ใช้ยกเลิก commit แรก
- แผน Phase 0–8 อนุมัติแล้ว (`../roadmap.md`)
- ตั้ง memory bank, `AGENTS.md` และ `CLAUDE.md` แล้ว

## ขั้นถัดไป
1. ถามผู้ใช้ก่อนว่าจะ commit scaffold + docs หรือยัง (ห้าม commit เอง)
2. เริ่ม **Phase 0** ตาม `../roadmap.md`:
   - แยก packages `config/auth/storage/queue/contracts/ui` และย้าย worker ไป `apps/worker`
   - เพิ่ม MinIO และ Mailpit ใน Compose
   - ตั้งค่า Next rewrites `/api/*`, next-intl (th/en), design tokens และ `brand.config.ts`
   - ตั้งค่า `bun test` และ Playwright
   - Done เมื่อ: health ของ api/worker เห็น DB/Redis/MinIO, upload ผ่าน presigned URL ได้ และ worker รับ job ได้

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่ได้ตรวจว่า next-intl รองรับ Next 16.3 (peer deps) ถ้าไม่รองรับให้แจ้งผู้ใช้ก่อนเปลี่ยน
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- `.env` ในเครื่องมี `BETTER_AUTH_SECRET` แบบสุ่มอยู่แล้ว ห้าม commit

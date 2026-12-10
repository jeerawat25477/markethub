# Progress (หลักฐานการตรวจสอบ)

บันทึกเฉพาะสิ่งที่ **ตรวจแล้วว่าทำงานจริง** พร้อมวิธีตรวจ ถ้ายังไม่ได้ตรวจให้เขียนไว้ใน `activeContext.md` แทน
ใหม่อยู่บนสุด · รูปแบบ: `วันที่ · Phase · ผ่านอะไร · ตรวจด้วยอะไร`

## 2026-12-10 · Pre-Phase · Scaffold
- ✅ `bun run typecheck` ผ่านทั้ง 3 workspace และ `bun run --filter web lint` ผ่าน
- ✅ `bun run build` ได้ Next standalone และ api bundle
- ✅ `bun run db:generate` + `db:migrate` บน Postgres 18 ได้ตารางของ Better Auth + `products`
- ✅ `curl /health` ตอบ `{"status":"ok"}` และ `POST /api/auth/sign-up/email` สร้าง user ลง DB จริง (ลบ user ทดสอบแล้ว)
- ✅ ส่ง BullMQ job ไปแล้วมี worker รับครบรอบ (หลังเพิ่ม `ioredis`)
- ✅ `docker compose --profile app build` และ `up` แล้ว api `/health` ตอบ 200, web ตอบ 200 และ worker ฟัง queue `email`
- ⚠️ ยังไม่ได้ทดสอบ: R2 จริง (ไม่มี key), deploy ไป Coolify และ CI บน GitHub (ยังไม่มี remote)

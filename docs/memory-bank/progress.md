# Progress (หลักฐานการตรวจสอบ)

บันทึกเฉพาะสิ่งที่ **ตรวจแล้วว่าทำงานจริง** พร้อมวิธีตรวจ ถ้ายังไม่ได้ตรวจให้เขียนไว้ใน `activeContext.md` แทน
ใหม่อยู่บนสุด · รูปแบบ: `วันที่ · Phase · ผ่านอะไร · ตรวจด้วยอะไร`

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

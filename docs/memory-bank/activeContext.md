# Active context (2026-12-11)

## สถานะ: Phase 8 (Hardening + Deploy) เสร็จส่วนโค้ดและตรวจในเครื่องครบ · ยังไม่ commit
- แผน: `docs/phases/phase-8.md` (มีหัวข้อ "สิ่งที่ต่างจากแผน") · การตัดสินใจ: ADR-055 ถึง ADR-060 · ผลตรวจ: `progress.md` หัวข้อ Phase 8 · คู่มือ deploy: `docs/deploy.md`
- Docker app containers (api/worker/web) build ด้วยโค้ด Phase 8 และรันอยู่ที่ 3000/4000/4001
- stack prod-local (`markethub-prod`) หยุดแล้ว แต่เก็บ volume ไว้ (มีสินค้า seed) · `.env.prod.local` อยู่ในเครื่องเท่านั้น
- ยังไม่มี git remote: CI ใหม่ (`check` / `integration` / `e2e` → `docker` → `deploy`) ยังไม่เคยรันบน GitHub

## ขั้นต่อไป
1. ผู้ใช้อนุมัติ commit Phase 8
2. ผู้ใช้ให้ URL ของ GitHub repo → เพิ่ม remote + push (ถามก่อน) → ดู CI จนเขียวทุก job · ตั้ง repository variables `APP_URL`, `STORAGE_PUBLIC_URL`, `STORAGE_ENDPOINT` ก่อน build image จริง
3. เมื่อมีบัญชี R2/Coolify: ทำตาม `docs/deploy.md` แล้ว `storage:check` กับ R2 และ deploy จริง

## คำถามที่ยังเปิด
- URL ของ GitHub repo และโดเมนที่จะใช้จริง (ต้องใช้ทั้ง build arg ของ web และ CORS ของ R2)
- Lighthouse ยังไม่ได้วัด (ต้องติดตั้งเครื่องมือเพิ่ม ถ้าต้องการ)

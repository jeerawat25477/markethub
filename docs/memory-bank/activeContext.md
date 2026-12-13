# Active context (2026-12-13)

## สถานะ: Phase 8 เสร็จส่วนโค้ด (`3f24bc4`) · มีตาราง test case (`docs/test-cases.md`, `45fe4c9`) · ซ้อมเดโมเส้นทางหลักแล้ว (`docs/demo-script.md`)
- deploy พักไว้ก่อนตามที่ผู้ใช้ขอ: รอคำตอบพี่เลี้ยง 4 ข้อ (ต้อง deploy Coolify ไหม, ต้องใช้ R2 จริงไหม, มี master prompt ฉบับเต็มไหม (ไฟล์ตัดที่ §10 "Transiti"), หัวข้อ study ต้องส่งอะไร)
- ผู้ใช้รันเทสต์เองได้แล้ว (unit, integration, Playwright UI) · บัญชีเดโมสร้างด้วย `bun run demo:accounts` (รหัสใน `DEMO_PASSWORD` ของ `.env`)
- Docker dev stack รันอยู่ (Redis host port 16379 ผ่าน `REDIS_PORT` ใน `.env`) · ยังไม่มี git remote

## ขั้นต่อไป (ตามลำดับที่ตกลงกับผู้ใช้)
1. ผู้ใช้: ตรวจข้อ manual 10 ข้อในหมวด 13 ของ `docs/test-cases.md` และซ้อมเดโมเองตาม `docs/demo-script.md`
2. ผู้ใช้สร้าง GitHub repo แล้วส่ง URL → push (ถามก่อน) → ดู CI จนเขียว · ตั้ง repository variables `APP_URL`, `STORAGE_PUBLIC_URL`, `STORAGE_ENDPOINT`
3. ช่วยร่างเนื้อหาสไลด์ (ผู้ใช้ทำสไลด์เอง)
4. ขึ้นกับคำตอบพี่เลี้ยง: R2/Coolify ตาม `docs/deploy.md`, เทียบ master prompt ฉบับเต็ม, รายงานหัวข้อ study

## คำถามที่ยังเปิด
- คำตอบของพี่เลี้ยง 4 ข้อข้างบน · URL ของ GitHub repo และโดเมน
- Lighthouse ยังไม่ได้วัด

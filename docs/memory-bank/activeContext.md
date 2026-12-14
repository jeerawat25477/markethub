# Active context (2026-12-14)

## สถานะ: ครบ 8 phase (Phase 8 `3f24bc4`, ไม่ deploy) · มีตาราง test case (`docs/test-cases.md`, `45fe4c9`) · ซ้อมเดโมเส้นทางหลักแล้ว (`docs/demo-script.md`)
- **ไม่ deploy** (2026-12-14): พี่เลี้ยงบอกว่ารันในเครื่องพอ (ADR-061) · คำถามพี่เลี้ยงที่ยังรอ: มี master prompt ฉบับเต็มไหม (ไฟล์ตัดที่ §10 "Transiti"), หัวข้อ study ต้องส่งอะไร
- ผู้ใช้รันเทสต์เองได้แล้ว (unit, integration, Playwright UI) · บัญชีเดโมสร้างด้วย `bun run demo:accounts` (รหัสใน `DEMO_PASSWORD` ของ `.env`)
- Docker dev stack รันอยู่ (Redis host port 16379 ผ่าน `REDIS_PORT` ใน `.env`) · GitHub: https://github.com/jeerawat25477/markethub (Public, push แล้ว 2026-12-13) · remote ใส่ชื่อผู้ใช้ใน URL (`https://jeerawat25477@github.com/...`) เพราะเครื่องนี้จำบัญชี GitHub อื่น (`jeerawat-2547`) ไว้ด้วย

## ขั้นต่อไป (ตามลำดับที่ตกลงกับผู้ใช้)
1. ~~ตรวจ manual 10 ข้อ~~ ผ่านครบ (2026-12-13) · ผู้ใช้ซ้อมเดโมเองตาม `docs/demo-script.md`
2. ~~push + CI~~ เขียวครบ (run 49126456553, `56ea100`)
3. ~~ร่างเนื้อหาสไลด์~~ `docs/presentation-outline.md` · ผู้ใช้ทำสไลด์ใน Canva
4. ขึ้นกับคำตอบพี่เลี้ยง: เทียบ master prompt ฉบับเต็ม, รายงานหัวข้อ study

## คำถามที่ยังเปิด
- คำตอบพี่เลี้ยงอีก 2 ข้อ (master prompt ฉบับเต็ม, รายงาน study)
- Lighthouse ยังไม่ได้วัด

# Active context (2026-12-11)

## สถานะ: Phase 6 (หลังการขาย + Ledger) เสร็จ ตรวจครบ และ commit แล้ว (`bdd426e`)
- migration 0012 apply แล้วบน dev DB · ยังไม่มี remote จึงยังไม่ได้ push
- หลักฐานการตรวจ: `progress.md` หัวข้อ Phase 6 · การตัดสินใจ: ADR-040 ถึง ADR-044
- Docker app containers (api/worker/web) build ใหม่และรันอยู่ที่ 3000/4000/4001 · ถ้าจะใช้ dev servers ให้ `docker compose --profile app stop api worker web` ก่อน

## ขั้นต่อไป
1. (เสร็จ) commit Phase 6 แล้ว
2. วางแผน Phase 7 (Admin Dashboard) ซึ่งรวม: บันทึก payout ของผู้ขาย (`seller_ledger_entries` type `payout`), จัดการคำขอคืนที่ร้านไม่ตอบ/ข้อพิพาท, ซ่อนรีวิว (`reviews.status = hidden` แล้วคำนวณ rating ใหม่), อนุมัติสินค้า

## คำถามที่ยังเปิด
- ไม่มี (ค่าเริ่มต้นของ Phase 6 บันทึกใน `phases/phase-6.md` และ ADR)

# Active context (2026-12-11)

## สถานะ: Phase 6 (หลังการขาย + Ledger) เสร็จและตรวจครบตาม Definition of done แต่ยังไม่ commit
- commit ล่าสุด `d34b0ab` (Phase 5B) · งาน Phase 6 ทั้งหมดอยู่ใน working tree (migration 0012 apply แล้วบน dev DB)
- หลักฐานการตรวจ: `progress.md` หัวข้อ Phase 6 · การตัดสินใจ: ADR-040 ถึง ADR-044
- Docker app containers (api/worker/web) build ใหม่และรันอยู่ที่ 3000/4000/4001 · ถ้าจะใช้ dev servers ให้ `docker compose --profile app stop api worker web` ก่อน

## ขั้นต่อไป
1. ถามผู้ใช้ (เป็นภาษาไทย) ก่อน commit Phase 6
2. วางแผน Phase 7 (Admin Dashboard) ซึ่งรวม: บันทึก payout ของผู้ขาย (`seller_ledger_entries` type `payout`), จัดการคำขอคืนที่ร้านไม่ตอบ/ข้อพิพาท, ซ่อนรีวิว (`reviews.status = hidden` แล้วคำนวณ rating ใหม่), อนุมัติสินค้า

## คำถามที่ยังเปิด
- ไม่มี (ค่าเริ่มต้นของ Phase 6 บันทึกใน `phases/phase-6.md` และ ADR)

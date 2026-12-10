# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-10**

## ตอนนี้อยู่ตรงไหน
- **Phase 0–3 เสร็จและตรวจแล้ว** หลักฐานอยู่ใน `progress.md` และแผนที่อนุมัติอยู่ที่ `../phases/phase-{1,2,3}.md`
- ตะกร้า (Phase 3): guest ใช้ cookie `mh.cart` (token, DB เก็บ hash) · member มีตะกร้าเดียว · merge ตอน login ผ่าน Better Auth hook (ADR-022) · ราคา/สต็อกอ่านใหม่ทุกครั้ง แจ้งราคาเปลี่ยนจนกว่าจะรับทราบ (ADR-023) · จำนวนต่อรายการไม่เกิน 10 และไม่เกินสต็อก
- Wishlist ต้อง login · ปุ่มหัวใจอยู่ใน PDP · หน้า `/account/wishlist` ย้ายลงตะกร้าได้
- Web: `CartProvider` + `CartLink` (badge โหลดฝั่ง client), `BuyBox` ใน PDP, หน้า `/cart` (render ต่อ request, `private, no-store`)
- API: `apps/api/src/modules/{pricing,cart,wishlist}` · เงินคำนวณที่ `pricing` ที่เดียว (ADR-024) · worker มีคิว `maintenance` (ลบตะกร้า guest ที่หมดอายุทุกวัน)
- Test helper ของ integration อยู่ที่ `apps/api/src/testing/client.ts` (Client เก็บ cookie, IP แยก, `verifiedClient`)

## ขั้นถัดไป: Phase 4 Checkout + Inventory + Mock Payment + Order (MVP, ดู `../roadmap.md`)
- ก่อนเริ่ม: ตรวจ Master Prompt §5.5 และส่วน stock/payment อีกครั้ง (ADR-015) แล้ววางแผนให้ผู้ใช้อนุมัติ
- ต้องต่อจาก Phase 3: checkout ปฏิเสธตะกร้าที่ยังมีราคาไม่ได้รับทราบ (`previousPrice`) หรือมีรายการ `out_of_stock`/`unavailable`/`insufficient` · จองสต็อกด้วย conditional update + `inventory_movements` · ปุ่ม Buy Now ใน `BuyBox` · ข้อความ "การชำระเงินจะเปิดให้ใช้ใน Phase ถัดไป" ใน PDP และตะกร้าต้องเปลี่ยนเป็นปุ่มจริง
- ค่าส่ง/VAT/คูปองเพิ่มใน `modules/pricing` ตามลำดับใน `systemPatterns.md`
- อัปเดต ER Diagram เมื่อเพิ่มตาราง

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- production ต้องตั้ง `AUTH_TRUSTED_PROXIES` ให้ตรงกับ proxy จริง (ADR-021)
- Phase 5 (Seller Center) ต้องเรียก `buildSearchText` ทุกครั้งที่สร้าง/แก้สินค้า (ADR-012)
- ค้นหาไทยยังไม่มีคำพ้อง/ตัดคำ (ข้อจำกัดใน ADR-012)
- ยังไม่ได้ตรวจ: ลิงก์ "เข้าสู่ระบบ" ใน header ส่ง `next` เป็น path ที่ไม่มี locale prefix หน้า `/en/...` อาจกลับมาเป็นภาษาไทยหลัง login (ปุ่มหัวใจใช้ path เต็มแล้ว)
- `.env` ในเครื่องมี secret อยู่แล้ว ห้าม commit

# Active Context

> เขียนทับไฟล์นี้ให้เป็นปัจจุบันทุกครั้งที่จบงานย่อย หรือก่อนจบ session · อัปเดตล่าสุด: **2026-12-10**

## ตอนนี้อยู่ตรงไหน
- **Phase 0 เสร็จและตรวจแล้ว** (ข้อ 2.3) หลักฐานอยู่ใน `progress.md`
- โครงสร้างตรง master-prompt §8 แล้ว: apps/web, api, worker + packages auth/config/contracts/db/queue/storage/ui
- หน้าเว็บตอนนี้มีแค่หน้า "กำลังเตรียมเปิดร้าน" + สถานะระบบ (header มีแค่โลโก้และตัวเปลี่ยนภาษา)
  - ยังไม่มีช่องค้นหา เพราะห้ามมีปุ่มที่กดแล้วไม่เกิดผล จะเพิ่มใน Phase 1
- ใน `products` (`packages/db/src/schema/products.ts`) ยังเป็นตารางตัวอย่างจาก scaffold ที่มีราคาเป็น `numeric` **ต้องแทนที่ใน Phase 1**

## ขั้นถัดไป: Phase 1 Catalog + หน้าร้าน (ดู `../roadmap.md`)
1. Schema: categories, brands, attributes, stores, products, product_variants, product_images, product_attribute_values, inventory, media_assets
   - เงินเป็นสตางค์ และเปิด extension `pg_trgm` ใน migration
2. Seed script `bun run db:seed`: 3 ร้าน, ~60 สินค้า, หมวดหมู่ไทย/อังกฤษ และรูป placeholder
3. API module `catalog`: list/search/filter/sort/paginate, product detail และ autocomplete (schema อยู่ใน `@repo/contracts`)
4. ใช้ Eden Treaty หรือ fetch แบบมี type ใน web (ยังไม่ได้ตัดสินใจ ให้ทดสอบว่า type ของ api import เข้า web ได้โดยไม่พัง typecheck)
5. UI: header + search + mega menu, homepage, listing, PDP, recently viewed
6. E2E: ค้นหา "เสื้อ" → กรองราคา → เรียง → เปิด PDP → เลือก variant แล้วราคา/สต็อกเปลี่ยน

## คำถาม / ความเสี่ยงที่ค้างอยู่
- ยังไม่มี GitHub remote จึงยังไม่ได้ทดสอบ CI
- รูปสินค้าตัวอย่าง: ต้องใช้รูปที่มีสิทธิ์ใช้ หรือ placeholder ที่สร้างเอง (ห้ามดึงจาก Amazon)
- `.env` ในเครื่องมี `BETTER_AUTH_SECRET` แบบสุ่มอยู่แล้ว ห้าม commit

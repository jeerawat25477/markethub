# Decisions (ADR log)

เพิ่ม ADR ใหม่ไว้ล่างสุด ห้ามแก้ ADR เก่า ถ้าเปลี่ยนใจให้เขียน ADR ใหม่ว่า "แทน ADR-00X"
รูปแบบ: **บริบท** · **ตัดสินใจ** · **เหตุผล** · **ผลที่ตามมา**

## ADR-001 · 2026-12-10 · Bun monorepo + pin เวอร์ชันตามโจทย์
- **ตัดสินใจ:** ใช้ Bun workspaces โดย pin Bun 1.4.3, Elysia 1.4.30 และ Next 16.3.8 (patch ล่าสุดของ 16.3) ส่วน lib ที่ไม่ได้กำหนดใช้ stable ล่าสุดและ lock ไว้ใน `bun.lock`
- **เหตุผล:** โจทย์กำหนดเวอร์ชันไว้ และ npm มี 16.5/1.4.32 ให้แล้ว แต่ต้องไม่ขึ้นเวอร์ชันเอง
- **ผล:** ทดสอบจริงบน Bun แล้วว่า Next build ได้, Postgres driver (postgres-js), Better Auth sign-up และ BullMQ round-trip ทำงาน

## ADR-002 · 2026-12-10 · Mock payment provider
- **ตัดสินใจ:** เวอร์ชันแรกใช้ mock gateway ที่อยู่หลัง interface `PaymentProvider` จำลองสำเร็จ/ล้มเหลว และยิง webhook ที่มี signature
- **เหตุผล:** ผู้ใช้เลือกเอง เพราะยังไม่มีบัญชี Stripe/Omise
- **ผล:** เปลี่ยนเป็น provider จริงได้โดยไม่แตะ order logic และห้ามแสดงว่ามีการ payout จริง

## ADR-003 · 2026-12-10 · ทำ MVP ก่อน แล้วค่อยทำให้ครบ
- **ตัดสินใจ:** Phase 0–4 ทำให้ข้อ 2.3/2.4 ใช้งานได้ครบเส้นทาง ส่วน Seller/หลังการขาย/Admin อยู่ Phase 5–7
- **เหตุผล:** ผู้ใช้เลือกเอง เพื่อให้ส่งงานฝึกงานตามลำดับได้เร็ว
- **ผล:** schema ของ domain ที่ยังไม่ทำจะยังไม่สร้าง จนถึง Phase ของมัน

## ADR-004 · 2026-12-10 · MinIO แทน R2 ตอน dev
- **ตัดสินใจ:** ใช้ MinIO ใน Docker Compose ตอน dev และใช้ R2 ใน prod ด้วยโค้ดเดียวกัน (Bun `S3Client`) ต่างกันแค่ env
- **เหตุผล:** ผู้ใช้ยังไม่มี bucket/key ของ R2
- **ผล:** `packages/storage` ห้ามใช้ฟีเจอร์ที่มีเฉพาะ R2

## ADR-005 · 2026-12-10 · ไม่ใช้ MUI
- **ตัดสินใจ:** ใช้ shadcn/ui + Tailwind v4 อย่างเดียว ไม่ติดตั้ง Material-UI
- **เหตุผล:** Master Prompt ไม่ได้ระบุ MUI (ระบุแค่ในเอกสารเทคโนโลยีฝึกงาน) และถ้าใช้คู่กับ Tailwind/shadcn จะทำให้ style ชนกัน
- **ผล:** ถ้าพี่เลี้ยงต้องการ MUI ให้เพิ่ม ADR ใหม่

## ADR-006 · 2026-12-10 · Postgres host port 15432
- **ตัดสินใจ:** map เป็น `${POSTGRES_PORT:-15432}:5432`
- **เหตุผล:** Windows สงวน port 5323–5822 ไว้ (ดู techContext)

## ADR-007 · 2026-12-10 · ค่าเริ่มต้นสำหรับส่วนที่ Master Prompt ถูกตัด
- **บริบท:** ต้นฉบับจบกลางข้อ 10 ผู้ใช้สั่งให้วางแผนจากส่วนที่มี
- **ตัดสินใจ:** การทดสอบใช้ `bun test` (unit) + Playwright (E2E ต่อ Phase) · Security ใช้ rate limit ที่ login/checkout และ security headers · Deploy ใช้ Docker 3 image + GitHub Actions → GHCR → Coolify
- **ผล:** ถ้าผู้ใช้ส่งส่วนที่เหลือมา ให้เทียบกับ ADR นี้และแจ้งความต่าง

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

## ADR-008 · 2026-12-10 · RustFS แทน MinIO (แทน ADR-004 บางส่วน)
- **บริบท:** ตอนทำ Phase 0 พบว่า `minio/minio` และ `quay.io/minio/minio` pull ไม่ได้แล้ว เพราะ MinIO เลิกแจก image ของ community edition
- **ตัดสินใจ:** ตอน dev ใช้ `rustfs/rustfs:1.0.7` (Apache-2.0, ใช้ S3 API และ port 9000/9001 แบบเดียวกับ MinIO) ส่วน prod ยังเป็น R2
- **เหตุผล:** เจตนาของผู้ใช้คือ "มี S3 ในเครื่องแทน R2" ไม่ได้ผูกกับยี่ห้อ และโค้ดคุยผ่าน S3 API ล้วน จึงเปลี่ยนแค่ image
- **ผล:** สร้าง bucket และ CORS ด้วย `bun run storage:init` (`scripts/init-storage.ts`, ใช้ `@aws-sdk/client-s3`) เพราะ Bun S3Client สร้าง bucket ไม่ได้

## ADR-009 · 2026-12-10 · ปิดการตรวจภาษาจากเบราว์เซอร์
- **ตัดสินใจ:** next-intl ตั้ง `localeDetection: false` และ `localePrefix: "as-needed"` ทำให้ `/` เป็นไทยเสมอ และอังกฤษอยู่ที่ `/en`
- **เหตุผล:** โจทย์กำหนดให้ภาษาไทยเป็นค่าเริ่มต้น แต่ตอนทดสอบ เบราว์เซอร์ที่ตั้งเป็นอังกฤษถูก redirect ไป `/en` เอง

## ADR-010 · 2026-12-10 · Outbox + จุดเช็ค worker ผ่าน Redis
- **ตัดสินใจ:** API ไม่ add job เข้า BullMQ เอง แต่เขียนลง `outbox_events` (ผ่าน `enqueueOutbox` ใน `apps/api/src/lib/outbox.ts`) แล้ว dispatcher ใน worker ดึงด้วย `FOR UPDATE SKIP LOCKED` ส่งเข้า BullMQ โดยใช้ jobId = outbox id
  - การแมป event → queue/job/schema อยู่ที่ `OUTBOX_ROUTES` ใน `packages/queue`
  - `/api/health` นับ worker ที่ฟัง queue อยู่ผ่าน Redis (`getWorkersCount`) จึงรู้ได้ว่า worker process แยกยังมีชีวิต
- **เหตุผล:** งานต้องไม่หายเมื่อ transaction commit แล้วแต่ Redis ล่ม (master-prompt §10) และ dispatch ซ้ำแล้วต้องไม่เกิด job ซ้ำ

## ADR-011 · 2026-12-10 · Dockerfile เดียวสำหรับ api และ worker
- **ตัดสินใจ:** `apps/api/Dockerfile` รับ build arg `APP=api|worker` เพราะทั้งคู่เป็น Bun bundle ที่ build เหมือนกัน

## ADR-012 · 2026-12-10 · ค้นหาภาษาไทยด้วย ILIKE บน trigram index
- **บริบท:** ภาษาไทยไม่มีช่องว่างระหว่างคำ `tsvector` จึงตัดคำไม่ได้ ต้องหาแบบ substring ("ยืด" ต้องเจอ "เสื้อยืด")
- **Spike (Postgres 18, locale `en_US.utf8`):**
  - `show_trgm('เสื้อยืดคอกลม')` ได้ 14 trigram (pg_trgm นับอักษรไทยเป็นตัวอักษรของคำ)
  - ข้อมูล 5,000 แถว: `ILIKE '%เสื้อ%'` ใช้ Bitmap Index Scan บน GIN `gin_trgm_ops` ได้ 1.7 ms และ `'%หูฟัง%'` ได้ 0.85 ms
  - `word_similarity('เสื้อเชิ้ต', …)` จัดอันดับได้ถูก
- **ตัดสินใจ:**
  - คอลัมน์ `products.search_text` = title + brand + ทุก SKU + ชื่อหมวด (ไทย/อังกฤษ) แบบ lower-case NFC (`buildSearchText` ใน `packages/db/src/search.ts`) และ GIN `gin_trgm_ops`
  - ค้นหาแยกคำค้นด้วยช่องว่าง และทุกคำต้องเจอ (AND, `ILIKE '%term%'`) โดย escape `%` `_` `\`
  - จัดอันดับ: title ตรงทั้งหมด > title ขึ้นต้นด้วยคำค้น > title มีคำค้น > เจอแค่ใน field อื่น > `word_similarity` > ยอดขาย
  - API เป็นผู้คำนวณ `search_text` ตอนเขียนสินค้า (ไม่ใช้ trigger เพื่อให้ logic อยู่ใน api) และ Phase 5 (Seller Center) ต้องเรียก `buildSearchText` ทุกครั้งที่แก้สินค้า
- **ข้อจำกัด:** ไม่มีการตัดคำหรือคำพ้อง เช่น "ทีเชิ้ต" จะไม่เจอ "เสื้อยืด" และคำค้นที่สั้นกว่า 3 ตัวอักษรใช้ index ไม่ได้ (ยังถูกต้อง แต่เป็น scan)

## ADR-013 · 2026-12-10 · web เรียก API ด้วย fetch ที่มี type จาก contracts (ไม่ใช้ Eden Treaty)
- **ตัดสินใจ:** `apiGet<T>()` ใน `apps/web/src/lib/api.ts` โดย `T` มาจาก `@repo/contracts` (TypeBox `Static<>`) ซึ่งเป็น schema เดียวกับที่ API ใช้ validate response
- **เหตุผล:** Eden ต้องให้ web import type จาก source ของ api ซึ่งดึง Bun types, Drizzle และ env ของ api เข้ามาใน typecheck ของ Next ส่วน contracts เป็นแหล่งเดียวของ schema อยู่แล้ว
- **ผล:** แก้แทนที่ข้อความ "Eden Treaty" ใน roadmap/systemPatterns แล้ว ส่วน route ใหม่ต้องประกาศ request/response ใน contracts ก่อนเสมอ

## ADR-014 · 2026-12-10 · หน้า catalog render ต่อ request แต่ cache ข้อมูล
- **ตัดสินใจ:**
  - ทุกหน้าที่เรียก API จะเรียก `await connection()` ก่อน ทำให้ `next build` ไม่ต้องให้ API รันอยู่ (build ใน Docker ได้)
  - ข้อมูลใช้ data cache ของ fetch: home/PDP/category `revalidate: 60`, categories 300 และ search `no-store`
  - หน้า PDP และ category **ไม่มี `loading.tsx`** เพราะถ้า stream ก่อน status จะเป็น 200 แม้เรียก `notFound()` (ดู docs `loading.md#status-codes`) ส่วน `/search` มี skeleton เพราะไม่เคย 404
- **ยังไม่เปิด `cacheComponents`** (โปรเจกต์ใช้ caching model เดิมตั้งแต่ Phase 0) ถ้าจะเปิดต้องเขียน ADR ใหม่

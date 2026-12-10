# Phase 2: Auth และบัญชีผู้ใช้

> แผนที่ผู้ใช้อนุมัติเมื่อ 2026-12-10 (เพิ่มขั้น 6.5 ตาม ADR-015) · สถานะดูที่ `../roadmap.md` และหลักฐานอยู่ที่ `../memory-bank/progress.md`

## Context
Phase 1 (catalog + หน้าร้าน) เสร็จแล้ว (commit `69de0b5`) แต่ยังไม่มีทางสมัครหรือ login จากหน้าเว็บ ใน Phase 0 มี Better Auth (email/password) ที่ `/api/auth/*` แล้ว แต่ใช้ได้ผ่าน API อย่างเดียว
Phase 2 คือส่วน "สมัคร/Login (Better Auth) ต้องทำงานได้จริง" ของข้อ 2.4 และ master-prompt §5.6 (สมัคร/เข้า/ออก, ยืนยันอีเมล, รีเซ็ตรหัสผ่าน, Profile, Address Book) รวมถึง §8 ("หน้า Account ห้าม cache ข้ามผู้ใช้") และ §9 (`user_profiles`, `addresses`)
ผลลัพธ์ที่ต้องได้: ผู้ใช้สมัคร → ได้อีเมลยืนยัน (ผ่าน outbox → worker → Mailpit) → login → จัดการโปรไฟล์และสมุดที่อยู่ได้ และ role (customer/seller/admin) พร้อมใช้กับ Phase 5/7

**ตัดสินใจแล้วกับผู้ใช้ (2026-12-10):** ต้องยืนยันอีเมลก่อนจึง login ได้ · ที่อยู่เลือก ตำบล/อำเภอ/จังหวัด จากรายการ และเติมรหัสไปรษณีย์ให้ · ยังไม่มี social login

**ไม่อยู่ใน Phase 2:** ประวัติคำสั่งซื้อ (Phase 4), Wishlist (Phase 3), สมัครเป็นผู้ขาย (Phase 5), หน้าจัดการ user ของ Admin (Phase 7) และ 2FA

---

## ขั้นที่ 1: Better Auth config (`packages/auth`, `apps/api/src/lib/auth.ts`)
- `emailAndPassword`: `requireEmailVerification: true`, `minPasswordLength: 8`, `maxPasswordLength: 128`, `revokeSessionsOnPasswordReset: true`, `sendResetPassword`
- `emailVerification`: `sendOnSignUp: true`, `autoSignInAfterVerification: true`, `sendVerificationEmail`
  - ทั้งสองตัวเรียก callback ที่ api ส่งเข้ามา (`createAuth({ …, sendEmail })`) แล้ว api เรียก `enqueueOutbox("email.send", …)` ที่มีอยู่แล้ว เพื่อให้ `packages/auth` ไม่ต้องรู้จัก outbox
  - ลิงก์ในอีเมลเป็น same-origin `APP_URL/api/auth/verify-email?token=…&callbackURL=/account` จึงไม่ต้องแก้ rewrite
- `user.additionalFields.locale` (`th`/`en`): ตั้งตอนสมัครจาก locale ของหน้า แล้วใช้เลือกภาษาของอีเมล
- plugin `admin` (role + ban) โดย `defaultRole: "customer"` และ `adminRoles: ["admin"]`
- `rateLimit`: `enabled: true`, `storage: "database"` (ใช้ได้เมื่อมี api หลาย instance) และ `customRules` เข้มขึ้นสำหรับ `/sign-in/email`, `/sign-up/email` และ `/request-password-reset` (เช่น 5 ครั้ง/นาที)
- `advanced.cookiePrefix: "mh"` และใช้ secure cookie ตาม `APP_URL`
- regenerate `packages/db/src/schema/auth.ts` ด้วย Better Auth CLI (ตาม README) แล้ว `bun run db:generate` ได้ `user.role/banned/banReason/banExpires/locale`, `session.impersonatedBy` และตาราง `rateLimit`
- **Permission helper** (`packages/auth/src/permissions.ts`): `can(user, action)` แบบ map role → action (เช่น `catalog:manage`, `orders:read:any`, `users:manage`) พร้อม unit test และ macro ใน `apps/api/src/lib/session.ts` ขยายเป็น `{ auth: true }` / `{ role: "admin" }` (403 เมื่อ role ไม่พอ และ 401 เมื่อไม่มี session)
- ผู้ใช้ที่ถูก ban ต้อง login ไม่ได้ (plugin จัดการ) และมี test ยืนยัน

## ขั้นที่ 2: อีเมล (`apps/api/src/modules/auth/emails.ts`)
- template ไทย/อังกฤษ (ยืนยันอีเมล, รีเซ็ตรหัสผ่าน) เป็น HTML แบบ inline-style + text version และใช้ `brand.ts` ฝั่ง api (ชื่อ/ที่อยู่บริษัท) โดยลิงก์หมดอายุตามค่า Better Auth (ยืนยัน 1 ชม., reset 1 ชม.) และแจ้งในอีเมล
- escape ทุกค่า (ชื่อผู้ใช้) และเป็น pure function มี unit test
- `EmailJob` schema (`packages/queue`) เพิ่ม `text` (optional) ถ้ายังไม่มี

## ขั้นที่ 3: ข้อมูลเขตปกครองไทย
- **แหล่งข้อมูล:** ดาวน์โหลด JSON จาก GitHub repo `kongvut/thai-province-data` (จังหวัด/อำเภอ/ตำบล + รหัสไปรษณีย์ ประมาณ 2–3 MB) ซึ่งตรวจ license (MIT) ก่อนใช้ ถ้า license ไม่ชัดจะหยุดถามก่อน
  - เก็บไฟล์ที่ commit ไว้ใน `packages/db/src/geo/` พร้อมบันทึกที่มาและ license ไว้ใน README ของโฟลเดอร์
- **ตาราง:** `geo_provinces`, `geo_districts`, `geo_subdistricts` (ชื่อ th/en, `postal_code`, FK) และ GIN trigram บนชื่อตำบลเพื่อค้นหา
- **นำเข้า:** `bun run db:seed:geo` ต้อง idempotent (upsert) และเรียกจาก `db:seed` รวมถึง `test:integration` ด้วย
- **API:** `GET /api/geo/search?q=` ค้นหาด้วยชื่อตำบล/อำเภอ/จังหวัด หรือรหัสไปรษณีย์ ได้ผลไม่เกิน 20 รายการเป็น "ตำบล › อำเภอ › จังหวัด · รหัสไปรษณีย์"

## ขั้นที่ 4: Schema บัญชี (`packages/db/src/schema/account.ts`)
| ตาราง | คอลัมน์สำคัญ |
|---|---|
| `user_profiles` | user_id PK→user (cascade), phone, marketing_opt_in, timestamps (สร้างตอนเข้า account ครั้งแรกแบบ upsert) |
| `addresses` | id, user_id, label (บ้าน/ที่ทำงาน), recipient_name, phone, line1, line2, subdistrict_id → geo_subdistricts, postal_code, is_default, timestamps, deleted_at |

- partial unique index ให้มี default ได้ 1 ที่ต่อ user: `(user_id) where is_default and deleted_at is null`
- check รูปแบบเบอร์โทร (`^0[0-9]{8,9}$`) และ postal_code 5 หลัก ซึ่งต้องตรงกับตำบลที่เลือก (ตรวจใน API)
- จำกัดไม่เกิน 10 ที่อยู่ต่อ user (ตรวจใน API)
- ใช้ soft delete เพราะ Phase 4 จะ snapshot ที่อยู่ลง order อยู่แล้ว แต่เก็บ id ไว้ให้อ้างอิงได้

## ขั้นที่ 5: API module `account` (`apps/api/src/modules/account/`)
schema อยู่ใน `packages/contracts/src/account.ts` และทุก route ใช้ `{ auth: true }` และตอบ `Cache-Control: private, no-store`

| Route | ทำอะไร |
|---|---|
| `GET /api/account/me` | user + profile + role (ให้ header/หน้า account) |
| `PATCH /api/account/profile` | ชื่อ (อัปเดตผ่าน Better Auth `updateUser`), เบอร์, marketing opt-in และ locale |
| `GET /api/account/addresses` | รายการที่อยู่ (default มาก่อน) |
| `POST /api/account/addresses` | เพิ่ม (ที่อยู่แรกเป็น default อัตโนมัติ) |
| `PATCH /api/account/addresses/:id` | แก้ไข |
| `POST /api/account/addresses/:id/default` | ตั้งเป็น default ใน transaction เดียว |
| `DELETE /api/account/addresses/:id` | soft delete (ถ้าลบ default ให้ตัวล่าสุดเป็น default แทน) |

- ทุก query กรองด้วย `user_id` ของ session เสมอ (ห้ามเชื่อ id จาก client) และที่อยู่ของคนอื่นจะได้ 404
- เปลี่ยนรหัสผ่าน/ออกจากระบบทุกอุปกรณ์ใช้ endpoint ของ Better Auth (`/change-password` พร้อม `revokeOtherSessions`, `/revoke-other-sessions`)

## ขั้นที่ 6: Web
- **หน้า auth (`[locale]/(auth)/…`, layout เรียบไม่มี mega menu):**
  - `sign-in` (รองรับ `?next=`), `sign-up`, `verify-email` ("ไปเช็คอีเมล" + ปุ่มส่งใหม่ที่มี cooldown 60 วิ), `forgot-password` และ `reset-password?token=`
  - ฟอร์มเป็น client component เรียก `authClient` (better-auth/react ผ่าน `/api/auth`) และแปลง error code ของ Better Auth เป็นข้อความไทย/อังกฤษ (เช่น `INVALID_EMAIL_OR_PASSWORD`, `EMAIL_NOT_VERIFIED`, `USER_ALREADY_EXISTS`, 429)
  - ตรวจ `next` ให้เป็น path ภายในเท่านั้น (กัน open redirect) และมี unit test
  - login ไม่ผ่านเพราะยังไม่ยืนยันอีเมล จะพาไปหน้า `verify-email` พร้อมปุ่มส่งใหม่
  - forgot-password ตอบข้อความเดียวกันเสมอ (ไม่บอกว่าอีเมลมีอยู่หรือไม่)
- **Header:** ปุ่ม "เข้าสู่ระบบ" หรือ "สวัสดี, ชื่อ" + เมนู (บัญชีของฉัน, สมุดที่อยู่, ออกจากระบบ) โดยอ่าน session ฝั่ง server ด้วยการส่ง cookie ต่อไปที่ `/api/account/me` (`no-store`) ใน Suspense
- **Account (`[locale]/account/…`):**
  - `page` (ภาพรวม), `profile` (ชื่อ, เบอร์, ภาษา, เปลี่ยนรหัสผ่าน, ออกจากระบบทุกอุปกรณ์) และ `addresses` (รายการ, เพิ่ม/แก้ใน dialog, ตั้ง default, ลบแบบยืนยันก่อน)
  - ช่องที่อยู่: ช่องค้นหาตำบล/รหัสไปรษณีย์ (combobox แบบ SearchBox) แล้วเติม อำเภอ/จังหวัด/รหัสไปรษณีย์ให้
  - layout เรียก `/api/account/me` ถ้า 401 จะ `redirect("/sign-in?next=…")`
  - toast (sonner) เมื่อบันทึกสำเร็จ (เป็น success state ตามกฎ UI)
- **Cache:** `proxy.ts` ใส่ `Cache-Control: private, no-store` ให้ `/account`, `/cart`, `/checkout` (รวม `/en/...`) และ fetch ทุกตัวที่มี cookie ใช้ `no-store` ไม่มีใช้ `revalidate`
- **apiGet:** เพิ่มตัวเลือก `withCookies` ที่ส่ง cookie ของ request ต่อไปยัง API (ใช้ `cookies()` จาก `next/headers`) โดยใช้เฉพาะ server
- ข้อความทั้งหมดอยู่ใน `messages/{th,en}.json`

## ขั้นที่ 6.5: งานที่เพิ่มจากการตรวจกับ Master Prompt (ADR-015)
- **หน้าช่วยเหลือ** `[locale]/help/[topic]`: วิธีสั่งซื้อ, การจัดส่ง, การคืนสินค้า, ติดต่อเรา (เนื้อหาคงที่ใน `messages`, ข้อมูลติดต่อจาก `brand`) ลิงก์จาก footer และ 404 จริงเมื่อ topic ไม่มี
- **UTC:** หลัง regenerate `auth.ts` ตรวจชนิดคอลัมน์เวลา และตั้ง `timezone=UTC` ให้ connection ของ postgres-js (หรือใน Docker) พร้อม integration test ที่เช็ค `current_setting('TimeZone')`
- **ER Diagram** `docs/er-diagram.md` (Mermaid `erDiagram`) ครอบคลุม auth, catalog, media, outbox, geo และ account

## ขั้นที่ 7: Tests
- **Unit:** permission map, email templates (escape, ภาษา), `safeNext()`, ตัว validate ที่อยู่/เบอร์โทร และ error-code → ข้อความ
- **Integration (`test:integration` ใช้ DB `_test`):**
  - สมัครแล้ว login ไม่ได้ก่อนยืนยัน และมีแถวใน `outbox_events` ประเภท `email.send` ที่มีลิงก์
  - เปิดลิงก์ยืนยันแล้ว login ได้
  - reset password แล้ว session เก่าถูกยกเลิก
  - CRUD ที่อยู่: default มีได้ตัวเดียว, ลบ default แล้วย้ายให้ตัวอื่น, ห้ามเกิน 10, รหัสไปรษณีย์ไม่ตรงตำบลได้ 422 และที่อยู่ของ user อื่นได้ 404
  - rate limit sign-in ได้ 429 และ route ที่ต้องเป็น admin ให้ customer ได้ 403
  - user ที่ถูก ban login ไม่ได้
- **E2E (`e2e/account.spec.ts`, desktop + มือถือ):**
  - สมัคร → หน้า "ไปเช็คอีเมล" → ดึงอีเมลจาก Mailpit API (`/api/v1/search?query=to:…`) → เปิดลิงก์ → อยู่ที่ `/account` และ header แสดงชื่อ
  - ออกจากระบบ → login ใหม่ → เพิ่มที่อยู่ (ค้นตำบลแล้วเลือก) → เห็นในรายการเป็น default → เพิ่มที่อยู่ที่ 2 แล้วตั้ง default
  - ลืมรหัสผ่าน → ลิงก์จาก Mailpit → ตั้งรหัสใหม่ → login ได้ และรหัสเก่าใช้ไม่ได้
  - เข้า `/account` โดยไม่ login จะถูกพาไป `/sign-in?next=/account` และหลัง login กลับมาที่เดิม
  - response ของ `/account` มี `Cache-Control: private, no-store`
  - E2E เดิม (`foundation`, `catalog`) ต้องยังผ่าน และ test เดิมที่สมัครผ่าน API ต้องปรับ เพราะตอนนี้ต้องยืนยันอีเมลก่อน: สร้าง helper `createVerifiedUser()` ที่ยืนยันผ่าน Mailpit
- ลบ user ทดสอบ `*@example.test` ออกหลังรัน (เหมือน Phase 0)

## ไฟล์หลักที่จะแก้/สร้าง
- `packages/auth/src/{index,permissions}.ts`, `apps/api/src/lib/{auth,session}.ts`, `packages/db/src/schema/{auth,account,geo}.ts` (auth.ts generate ใหม่), migration ใหม่
- `packages/db/src/geo/*` + `seed/geo.ts`, `packages/contracts/src/account.ts`, `packages/queue` (EmailJob)
- `apps/api/src/modules/{auth/emails.ts,account/*,geo/*}`, `apps/api/src/app.ts`
- `apps/web/src/app/[locale]/{(auth)/*,account/*}`, `apps/web/src/components/{auth,account}/*`, `site-header.tsx`, `src/proxy.ts`, `src/lib/{api,auth-client}.ts`
- `apps/web/e2e/{account.spec.ts,helpers.ts}`, `foundation.spec.ts`

## การตรวจสอบ (Definition of done)
```
bun run infra:up && bun run db:migrate && bun run db:seed
bun run typecheck && bun run --filter web lint && bun run test && bun run test:integration
bun run e2e
bun run build && docker compose --profile app up --build -d --wait
E2E_BASE_URL=http://localhost:3000 bun run e2e      # รันกับ container อีกรอบ
```
- เปิดด้วยตาทั้ง 1280px และ 375px: ฟอร์มสมัคร/login (error ภาษาไทย), อีเมลใน Mailpit ทั้งไทยและอังกฤษ, เมนูบัญชีใน header, สมุดที่อยู่ และใช้คีย์บอร์ดได้ทั้งฟอร์มและ dialog
- E2E: footer → หน้าช่วยเหลือเปิดได้ และ `/help/xxx` ได้ 404
- `curl -I` หน้า `/account` ต้องได้ `Cache-Control: private, no-store`
- อัปเดต memory bank: `progress.md`, roadmap Phase 2 ✅, ADR (ยืนยันอีเมลบังคับ, ข้อมูลเขตปกครอง, permission model), กับดักใหม่ใน `techContext.md`, `activeContext.md` → Phase 3 แล้วบันทึกแผนไว้ที่ `docs/phases/phase-2.md` และ commit

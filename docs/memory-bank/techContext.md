# Tech Context

เวอร์ชันที่ติดตั้งจริงดูได้จาก `bun.lock` และ `package.json` ของแต่ละ workspace ส่วนไฟล์นี้เก็บ **เวอร์ชันที่บังคับ, port และกับดัก** ที่โค้ดไม่ได้บอก

## เวอร์ชันที่ pin ตามโจทย์ (ห้ามเปลี่ยนเอง)
| ของ | Pin | หมายเหตุ |
|---|---|---|
| Bun | 1.4.3 | `.bun-version`, `packageManager`, Docker `oven/bun:1.4.3-alpine`, CI |
| Elysia | 1.4.30 | exact |
| Next.js | 16.3.8 | สาย 16.3.x · React 19.2.8 ตาม peer ของ Next |
| PostgreSQL | 18 | image `postgres:18-alpine` |
| Redis | 8 | image `redis:8-alpine` |
| Tailwind | v4 | ไม่มี `tailwind.config` ตั้งค่าใน CSS (`globals.css`) |
| shadcn | 4.24.1 | style `base-nova` (Base UI ไม่ใช่ Radix) · `apps/web/components.json` |
| TypeScript | 5.9.x | มี 7.x แล้ว แต่ยังไม่อัป |

## Port (dev)
| Service | Port |
|---|---|
| web (Next) | 3000 |
| api (Elysia) | 4000 |
| Postgres | **15432** → 5432 ใน container |
| Redis | 6379 |
| MinIO API / console | 9000 / 9001 (มาใน Phase 0) |
| Mailpit SMTP / UI | 1025 / 8025 (มาใน Phase 0) |

## กับดักที่เจอแล้ว (สำคัญ)
- **Windows สงวน port 5323–5822 ไว้** (Hyper-V) ทำให้ Postgres ใช้ 5432/5433 ไม่ได้ จึงย้ายไป 15432 เช็คได้ด้วย `netsh interface ipv4 show excludedportrange protocol=tcp`
- **script ต้องเรียก tool ผ่าน `bun --bun <tool>`** เช่น tsc, next, eslint, drizzle-kit เพราะ shim `.exe` ใน `node_modules/.bin` ถูกบล็อกในบาง environment จนได้ error `bun: unknown error`
- **Bun โหลด `.env` จาก cwd เท่านั้น** แต่ script ใน workspace รันใน `apps/*` จึงต้องใช้ `--env-file=../../.env` ซึ่งใส่ไว้ใน script ของ api และ db แล้ว
- **BullMQ 6 ต้องลง `ioredis` เอง** ถ้าไม่ลงจะได้ error "could not load the optional 'ioredis' package"
- **Typecheck ของ web ต้องรัน `next typegen` ก่อน** เพราะ type `LayoutProps`/`PageProps` ถูก generate (มีใน script `typecheck` แล้ว)
- **Next 16 ต่างจากที่ AI จำได้** ให้อ่าน `node_modules/next/dist/docs/` ก่อนเขียนโค้ด Next (ดู `apps/web/AGENTS.md`) และ `next dev` จะเขียน AGENTS.md/CLAUDE.md ใน `apps/web` ใหม่เอง
- **Bun ติดตั้งผ่าน `npm i -g bun@1.4.3`** บนเครื่อง dev (Windows)
- **`bun --watch` แตก process ลูก** ทำให้ kill แค่ parent แล้วยังค้าง port 4000 ต้องหา PID จาก port แล้ว kill ตัวลูก
- **schema ของ Better Auth (`packages/db/src/schema/auth.ts`) ถูก generate** เมื่อเพิ่ม plugin ให้ generate ใหม่ด้วยคำสั่งใน README อย่าแก้มือ

## บัญชีและ secret
- `.env` ไม่ commit ใช้ `.env.example` เป็นแม่แบบ
- R2 จริงยังไม่มี key ตอน dev ใช้ MinIO (ADR-004)
- CI deploy ต้องมี secret `COOLIFY_WEBHOOK` และ `COOLIFY_TOKEN` ใน GitHub

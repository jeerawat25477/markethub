# MarketHub — Agent Guide

Amazon-inspired marketplace (internship exercise). Bun monorepo: `apps/web` (Next 16.3) · `apps/api` (Elysia + Better Auth) · `packages/db` (Drizzle/Postgres 18) · BullMQ worker on Redis 8 · S3 storage (MinIO dev / R2 prod).
Commands live in `package.json` scripts; setup lives in `README.md`.

## Session start — every session, and after any context compaction
1. Read `docs/memory-bank/activeContext.md`: current focus, next step, open questions.
2. Read the status table in `docs/roadmap.md`, then work only on the current phase.
3. Read the other memory-bank files when your task touches their area (index: `docs/memory-bank/README.md`).
4. Before acting on memory, confirm it against the code; when they disagree, the code wins and you fix the memory.

## Hard rules
- **Requirements:** `docs/master-prompt.md` is the source of truth; the approved order of work is `docs/roadmap.md`.
- **Stack pins:** keep Bun 1.4.3, Elysia 1.4.30, Next 16.3.x, Postgres 18, Redis 8. Changing a pin or a major version needs the user's approval plus an ADR in `docs/memory-bank/decisions.md`.
- **Ownership:** business logic and every DB write live in `apps/api`; Next only renders and calls the API.
- **Money:** integer satang plus `currency`; compute totals on the server only. Rounding and order of calculation: `docs/memory-bank/systemPatterns.md`.
- **Stock:** reserve with an atomic conditional update inside a transaction, and write `inventory_movements` for every change.
- **Generated files:** regenerate `packages/db/src/schema/auth.ts` (Better Auth CLI, see README) and migrations under `packages/db/drizzle/` (`bun run db:generate`); keep hand edits out of both.
- **Next.js 16:** read `node_modules/next/dist/docs/` before writing Next code (see `apps/web/AGENTS.md`).
- **Secrets:** `.env` stays local; new variables go into `.env.example` with a placeholder.
- **Git:** commit or push only when the user asks.

## Environment traps (details: `docs/memory-bank/techContext.md`)
- Run CLIs through `bun --bun <tool>`; the `.exe` shims in `node_modules/.bin` fail with `bun: unknown error`.
- Postgres is on host port **15432** (Windows reserves 5323–5822).
- Workspace scripts load the root env with `--env-file=../../.env`.

## Definition of done (per task)
A task is done when all of these pass and you have the output in hand:
1. `bun run typecheck` and `bun run --filter web lint`
2. The tests for what changed (`bun test`, plus Playwright for user flows once set up)
3. The real flow, run against real services (Docker Postgres/Redis/MinIO), beyond the build alone

## Session end — and before context runs low
- Rewrite `docs/memory-bank/activeContext.md`: where things stand, the next step, open questions.
- Record verified work in `docs/memory-bank/progress.md` with the command used, and update the table in `docs/roadmap.md`.
- Record any new decision as an ADR and any new trap in `techContext.md`.

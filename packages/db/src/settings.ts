/**
 * Marketplace settings (Phase 7B, ADR-050). One `platform_settings` row; until an admin
 * saves one, the defaults passed in (from env) apply. Read inside the caller's transaction
 * so an order is priced with the rate that was current when it was placed.
 */
import { type SQL, sql } from "drizzle-orm";
import { HOME_SECTION_KEYS } from "./schema/system";

type Exec = { execute(query: SQL): PromiseLike<unknown> };
const rows = async <T>(ex: Exec, query: SQL) => (await ex.execute(query)) as unknown as T[];

export type HomeSectionKey = (typeof HOME_SECTION_KEYS)[number];

/** The platform fee in basis points: the saved value, or `fallbackBps` when none is saved. */
export async function commissionBps(ex: Exec, fallbackBps: number): Promise<number> {
  const [row] = await rows<{ bps: number }>(ex, sql`select commission_bps as bps from platform_settings where id = 1`);
  return row?.bps ?? fallbackBps;
}

/** Every home section in display order; keys without a saved row are shown, in default order, after the saved ones. */
export async function homeSections(ex: Exec): Promise<{ key: HomeSectionKey; enabled: boolean }[]> {
  const saved = await rows<{ key: HomeSectionKey; enabled: boolean }>(
    ex,
    sql`select key, is_enabled as enabled from home_sections order by position, key`,
  );
  const seen = new Set(saved.map((s) => s.key));
  return [...saved, ...HOME_SECTION_KEYS.filter((k) => !seen.has(k)).map((key) => ({ key, enabled: true }))];
}

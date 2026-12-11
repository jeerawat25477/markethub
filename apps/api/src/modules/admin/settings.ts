/**
 * Platform fee and default shipping (Phase 7B, ADR-050). A new fee applies to orders placed
 * after the change; each order keeps the rate it was placed with (ADR-040). Default shipping
 * methods are the rows with no store; a store's own row for the same code wins over them.
 */
import { sql } from "drizzle-orm";
import { type AdminShippingList, type AdminShippingMethod, type PlatformSettings, type UpdateShippingBody, VAT_RATE_BPS } from "@repo/contracts";
import { db, settings } from "@repo/db";
import { env } from "../../env";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { type Executor, rows } from "../cart/queries";
import { adminActor, iso, money } from "./common";

export async function get(ex: Executor = db): Promise<PlatformSettings> {
  const [row] = await rows<{ updatedAt: Date; updatedBy: string | null }>(sql`
    select ps.updated_at as "updatedAt", u.name as "updatedBy" from platform_settings ps left join "user" u on u.id = ps.updated_by where ps.id = 1`, ex);
  return {
    commissionBps: await settings.commissionBps(ex, env.COMMISSION_RATE_BPS),
    vatRateBps: VAT_RATE_BPS,
    updatedAt: iso(row?.updatedAt),
    updatedBy: row?.updatedBy ?? null,
  };
}

export function put(adminId: string, commissionBps: number) {
  return db.transaction(async (tx) => {
    // Lock the row (when there is one) so two admins saving at once both get audited in order
    await tx.execute(sql`select 1 from platform_settings where id = 1 for update`);
    const from = await settings.commissionBps(tx, env.COMMISSION_RATE_BPS);
    await tx.execute(sql`
      insert into platform_settings (id, commission_bps, updated_at, updated_by) values (1, ${commissionBps}, now(), ${adminId})
      on conflict (id) do update set commission_bps = excluded.commission_bps, updated_at = now(), updated_by = excluded.updated_by`);
    await audit(tx, adminActor(adminId), "settings.commission", "platform_settings", "1", { from, to: commissionBps });
    return get(tx);
  });
}

type ShipRow = Omit<AdminShippingMethod, "fee" | "freeThreshold"> & { feeAmount: number; freeThresholdAmount: number | null };

const SHIP = sql`select m.id, m.code, m.name_th as "nameTh", m.name_en as "nameEn", m.fee_amount as "feeAmount",
  m.free_threshold_amount as "freeThresholdAmount", m.eta_days_min as "etaDaysMin", m.eta_days_max as "etaDaysMax", m.is_active as "isActive",
  (select count(*) from shipping_methods o where o.store_id is not null and o.code = m.code)::int as "storeOverrides"
  from shipping_methods m where m.store_id is null`;

const toMethod = ({ feeAmount, freeThresholdAmount, ...r }: ShipRow): AdminShippingMethod => ({
  ...r,
  fee: money(feeAmount),
  freeThreshold: freeThresholdAmount === null ? null : money(freeThresholdAmount),
});

export async function shipping(): Promise<AdminShippingList> {
  return { items: (await rows<ShipRow>(sql`${SHIP} order by m.position, m.code`)).map(toMethod) };
}

export function updateShipping(adminId: string, id: string, body: UpdateShippingBody) {
  return db.transaction(async (tx) => {
    // Lock every default row: the "one must stay on" check reads them all
    const all = await rows<ShipRow>(sql`${SHIP} order by m.position for update of m`, tx);
    const before = all.find((m) => m.id === id);
    if (!before) throw new DomainError("not_found", 404);
    const next = {
      nameTh: body.nameTh?.trim() ?? before.nameTh,
      nameEn: body.nameEn?.trim() ?? before.nameEn,
      feeAmount: body.feeAmount ?? before.feeAmount,
      freeThresholdAmount: body.freeThresholdAmount === undefined ? before.freeThresholdAmount : body.freeThresholdAmount,
      etaDaysMin: body.etaDaysMin ?? before.etaDaysMin,
      etaDaysMax: body.etaDaysMax ?? before.etaDaysMax,
      isActive: body.isActive ?? before.isActive,
    };
    if (next.etaDaysMax < next.etaDaysMin) throw new DomainError("bad_eta", 422);
    if (!next.isActive && !all.some((m) => m.id !== id && m.isActive)) throw new DomainError("last_method", 409);
    await tx.execute(sql`
      update shipping_methods set name_th = ${next.nameTh}, name_en = ${next.nameEn}, fee_amount = ${next.feeAmount},
        free_threshold_amount = ${next.freeThresholdAmount}, eta_days_min = ${next.etaDaysMin}, eta_days_max = ${next.etaDaysMax},
        is_active = ${next.isActive}
      where id = ${id}`);
    const changed = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => before[k as keyof typeof next] !== v).map(([k, v]) => [k, { from: before[k as keyof typeof next], to: v }]),
    );
    await audit(tx, adminActor(adminId), "shipping.update", "shipping_method", id, { code: before.code, changed });
    const [row] = await rows<ShipRow>(sql`${SHIP} and m.id = ${id}`, tx);
    return toMethod(row!);
  });
}

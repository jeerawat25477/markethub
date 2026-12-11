/** A store's own coupons (Phase 5B). Uses are counted by `couponUses` in @repo/db. */
import { sql } from "drizzle-orm";
import { type CreateCouponBody, normalizeCouponCode, type SellerCouponDto, type UpdateCouponBody } from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { validCodeShape } from "../coupons/resolve";
import { rows } from "../cart/queries";
import type { SellerContext } from "./store";

type Row = {
  id: string; code: string; kind: "percent" | "amount"; percentOff: number | null; amountOff: number | null; maxDiscountAmount: number | null;
  minSpendAmount: number; startsAt: Date; endsAt: Date; usageLimit: number | null; perUserLimit: number; usedCount: number; isActive: boolean; createdAt: Date; disabledReason: string | null;
};

const COLUMNS = sql`id, code, kind, percent_off as "percentOff", amount_off as "amountOff", max_discount_amount as "maxDiscountAmount",
  min_spend_amount as "minSpendAmount", starts_at as "startsAt", ends_at as "endsAt", usage_limit as "usageLimit",
  per_user_limit as "perUserLimit", used_count as "usedCount", is_active as "isActive", created_at as "createdAt", disabled_reason as "disabledReason"`;
const money = (amount: number) => ({ amount, currency: "THB" as const });
const actor = (ctx: SellerContext) => ({ type: "user" as const, id: ctx.userId });

function toDto(r: Row, now = new Date()): SellerCouponDto {
  const state = !r.isActive
    ? "disabled"
    : now >= new Date(r.endsAt)
      ? "expired"
      : r.usageLimit !== null && r.usedCount >= r.usageLimit
        ? "used_up"
        : now < new Date(r.startsAt)
          ? "scheduled"
          : "active";
  return {
    id: r.id,
    code: r.code,
    kind: r.kind,
    percentOff: r.percentOff,
    amountOff: r.amountOff === null ? null : money(r.amountOff),
    maxDiscount: r.maxDiscountAmount === null ? null : money(r.maxDiscountAmount),
    minSpend: money(r.minSpendAmount),
    startsAt: new Date(r.startsAt).toISOString(),
    endsAt: new Date(r.endsAt).toISOString(),
    usageLimit: r.usageLimit,
    perUserLimit: r.perUserLimit,
    usedCount: r.usedCount,
    isActive: r.isActive,
    state,
    createdAt: new Date(r.createdAt).toISOString(),
    disabledReason: r.disabledReason,
  };
}

export async function listCoupons(ctx: SellerContext) {
  const items = await rows<Row>(sql`select ${COLUMNS} from coupons where store_id = ${ctx.storeId} order by created_at desc`);
  return { items: items.map((r) => toDto(r)) };
}

type Value = { kind: "percent" | "amount"; percentOff: number | null; amountOff: number | null; maxDiscountAmount: number | null };

/** The value fields must describe exactly one kind of discount. */
function checkValue(v: Value) {
  const ok =
    v.kind === "percent"
      ? v.percentOff !== null && v.amountOff === null
      : v.amountOff !== null && v.percentOff === null && v.maxDiscountAmount === null;
  if (!ok) throw new DomainError("invalid_value", 422);
}

export async function createCoupon(ctx: SellerContext, body: CreateCouponBody) {
  const code = normalizeCouponCode(body.code);
  if (!validCodeShape(code)) throw new DomainError("invalid_code", 422);
  const value: Value = {
    kind: body.kind,
    percentOff: body.kind === "percent" ? (body.percentOff ?? null) : null,
    amountOff: body.kind === "amount" ? (body.amountOff ?? null) : null,
    maxDiscountAmount: body.kind === "percent" ? (body.maxDiscountAmount ?? null) : null,
  };
  checkValue(value);
  if (new Date(body.endsAt) <= new Date(body.startsAt)) throw new DomainError("invalid_dates", 422);
  try {
    return await db.transaction(async (tx) => {
      const [row] = await rows<Row>(
        sql`insert into coupons (store_id, code, kind, percent_off, amount_off, max_discount_amount, min_spend_amount, starts_at, ends_at, usage_limit, per_user_limit)
            values (${ctx.storeId}, ${code}, ${value.kind}, ${value.percentOff}, ${value.amountOff}, ${value.maxDiscountAmount}, ${body.minSpendAmount},
              ${body.startsAt}::timestamptz, ${body.endsAt}::timestamptz, ${body.usageLimit}, ${body.perUserLimit})
            returning ${COLUMNS}`,
        tx,
      );
      await audit(tx, actor(ctx), "coupon.create", "coupon", row!.id, { code, ...value, minSpendAmount: body.minSpendAmount });
      return toDto(row!);
    });
  } catch (err) {
    if (isUniqueViolation(err, "coupons_store_code_uq")) throw new DomainError("code_taken", 409);
    throw err;
  }
}

export async function updateCoupon(ctx: SellerContext, id: string, body: UpdateCouponBody) {
  return db.transaction(async (tx) => {
    const [current] = await rows<Row>(sql`select ${COLUMNS} from coupons where id = ${id} and store_id = ${ctx.storeId} for update`, tx);
    if (!current) throw new DomainError("not_found", 404);
    // Switched off by an admin (ADR-053): the store cannot turn it back on
    if (current.disabledReason !== null && body.isActive) throw new DomainError("disabled_by_admin", 409);
    const touchesValue = ["kind", "percentOff", "amountOff", "maxDiscountAmount", "minSpendAmount"].some((k) => k in body);
    const everUsed = (await rows<{ n: number }>(sql`select count(*)::int as n from coupon_redemptions where coupon_id = ${id}`, tx))[0]!.n > 0;
    if (touchesValue && everUsed) throw new DomainError("coupon_in_use", 409);

    const kind = body.kind ?? current.kind;
    const value: Value = {
      kind,
      percentOff: kind === "percent" ? (body.percentOff !== undefined ? body.percentOff : current.percentOff) : null,
      amountOff: kind === "amount" ? (body.amountOff !== undefined ? body.amountOff : current.amountOff) : null,
      maxDiscountAmount: kind === "percent" ? (body.maxDiscountAmount !== undefined ? body.maxDiscountAmount : current.maxDiscountAmount) : null,
    };
    checkValue(value);
    const startsAt = body.startsAt ?? new Date(current.startsAt).toISOString();
    const endsAt = body.endsAt ?? new Date(current.endsAt).toISOString();
    if (new Date(endsAt) <= new Date(startsAt)) throw new DomainError("invalid_dates", 422);
    const usageLimit = body.usageLimit !== undefined ? body.usageLimit : current.usageLimit;
    if (usageLimit !== null && usageLimit < current.usedCount) throw new DomainError("below_used", 422);

    const [row] = await rows<Row>(
      sql`update coupons set kind = ${value.kind}, percent_off = ${value.percentOff}, amount_off = ${value.amountOff},
            max_discount_amount = ${value.maxDiscountAmount}, min_spend_amount = ${body.minSpendAmount ?? current.minSpendAmount},
            starts_at = ${startsAt}::timestamptz, ends_at = ${endsAt}::timestamptz, usage_limit = ${usageLimit},
            per_user_limit = ${body.perUserLimit ?? current.perUserLimit}, is_active = ${body.isActive ?? current.isActive}, updated_at = now()
          where id = ${id} returning ${COLUMNS}`,
      tx,
    );
    await audit(tx, actor(ctx), "coupon.update", "coupon", id, body as Record<string, unknown>);
    return toDto(row!);
  });
}

import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@repo/db";
import { MAX_ADDRESSES, type AddressDto, type AddressInput, type CreateAddressBody } from "@repo/contracts";
import { AREA_COLUMNS, AREA_JOINS, toGeoArea, type AreaRow } from "../geo/queries";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const rows = async <T>(executor: Pick<typeof db, "execute">, query: SQL) => (await executor.execute(query)) as unknown as T[];

export class AddressError extends Error {
  constructor(
    readonly code: "address_limit" | "unknown_subdistrict" | "postal_code_mismatch" | "not_found",
    readonly status: 404 | 409 | 422,
  ) {
    super(code);
  }
}

// ---- Profile ----

export async function getProfile(userId: string) {
  const [row] = await db.select().from(schema.userProfiles).where(eq(schema.userProfiles.userId, userId));
  return { phone: row?.phone ?? null, marketingOptIn: row?.marketingOptIn ?? false };
}

export async function upsertProfile(userId: string, changes: { phone?: string | null; marketingOptIn?: boolean }) {
  if (changes.phone === undefined && changes.marketingOptIn === undefined) return;
  await db
    .insert(schema.userProfiles)
    .values({ userId, ...changes })
    .onConflictDoUpdate({ target: schema.userProfiles.userId, set: { ...changes, updatedAt: new Date() } });
}

// ---- Addresses ----

type AddressRow = AreaRow & {
  id: string;
  label: string | null;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  isDefault: boolean;
  updatedAt: string | Date;
};

const toAddress = (r: AddressRow): AddressDto => ({
  id: r.id,
  label: r.label,
  recipientName: r.recipientName,
  phone: r.phone,
  line1: r.line1,
  line2: r.line2,
  area: toGeoArea(r),
  isDefault: r.isDefault,
  updatedAt: new Date(r.updatedAt).toISOString(),
});

const SELECT_ADDRESS = sql`
  select a.id, a.label, a.recipient_name as "recipientName", a.phone, a.line1, a.line2,
         a.is_default as "isDefault", a.updated_at as "updatedAt", ${AREA_COLUMNS}
  from addresses a join geo_subdistricts s on s.id = a.subdistrict_id ${AREA_JOINS}`;

/** The user's live addresses, default first, then most recently changed. */
export async function listAddresses(userId: string, executor: Pick<typeof db, "execute"> = db) {
  const found = await rows<AddressRow>(
    executor,
    sql`${SELECT_ADDRESS} where a.user_id = ${userId} and a.deleted_at is null order by a.is_default desc, a.updated_at desc`,
  );
  return found.map(toAddress);
}

async function getAddress(tx: Tx, userId: string, id: string) {
  const [row] = await rows<AddressRow>(
    tx,
    sql`${SELECT_ADDRESS} where a.id = ${id} and a.user_id = ${userId} and a.deleted_at is null`,
  );
  if (!row) throw new AddressError("not_found", 404);
  return toAddress(row);
}

/**
 * Address writes for one user run one at a time (transaction-scoped advisory lock),
 * so the 10-address limit and the single default hold under concurrent requests.
 */
async function withUserLock<T>(userId: string, fn: (tx: Tx) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`addresses:${userId}`}))`);
    return fn(tx);
  });
}

/** The postal code must belong to the chosen subdistrict. */
async function checkArea(tx: Tx, input: Pick<AddressInput, "subdistrictId" | "postalCode">) {
  const [area] = await tx
    .select({ postalCode: schema.geoSubdistricts.postalCode })
    .from(schema.geoSubdistricts)
    .where(eq(schema.geoSubdistricts.id, input.subdistrictId));
  if (!area) throw new AddressError("unknown_subdistrict", 422);
  if (area.postalCode !== input.postalCode) throw new AddressError("postal_code_mismatch", 422);
}

const live = (userId: string) => and(eq(schema.addresses.userId, userId), isNull(schema.addresses.deletedAt));
const clean = (input: AddressInput) => ({
  label: input.label?.trim() || null,
  recipientName: input.recipientName.trim(),
  phone: input.phone,
  line1: input.line1.trim(),
  line2: input.line2?.trim() || null,
  subdistrictId: input.subdistrictId,
  postalCode: input.postalCode,
});

async function clearDefault(tx: Tx, userId: string) {
  await tx.update(schema.addresses).set({ isDefault: false }).where(and(live(userId), eq(schema.addresses.isDefault, true)));
}

export function createAddress(userId: string, input: CreateAddressBody) {
  return withUserLock(userId, async (tx) => {
    await checkArea(tx, input);
    const [{ count }] = (await tx.select({ count: sql<number>`count(*)::int` }).from(schema.addresses).where(live(userId))) as [
      { count: number },
    ];
    if (count >= MAX_ADDRESSES) throw new AddressError("address_limit", 409);
    // The first address is always the default
    const isDefault = count === 0 || input.isDefault === true;
    if (isDefault) await clearDefault(tx, userId);
    const [row] = await tx
      .insert(schema.addresses)
      .values({ userId, ...clean(input), isDefault })
      .returning({ id: schema.addresses.id });
    return getAddress(tx, userId, row!.id);
  });
}

export function updateAddress(userId: string, id: string, input: AddressInput) {
  return withUserLock(userId, async (tx) => {
    await checkArea(tx, input);
    const updated = await tx
      .update(schema.addresses)
      .set(clean(input))
      .where(and(live(userId), eq(schema.addresses.id, id)))
      .returning({ id: schema.addresses.id });
    if (updated.length === 0) throw new AddressError("not_found", 404);
    return getAddress(tx, userId, id);
  });
}

export function setDefaultAddress(userId: string, id: string) {
  return withUserLock(userId, async (tx) => {
    await getAddress(tx, userId, id); // 404 for someone else's or a deleted address
    await clearDefault(tx, userId);
    await tx.update(schema.addresses).set({ isDefault: true }).where(and(live(userId), eq(schema.addresses.id, id)));
    return listAddresses(userId, tx);
  });
}

/** Soft delete. When the default goes, the most recently changed address takes over. */
export function deleteAddress(userId: string, id: string) {
  return withUserLock(userId, async (tx) => {
    const [gone] = await tx
      .update(schema.addresses)
      .set({ deletedAt: new Date(), isDefault: false })
      .where(and(live(userId), eq(schema.addresses.id, id)))
      .returning({ id: schema.addresses.id });
    if (!gone) throw new AddressError("not_found", 404);
    const [{ hasDefault }] = (await tx
      .select({ hasDefault: sql<boolean>`bool_or(${schema.addresses.isDefault})` })
      .from(schema.addresses)
      .where(live(userId))) as [{ hasDefault: boolean | null }];
    if (!hasDefault) {
      await tx.execute(sql`
        update addresses set is_default = true
        where id = (select id from addresses where user_id = ${userId} and deleted_at is null order by updated_at desc limit 1)`);
    }
    return listAddresses(userId, tx);
  });
}

/** One live address of the user, or null (deleted or someone else's). */
export async function findAddress(userId: string, id: string, executor: Pick<typeof db, "execute"> = db): Promise<AddressDto | null> {
  const [row] = await rows<AddressRow>(executor, sql`${SELECT_ADDRESS} where a.id = ${id} and a.user_id = ${userId} and a.deleted_at is null`);
  return row ? toAddress(row) : null;
}

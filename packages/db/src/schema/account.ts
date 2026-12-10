import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { timestamps } from "./columns";
import { geoSubdistricts } from "./geo";

/** Thai phone number written without spaces or dashes: 0 + 8 or 9 digits. */
export const PHONE_PATTERN = "^0[0-9]{8,9}$";

/** Account details that Better Auth does not own. One row per user, created on first write. */
export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    phone: text("phone"),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    ...timestamps,
  },
  (t) => [check("user_profiles_phone_chk", sql`${t.phone} is null or ${t.phone} ~ ${sql.raw(`'${PHONE_PATTERN}'`)}`)],
);

/**
 * Address book. Soft-deleted so orders (Phase 4) can still point at the address they
 * copied; orders keep their own snapshot, so later edits never change an order.
 */
export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label"),
    recipientName: text("recipient_name").notNull(),
    phone: text("phone").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    subdistrictId: integer("subdistrict_id")
      .notNull()
      .references(() => geoSubdistricts.id),
    postalCode: text("postal_code").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check("addresses_phone_chk", sql`${t.phone} ~ ${sql.raw(`'${PHONE_PATTERN}'`)}`),
    check("addresses_postal_chk", sql`${t.postalCode} ~ '^[0-9]{5}$'`),
    check("addresses_lengths_chk", sql`length(${t.recipientName}) between 1 and 100 and length(${t.line1}) between 1 and 200`),
    index("addresses_user_idx").on(t.userId).where(sql`${t.deletedAt} is null`),
    // At most one default address per user
    uniqueIndex("addresses_one_default_idx").on(t.userId).where(sql`${t.isDefault} and ${t.deletedAt} is null`),
  ],
);

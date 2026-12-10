import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text } from "drizzle-orm/pg-core";

/**
 * Thai administrative areas for the address book (packages/db/src/geo, imported by
 * `bun run db:seed`). Ids are the official DOPA codes, so they stay stable across imports.
 */
export const geoProvinces = pgTable("geo_provinces", {
  id: integer("id").primaryKey(),
  nameTh: text("name_th").notNull(),
  nameEn: text("name_en").notNull(),
});

export const geoDistricts = pgTable(
  "geo_districts",
  {
    id: integer("id").primaryKey(),
    provinceId: integer("province_id")
      .notNull()
      .references(() => geoProvinces.id),
    nameTh: text("name_th").notNull(),
    nameEn: text("name_en").notNull(),
    /** "อำเภอ"/"Amphoe", or "เขต"/"Khet" in Bangkok */
    prefixTh: text("prefix_th").notNull(),
    prefixEn: text("prefix_en").notNull(),
  },
  (t) => [index("geo_districts_province_idx").on(t.provinceId)],
);

export const geoSubdistricts = pgTable(
  "geo_subdistricts",
  {
    id: integer("id").primaryKey(),
    districtId: integer("district_id")
      .notNull()
      .references(() => geoDistricts.id),
    nameTh: text("name_th").notNull(),
    nameEn: text("name_en").notNull(),
    /** "ตำบล"/"Tambon", or "แขวง"/"Khwaeng" in Bangkok */
    prefixTh: text("prefix_th").notNull(),
    prefixEn: text("prefix_en").notNull(),
    postalCode: text("postal_code").notNull(),
    /** Lower-case names of the subdistrict, district and province (th + en) and the postal code. */
    searchText: text("search_text").notNull(),
  },
  (t) => [
    check("geo_subdistricts_postal_chk", sql`${t.postalCode} ~ '^[0-9]{5}$'`),
    index("geo_subdistricts_district_idx").on(t.districtId),
    index("geo_subdistricts_postal_idx").on(t.postalCode),
    index("geo_subdistricts_search_trgm_idx").using("gin", sql`${t.searchText} gin_trgm_ops`),
  ],
);

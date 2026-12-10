/**
 * Loads thai-geo.json into geo_* tables: `bun run db:seed:geo`. Upserts by official
 * code, so it is safe to re-run and safe in production (reference data, no user data).
 */
import { sql } from "drizzle-orm";
import type { db as Db } from "../index";
import { geoDistricts, geoProvinces, geoSubdistricts } from "../schema/geo";
import { normalizeSearch } from "../search";
import data from "./thai-geo.json";

type Province = [number, string, string];
type District = [number, number, string, string, string, string];
type Subdistrict = [number, number, string, string, string, string, string];

const BATCH = 1000;
const chunks = <T>(rows: T[]) => Array.from({ length: Math.ceil(rows.length / BATCH) }, (_, i) => rows.slice(i * BATCH, (i + 1) * BATCH));
const excluded = (...cols: string[]) => Object.fromEntries(cols.map((c) => [c, sql.raw(`excluded.${c.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)}`)]));

export async function importGeo(db: typeof Db) {
  const provinces = data.provinces as Province[];
  const districts = data.districts as District[];
  const subdistricts = data.subdistricts as Subdistrict[];
  const provinceById = new Map(provinces.map((p) => [p[0], p]));
  const districtById = new Map(districts.map((d) => [d[0], d]));

  await db.transaction(async (tx) => {
    await tx
      .insert(geoProvinces)
      .values(provinces.map(([id, nameTh, nameEn]) => ({ id, nameTh, nameEn })))
      .onConflictDoUpdate({ target: geoProvinces.id, set: excluded("nameTh", "nameEn") });

    await tx
      .insert(geoDistricts)
      .values(districts.map(([id, provinceId, nameTh, nameEn, prefixTh, prefixEn]) => ({ id, provinceId, nameTh, nameEn, prefixTh, prefixEn })))
      .onConflictDoUpdate({ target: geoDistricts.id, set: excluded("provinceId", "nameTh", "nameEn", "prefixTh", "prefixEn") });

    for (const batch of chunks(subdistricts)) {
      await tx
        .insert(geoSubdistricts)
        .values(
          batch.map(([id, districtId, nameTh, nameEn, prefixTh, prefixEn, postalCode]) => {
            const d = districtById.get(districtId)!;
            const p = provinceById.get(d[1])!;
            const searchText = normalizeSearch([nameTh, nameEn, d[2], d[3], p[1], p[2], postalCode].join(" | "));
            return { id, districtId, nameTh, nameEn, prefixTh, prefixEn, postalCode, searchText };
          }),
        )
        .onConflictDoUpdate({
          target: geoSubdistricts.id,
          set: excluded("districtId", "nameTh", "nameEn", "prefixTh", "prefixEn", "postalCode", "searchText"),
        });
    }
  });
  return { provinces: provinces.length, districts: districts.length, subdistricts: subdistricts.length };
}

if (import.meta.main) {
  const { client, db } = await import("../index");
  console.log("Geo", JSON.stringify(await importGeo(db)));
  await client.end();
}

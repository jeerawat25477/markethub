import { sql, type SQL } from "drizzle-orm";
import { db } from "@repo/db";
import { escapeLike, normalizeSearch } from "@repo/db/search";
import { GEO_SEARCH_LIMIT, type GeoArea } from "@repo/contracts";

const rows = async <T>(query: SQL) => (await db.execute(query)) as unknown as T[];

/** Columns that make up a GeoArea; join geo_subdistricts as s, geo_districts as d, geo_provinces as p. */
export const AREA_COLUMNS = sql`
  s.id as "subdistrictId", s.postal_code as "postalCode",
  s.name_th as "sNameTh", s.name_en as "sNameEn", s.prefix_th as "sPrefixTh", s.prefix_en as "sPrefixEn",
  d.name_th as "dNameTh", d.name_en as "dNameEn", d.prefix_th as "dPrefixTh", d.prefix_en as "dPrefixEn",
  p.name_th as "pNameTh", p.name_en as "pNameEn"`;
export const AREA_JOINS = sql`join geo_districts d on d.id = s.district_id join geo_provinces p on p.id = d.province_id`;

export type AreaRow = {
  subdistrictId: number;
  postalCode: string;
  sNameTh: string;
  sNameEn: string;
  sPrefixTh: string;
  sPrefixEn: string;
  dNameTh: string;
  dNameEn: string;
  dPrefixTh: string;
  dPrefixEn: string;
  pNameTh: string;
  pNameEn: string;
};

export const toGeoArea = (r: AreaRow): GeoArea => ({
  subdistrictId: r.subdistrictId,
  postalCode: r.postalCode,
  subdistrict: { th: r.sNameTh, en: r.sNameEn },
  subdistrictPrefix: { th: r.sPrefixTh, en: r.sPrefixEn },
  district: { th: r.dNameTh, en: r.dNameEn },
  districtPrefix: { th: r.dPrefixTh, en: r.dPrefixEn },
  province: { th: r.pNameTh, en: r.pNameEn },
});

/**
 * Finds subdistricts by any mix of subdistrict, district or province names (Thai or
 * English) and postal code. Every word must match. Exact postal codes and names that
 * start with the first word rank first.
 */
export async function searchAreas(input: string): Promise<GeoArea[]> {
  const terms = normalizeSearch(input).split(" ").filter(Boolean).slice(0, 5);
  if (terms.length === 0) return [];
  const where = sql.join(
    terms.map((t) => sql`s.search_text ilike ${`%${escapeLike(t)}%`}`),
    sql` and `,
  );
  const first = escapeLike(terms[0]!);
  const rank: SQL = sql`case
    when s.postal_code = ${terms[0]} then 0
    when lower(s.name_th) like ${`${first}%`} or lower(s.name_en) like ${`${first}%`} then 1
    when lower(d.name_th) like ${`${first}%`} or lower(d.name_en) like ${`${first}%`} then 2
    else 3 end`;
  const found = await rows<AreaRow>(sql`
    select ${AREA_COLUMNS} from geo_subdistricts s ${AREA_JOINS}
    where ${where}
    order by ${rank}, p.name_th, d.name_th, s.name_th
    limit ${GEO_SEARCH_LIMIT}`);
  return found.map(toGeoArea);
}

export async function areaById(id: number): Promise<GeoArea | null> {
  const [row] = await rows<AreaRow>(sql`select ${AREA_COLUMNS} from geo_subdistricts s ${AREA_JOINS} where s.id = ${id}`);
  return row ? toGeoArea(row) : null;
}

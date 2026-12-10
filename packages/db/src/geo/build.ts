/**
 * Rebuilds thai-geo.json from a download of kongvut/thai-province-data (v3 `formats/json`).
 * Usage: bun packages/db/src/geo/build.ts <dir with provinces/districts/sub_districts.json> <commit sha>
 * Keeps only live rows (deleted_at null) and the columns the address book needs.
 */
import { join } from "node:path";

type Named = { th: string; en: string };
type Row = { id: number; name: Named; prefix: Named | null; deleted_at: string | null };

const [dir, commit] = process.argv.slice(2);
if (!dir || !commit) throw new Error("usage: build.ts <raw dir> <commit sha>");

const read = async <T>(file: string) => (await Bun.file(join(dir, file)).json()) as T[];
const live = <T extends Row>(rows: T[]) => rows.filter((r) => !r.deleted_at);

const provinces = live(await read<Row>("provinces.json"));
const districts = live(await read<Row & { province_id: number }>("districts.json"));
const subdistricts = live(await read<Row & { district_id: number; zip_code: number }>("sub_districts.json"));

const out = {
  source: "https://github.com/kongvut/thai-province-data (formats/json, MIT) · data: DOPA and Thailand Post",
  commit,
  provinces: provinces.map((p) => [p.id, p.name.th, p.name.en]),
  districts: districts.map((d) => [d.id, d.province_id, d.name.th, d.name.en, d.prefix?.th ?? "", d.prefix?.en ?? ""]),
  subdistricts: subdistricts.map((s) => [
    s.id,
    s.district_id,
    s.name.th,
    s.name.en,
    s.prefix?.th ?? "",
    s.prefix?.en ?? "",
    String(s.zip_code).padStart(5, "0"),
  ]),
};
await Bun.write(new URL("./thai-geo.json", import.meta.url), JSON.stringify(out));
console.log({ provinces: out.provinces.length, districts: out.districts.length, subdistricts: out.subdistricts.length });

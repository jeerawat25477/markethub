# Thai administrative areas

`thai-geo.json` holds the provinces, districts and subdistricts (with postal codes) that the
address book picks from. `import.ts` loads it into the `geo_*` tables (`bun run db:seed:geo`,
also run by `bun run db:seed`).

- **Source:** [kongvut/thai-province-data](https://github.com/kongvut/thai-province-data),
  `formats/json` (schema v3), commit recorded in the file's `commit` field.
- **Underlying data:** กรมการปกครอง (DOPA) and ไปรษณีย์ไทย (Thailand Post); public registry facts.
- **License:** the repository's schema and exports are MIT, see `LICENSE-thai-province-data`.
  Keep that file and this credit when copying the data.

## Updating
1. Download `provinces.json`, `districts.json` and `sub_districts.json` from `formats/json` into an empty folder.
2. `bun packages/db/src/geo/build.ts <folder> <commit sha>`, which keeps live rows and the columns we use.
3. `bun run db:seed:geo`. Ids are the official codes, so addresses keep pointing at the same place.

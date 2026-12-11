/**
 * Loads Thai provinces, districts and subdistricts (reference data, safe to re-run):
 * `bun dist/ops/seed-geo.js` in the api container after the first migrate.
 */
import { client, db } from "@repo/db";
import { importGeo } from "@repo/db/geo";

console.log("Geo", JSON.stringify(await importGeo(db)));
await client.end();

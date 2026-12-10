import { Elysia } from "elysia";
import { GeoSearchQuery, GeoSearchResponse } from "@repo/contracts";
import { searchAreas } from "./queries";

/** Public lookup of Thai subdistricts for address forms. Reference data, so cacheable. */
export const geoRoutes = new Elysia({ prefix: "/api/geo" }).get(
  "/search",
  async ({ query, set }) => {
    set.headers["cache-control"] = "public, max-age=3600";
    return searchAreas(query.q);
  },
  { query: GeoSearchQuery, response: { 200: GeoSearchResponse } },
);

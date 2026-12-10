import { Elysia } from "elysia";
import { env } from "./env";
import { authPlugin } from "./lib/session";
import { systemRoutes } from "./modules/system/routes";
import { uploadRoutes } from "./modules/uploads/routes";

// Every route lives under /api: in the browser the API shares the site's origin
// (Next rewrites /api/* here), so cookies need no CORS.
const app = new Elysia()
  .use(authPlugin)
  .use(systemRoutes)
  .use(uploadRoutes)
  .listen(env.PORT);

console.log(`API running at http://${app.server?.hostname}:${app.server?.port}`);

export type App = typeof app;

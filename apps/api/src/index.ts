import { app } from "./app";
import { env } from "./env";

app.listen(env.PORT);
console.log(`API running at http://${app.server?.hostname}:${app.server?.port}`);

export type { App } from "./app";

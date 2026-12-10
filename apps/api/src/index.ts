import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { env } from "./env";
import { auth } from "./lib/auth";
import { productRoutes } from "./routes/products";

const app = new Elysia()
  .use(
    cors({
      origin: env.webOrigin,
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    }),
  )
  // Better Auth handles everything under /api/auth/*
  .mount(auth.handler)
  .get("/health", () => ({ status: "ok" }))
  .use(productRoutes)
  .listen(env.port);

console.log(`API running at http://${app.server?.hostname}:${app.server?.port}`);

export type App = typeof app;

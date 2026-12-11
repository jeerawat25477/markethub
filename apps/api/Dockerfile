# Builds apps/api or apps/worker (both are Bun bundles). Usage:
#   docker build -f apps/api/Dockerfile --build-arg APP=api .
FROM oven/bun:1.4.3-alpine AS deps
WORKDIR /repo
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/auth/package.json packages/auth/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY packages/queue/package.json packages/queue/
COPY packages/storage/package.json packages/storage/
COPY packages/ui/package.json packages/ui/
RUN bun install --frozen-lockfile --ignore-scripts

FROM deps AS build
ARG APP=api
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/${APP} apps/${APP}
RUN cd apps/${APP} && bun run build

FROM oven/bun:1.4.3-alpine AS runner
ARG APP=api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /repo/apps/${APP}/dist ./dist
# The api image also migrates (dist/ops/migrate.js, ADR-058); the SQL files ship next to it
COPY --from=build /repo/packages/db/drizzle ./drizzle
# The worker keeps sharp (native image library) out of its bundle: install it for this platform
RUN if [ "$APP" = "worker" ]; then echo '{"dependencies":{"sharp":"0.35.6"}}' > package.json && bun install --production && rm -rf /root/.bun/install/cache; fi
USER bun
CMD ["bun", "dist/index.js"]

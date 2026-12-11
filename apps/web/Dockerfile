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
RUN bun install --frozen-lockfile

FROM deps AS build
# Rewrites (/api/* -> Elysia) and security headers (CSP origins, HSTS) are fixed at build time
ARG API_INTERNAL_URL=http://api:4000
ARG APP_URL=http://localhost:3000
ARG STORAGE_PUBLIC_URL=
ARG STORAGE_PUBLIC_ENDPOINT=
# R2: the browser uploads straight to STORAGE_ENDPOINT when there is no public endpoint
ARG STORAGE_ENDPOINT=
ENV API_INTERNAL_URL=$API_INTERNAL_URL APP_URL=$APP_URL STORAGE_PUBLIC_URL=$STORAGE_PUBLIC_URL \
    STORAGE_PUBLIC_ENDPOINT=$STORAGE_PUBLIC_ENDPOINT STORAGE_ENDPOINT=$STORAGE_ENDPOINT NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN cd apps/web && bun run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

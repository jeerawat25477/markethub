import { defineConfig, devices } from "@playwright/test";

const ROOT = "../..";
// Point at another server (a production build, Docker) with E2E_BASE_URL; then no dev servers are started
const external = process.env.E2E_BASE_URL;

/**
 * E2E runs against real services: start them with `bun run infra:up` first.
 * Dev servers already running are reused; otherwise Playwright starts them.
 */
export default defineConfig({
  testDir: "./e2e",
  globalTeardown: "./e2e/global-teardown.ts",
  fullyParallel: true,
  // `next dev` compiles each route on first hit and stalls under many parallel browsers
  workers: external ? undefined : 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  // Dev servers compile routes on first hit; give assertions room for that
  expect: { timeout: 10_000 },
  use: {
    baseURL: external ?? "http://localhost:3000",
    locale: "th-TH",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: external
    ? []
    : [
        { command: "bun run dev:api", cwd: ROOT, url: "http://localhost:4000/api/health", reuseExistingServer: true, timeout: 60_000 },
        { command: "bun run dev:worker", cwd: ROOT, url: "http://localhost:4001/health", reuseExistingServer: true, timeout: 60_000 },
        { command: "bun run dev:web", cwd: ROOT, url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
      ],
});

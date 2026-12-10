import { defineConfig, devices } from "@playwright/test";

const ROOT = "../..";

/**
 * E2E runs against real services: start them with `bun run infra:up` first.
 * Dev servers already running are reused; otherwise Playwright starts them.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:3000",
    locale: "th-TH",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    { command: "bun run dev:api", cwd: ROOT, url: "http://localhost:4000/api/health", reuseExistingServer: true, timeout: 60_000 },
    { command: "bun run dev:worker", cwd: ROOT, url: "http://localhost:4001/health", reuseExistingServer: true, timeout: 60_000 },
    { command: "bun run dev:web", cwd: ROOT, url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
  ],
});

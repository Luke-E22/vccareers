import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3401);
// CI installs Playwright Chromium; locally the installed Google Chrome is used so no browser download is needed.
const channel = process.env.CI ? undefined : "chrome";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
  ],
  webServer: {
    // E2E_DEV=1 runs against next dev (no build needed); otherwise the production build.
    command: process.env.E2E_DEV ? `npx next dev --port ${PORT}` : `npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    // The dashboard and admin specs run on the read-only demo; a production-mode server needs the flag.
    // SEARCH_INDEXING is not set here on purpose: it is a build-time switch (robots.txt is
    // prerendered, next.config.ts headers are fixed by `next build`), so setting it for `next start`
    // would change nothing. e2e/platform.spec.ts expects the mode of this run's own environment;
    // CI sets SEARCH_INDEXING=on for the build and the run.
    env: { VCC_DEMO_MODE: "1" },
    timeout: 120_000,
  },
});

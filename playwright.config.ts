import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", storageState: "playwright/.auth/guest.json" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Fresh throwaway database, mock model, and immediate first reviews so the review UI is testable.
    command: `node -e "require('fs').rmSync('data/e2e',{recursive:true,force:true})" && next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PGLITE_DIR: "./data/e2e",
      LLM_PROVIDER: "mock",
      FIRST_REVIEW_DELAY_HOURS: "0",
      BETTER_AUTH_SECRET: "e2e-secret-at-least-32-characters-long!!",
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      AUTH_RATE_LIMIT: "off",
    },
  },
});

import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3200);
/** Some containers ship Chromium in a fixed place instead of Playwright's own cache. */
const installed = "/opt/pw-browsers/chromium";
const launchOptions = {
  ...(existsSync(installed) && { executablePath: installed }),
  // Without a UTF-8 locale Chromium cannot name a download "Şehir.csv" and calls it "download".
  env: { ...(process.env as Record<string, string>), LANG: process.env.LANG || "C.UTF-8" },
};

/** Runs against the production build, because that is what the security headers have to hold up in. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, locale: "tr-TR", trace: "on-first-retry", launchOptions },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 860 } }, testIgnore: /mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"], locale: "tr-TR" }, testMatch: /mobile/ },
  ],
  webServer: [
    { command: `npm run start -- -p ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: !process.env.CI, env: { ANTHROPIC_API_KEY: "" } },
    // The same build with Claude switched on. The browser's requests to it are answered by the tests.
    { command: `npm run start -- -p ${PORT + 1}`, url: `http://localhost:${PORT + 1}`, reuseExistingServer: !process.env.CI, env: { ANTHROPIC_API_KEY: "not-a-real-key" } },
  ],
});

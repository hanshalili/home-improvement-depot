import { existsSync } from "node:fs";
import { defineConfig, devices, firefox, webkit } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const isolated = process.env.E2E_ISOLATED === "true";
// Every test runs in Chrome. What browsers do differently is also checked in Safari's engine and in Firefox, on a computer that has them: npx playwright install webkit firefox
const EVERY_BROWSER = /(every-browser|page-top|countertops)\.spec\.ts/;
const others = [
  { name: "safari", browser: webkit, use: devices["iPhone 13"] },
  { name: "firefox", browser: firefox, use: devices["Desktop Firefox"] },
].filter(({ browser }) => existsSync(browser.executablePath())).map(({ name, use }) => ({ name, use, testMatch: EVERY_BROWSER }));

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
    ...others,
  ],
  webServer: process.env.E2E_EXTERNAL === "true" ? undefined : {
    command: isolated ? "npm run start" : "npm run dev",
    url: baseURL,
    reuseExistingServer: !isolated,
    timeout: 120000,
  },
});

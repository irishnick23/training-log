import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  workers: 2,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:4191/training-log/",
    viewport: { width: 375, height: 812 },
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "node scripts/serve.mjs",
    url: "http://127.0.0.1:4191/training-log/",
    reuseExistingServer: !process.env.CI,
  },
});

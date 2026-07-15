import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure"
  },
  webServer: {
    command: "pnpm dev --host 127.0.0.1 --port 5173",
    port: 5173,
    timeout: 120_000,
    reuseExistingServer: true
  }
});

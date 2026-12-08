import { defineConfig, devices } from "@playwright/test";
import { origenSmoke } from "./scripts/e2e/destino-smoke";

export default defineConfig({
  testDir: "tests/smoke",
  timeout: 110_000,
  globalTimeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: origenSmoke(process.env.SMOKE_URL),
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});

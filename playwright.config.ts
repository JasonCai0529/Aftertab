import { defineConfig, devices } from "@playwright/test";

const PORT = 5174;

// Locally this drives the Chrome you already have installed; CI installs Playwright's Chromium.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chrome",
      use: { ...devices["Desktop Chrome"], channel: process.env.CI ? undefined : "chrome" },
    },
  ],
  // A production build pointed at the emulators: closer to what people get than the dev server.
  webServer: {
    command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort --host 127.0.0.1`,
    // No API key: the tests stand in for Claude, and must never call it for real.
    env: { VITE_USE_EMULATORS: "true", ANTHROPIC_API_KEY: "" },
    timeout: 120_000,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
  },
});

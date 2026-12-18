import { defineConfig, devices } from "@playwright/test";

// End-to-end flows from spec §18, against the real host and the five mock
// apps on their own origins. Audio uses each engine's fake microphone.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  webServer: [
    {
      command: "npx tsx mocks/run.ts",
      url: "http://localhost:4006/.well-known/mcp/server-card.json",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npx tsx examples/run-all.ts",
      url: "http://localhost:5104/.well-known/agent-card.json",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npx next dev --turbopack --port 3000",
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Set PW_CHROME_CHANNEL=chrome to use the installed Google Chrome instead of Playwright's Chromium.
        ...(process.env.PW_CHROME_CHANNEL
          ? { channel: process.env.PW_CHROME_CHANNEL }
          : {}),
        permissions: ["microphone"],
        launchOptions: {
          args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
          ],
        },
      },
    },
    {
      name: "firefox",
      use: {
        ...devices["Desktop Firefox"],
        launchOptions: {
          firefoxUserPrefs: {
            "media.navigator.streams.fake": true,
            "media.navigator.permission.disabled": true,
          },
        },
      },
    },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});

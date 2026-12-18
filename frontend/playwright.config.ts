import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "../tests/e2e",
  workers: 2,
  timeout: 20000,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:5182",
    trace: "retain-on-failure",
  },
  webServer: [5182, 5183].map((port, i) => ({
    command: "npm run dev -- --host 127.0.0.1 --strictPort --port " + port,
    env: {
      VITE_MODE: i ? "live" : "demo",
      VITE_API_BASE_URL: "https://mock.invalid",
    },
    url: "http://127.0.0.1:" + port,
    reuseExistingServer: false,
  })),
});

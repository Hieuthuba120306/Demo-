import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "server/test/browser",
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:4181",
    launchOptions: {
      executablePath: process.env.CHROME_PATH || "/opt/google/chrome/chrome",
      args: ["--no-sandbox", "--disable-gpu", "--renderer-process-limit=1"],
    },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node --env-file=.env server/test/browser-server.js",
    url: "http://127.0.0.1:4181/api/v1/ready",
    reuseExistingServer: false,
    timeout: 30000,
  },
});

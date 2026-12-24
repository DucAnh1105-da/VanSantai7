import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    browserName: "chromium",
    headless: true,
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--enable-unsafe-swiftshader"] },
  },
  timeout: 60_000,
  webServer: [
    {
      command: "npm run dev -w @vansantai/server",
      url: "http://127.0.0.1:3001/health",
      env: { PORT: "3001", WEB_ORIGIN: "http://127.0.0.1:5173" },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: "npm run dev -w @vansantai/web -- --host 127.0.0.1",
      url: "http://127.0.0.1:5173",
      env: { VITE_SERVER_URL: "http://127.0.0.1:3001" },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});

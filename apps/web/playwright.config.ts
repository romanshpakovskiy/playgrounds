import { defineConfig } from "@playwright/test";

/** Порт сервера приложения: локально так запускают второй экземпляр, например на 3100. */
const port = process.env.PORT ?? "3000";
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // В CI — сводка в Pull Request и HTML-отчёт; локально — строки прямо в терминале.
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    // В CI проверяется production server; локально Playwright переиспользует уже
    // запущенный `pnpm dev`, а без него поднимает dev-сервер сам.
    command: process.env.CI ? "pnpm build && pnpm start" : `pnpm dev --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

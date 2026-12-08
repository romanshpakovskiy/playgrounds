import { defineConfig } from "@playwright/test";

import { ADMIN_EMAIL, ADMIN_PASSWORD_HASH } from "./e2e/support/admin";
import { PROPOSAL_RATE_LIMIT_SECRET } from "./e2e/support/proposals";

/** Порт сервера приложения: локально так запускают второй экземпляр, например на 3100. */
const port = process.env.PORT ?? "3000";
const baseURL = `http://127.0.0.1:${port}`;

/**
 * Тестовые ADMIN_* передаются серверу через webServer.env. Значения из окружения
 * сохраняются, чтобы не потерять DATABASE_URL и другие настройки.
 */
const serverEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (value !== undefined) {
    serverEnv[key] = value;
  }
}
serverEnv.ADMIN_EMAIL = ADMIN_EMAIL;
serverEnv.ADMIN_PASSWORD_HASH = ADMIN_PASSWORD_HASH;
// В CI сервер production, но e2e ходит по HTTP на loopback: Secure-cookie не нужна.
serverEnv.ADMIN_COOKIE_SECURE = "0";
// Тестовый секрет лимита заявок: тот же принцип, что и у тестовых ADMIN_*.
serverEnv.PROPOSAL_RATE_LIMIT_SECRET = PROPOSAL_RATE_LIMIT_SECRET;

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
    env: serverEnv,
  },
});


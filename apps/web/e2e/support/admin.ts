/**
 * Детерминированные учётные данные для e2e. Это тестовые значения, а не production-секреты:
 * Playwright передаёт их серверу через `webServer.env` (см. playwright.config.ts).
 */
export const ADMIN_EMAIL = "admin@example.com";
export const ADMIN_PASSWORD = "admin-e2e-password";
export const ADMIN_PASSWORD_HASH =
  "scrypt:32768:8:1:MNb5b3U1SQOYh5WwTAFIIg:guMHMP49FOxWJ4am0OHwMLrWBXhFJg919MPMIWDnEQCWgfzHFw5tuDEwCUfbDm5h5Dqo0JRLrH--WzNvL4Vdig";

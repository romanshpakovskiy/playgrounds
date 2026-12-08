/**
 * Детерминированные значения для e2e, связанные с заявками. Передаются серверу через
 * `webServer.env` в `playwright.config.ts`, как тестовые `ADMIN_*`: production-секреты
 * в тестах не используются.
 */
export const PROPOSAL_RATE_LIMIT_SECRET = "e2e-proposal-rate-limit-secret";

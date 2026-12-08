import { createHmac } from "node:crypto";

import { consumeProposalRateLimit, getDb, type QueryExecutor } from "@playgrounds/db";
import { PROPOSAL_RULES } from "@playgrounds/shared";

import { clientIp } from "../request";

/**
 * Секрет лимита заявок в development/test, когда переменная не задана: локальная форма
 * и e2e работают без настройки (ADR 0008). В production его место занимает обязательная
 * переменная — фиксированного секрета там быть не должно.
 */
const DEVELOPMENT_SECRET = "playgrounds-development-proposal-rate-limit";

/**
 * Секрет ключа лимита заявок: отдельный от входа администратора, публичная форма от
 * его настройки не зависит. Читается лениво и без кеша, как ADMIN_* в ADR 0007.
 * null — в production переменной нет: заявки не принимаются (fail closed).
 */
export const readProposalRateLimitSecret = (): string | null => {
  const secret = process.env.PROPOSAL_RATE_LIMIT_SECRET;
  if (secret !== undefined && secret.length > 0) {
    return secret;
  }
  return process.env.NODE_ENV === "production" ? null : DEVELOPMENT_SECRET;
};

/** Ключ лимита — HMAC(секрет, IP): по ключу нельзя восстановить адрес посетителя. */
export const proposalKey = (request: Request, secret: string): string =>
  createHmac("sha256", secret).update(clientIp(request)).digest("base64url");

export type ProposalRateLimitResult =
  | { status: "allowed" }
  | { status: "limited"; retryAfterSeconds: number }
  | { status: "unavailable" };

export type ProposalRateLimiter = (request: Request) => Promise<ProposalRateLimitResult>;

export type ProposalRateLimiterOptions = {
  /** Внедряемые часы: тесты не ждут настоящий час. */
  now?: () => Date;
  /** База durable-счётчика; по умолчанию — общая база приложения. */
  executor?: () => QueryExecutor;
  /** Секрет по умолчанию читается из env при каждом запросе. */
  secret?: () => string | null;
  rules?: typeof PROPOSAL_RULES;
};

/**
 * Durable-лимит заявок: счётчик живёт в Postgres, поэтому инстансы serverless делят его
 * (ADR 0008). Ошибка базы не открывает форму настежь: заявка не принимается вовсе.
 */
export const createProposalRateLimiter = ({
  now = () => new Date(),
  executor = getDb,
  secret = readProposalRateLimitSecret,
  rules = PROPOSAL_RULES,
}: ProposalRateLimiterOptions = {}): ProposalRateLimiter => {
  return async (request: Request): Promise<ProposalRateLimitResult> => {
    const keySecret = secret();
    if (keySecret === null) {
      return { status: "unavailable" };
    }
    try {
      const decision = await consumeProposalRateLimit(executor(), {
        key: proposalKey(request, keySecret),
        now: now(),
        limit: rules.maxPerWindow,
        windowMs: rules.windowMs,
      });
      return decision.allowed
        ? { status: "allowed" }
        : { status: "limited", retryAfterSeconds: decision.retryAfterSeconds };
    } catch {
      // В тексте ошибки может быть адрес базы — наружу отдаётся только статус.
      return { status: "unavailable" };
    }
  };
};

import { createHmac, hkdfSync } from "node:crypto";

/**
 * Лимит неудачных попыток входа (ADR 0007): in-memory Map на инстанс, ключ — HMAC(секрет, IP).
 * IP в открытом виде не хранится и не логируется. Durable-хранилище — задача TASK-43.
 */
export type RateLimitDecision = {
  allowed: boolean;
  /** Сколько секунд ждать до следующей попытки; 0, когда попытка разрешена. */
  retryAfterSeconds: number;
};

export type LoginRateLimiter = {
  check(key: string): RateLimitDecision;
  registerFailure(key: string): void;
  reset(key: string): void;
};

export type LoginRateLimiterOptions = {
  maxAttempts: number;
  windowMs: number;
  /** Внедряемые часы: тесты не ждут настоящие 15 минут. */
  now?: (() => number) | undefined;
};

type Entry = {
  count: number;
  resetAt: number;
};

export const createLoginRateLimiter = ({
  maxAttempts,
  windowMs,
  now = Date.now,
}: LoginRateLimiterOptions): LoginRateLimiter => {
  const entries = new Map<string, Entry>();

  // Ленивая очистка: просроченные счётчики не копятся в памяти.
  const prune = (at: number) => {
    for (const [key, entry] of entries) {
      if (entry.resetAt <= at) {
        entries.delete(key);
      }
    }
  };

  return {
    check(key) {
      const at = now();
      prune(at);
      const entry = entries.get(key);
      if (!entry) {
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (entry.count < maxAttempts) {
        return { allowed: true, retryAfterSeconds: 0 };
      }
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - at) / 1000)),
      };
    },

    registerFailure(key) {
      const at = now();
      prune(at);
      const entry = entries.get(key);
      if (!entry) {
        entries.set(key, { count: 1, resetAt: at + windowMs });
        return;
      }
      entry.count += 1;
    },

    reset(key) {
      entries.delete(key);
    },
  };
};

const RATE_LIMIT_LABEL = "rate-limit-v1";

const rateLimitSecret = (passwordHash: string): Buffer =>
  Buffer.from(hkdfSync("sha256", passwordHash, Buffer.alloc(0), RATE_LIMIT_LABEL, 32));

const firstValue = (header: string | null): string | null => {
  const value = header?.split(",")[0]?.trim();
  return value !== undefined && value.length > 0 ? value : null;
};

/** Последнее значение x-forwarded-for добавляет ближайший доверенный прокси. */
const lastValue = (header: string | null): string | null => {
  if (header === null) {
    return null;
  }
  const values = header
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return values.length > 0 ? (values[values.length - 1] ?? null) : null;
};

/** IP посетителя: x-real-ip, затем последний x-forwarded-for, иначе общий ключ unknown. */
export const clientIp = (request: Request): string =>
  firstValue(request.headers.get("x-real-ip")) ??
  lastValue(request.headers.get("x-forwarded-for")) ??
  "unknown";

/** Ключ лимита — HMAC(секрет, IP): по карте нельзя восстановить адрес посетителя. */
export const loginKey = (request: Request, passwordHash: string): string =>
  createHmac("sha256", rateLimitSecret(passwordHash)).update(clientIp(request)).digest("base64url");

/**
 * Вежливый лимит запросов геокодера (ADR 0013 §2): in-memory Map на инстанс,
 * фиксированное окно. Это не защита данных, а вежливость к общему инстансу
 * Nominatim — durable-таблицы не заводим. Ключ — адрес посетителя, но он живёт
 * только в памяти окна: ни в базу, ни в логи (заявление политики «IP не
 * сохраняется» остаётся честным).
 */

export type GeocodeLimitDecision = {
  allowed: boolean;
  /** Сколько секунд ждать до конца окна; 0, когда запрос разрешён. */
  retryAfterSeconds: number;
};

export type GeocodeRateLimiterOptions = {
  max: number;
  windowMs: number;
  /** Внедряемые часы: тесты не ждут настоящую минуту. */
  now?: (() => number) | undefined;
};

export type GeocodeRateLimiter = {
  /** Считает запрос сразу: лимитер не различает «проверить» и «потратить». */
  take(key: string): GeocodeLimitDecision;
};

export const createGeocodeRateLimiter = ({
  max,
  windowMs,
  now = Date.now,
}: GeocodeRateLimiterOptions): GeocodeRateLimiter => {
  const entries = new Map<string, { count: number; resetAt: number }>();

  // Ленивая очистка: просроченные счётчики не копятся в памяти.
  const prune = (at: number) => {
    for (const [key, entry] of entries) {
      if (entry.resetAt <= at) {
        entries.delete(key);
      }
    }
  };

  return {
    take(key) {
      const at = now();
      prune(at);
      const entry = entries.get(key);
      if (!entry) {
        entries.set(key, { count: 1, resetAt: at + windowMs });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (entry.count < max) {
        entry.count += 1;
        return { allowed: true, retryAfterSeconds: 0 };
      }
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - at) / 1000)),
      };
    },
  };
};

import { sql } from "drizzle-orm";
import { z } from "zod";

import type { QueryExecutor } from "../connection";

/**
 * Durable-счётчик заявок с одного адреса (ADR 0008). In-memory лимитер на serverless
 * не даёт общего лимита, поэтому окно живёт в Postgres, а ключ — HMAC от IP: сам
 * адрес в базе не хранится и не логируется.
 */
export type ProposalRateLimitDecision = {
  allowed: boolean;
  /** Сколько секунд ждать до конца окна; 0, когда заявка разрешена. */
  retryAfterSeconds: number;
};

const inputSchema = z
  .object({
    /** HMAC-ключ адреса: не IP, а его свёртка с секретом. */
    key: z.string().min(1).max(512),
    /** Внедряемые часы: тесты не ждут настоящий час. */
    now: z.date(),
    limit: z.number().int().positive(),
    windowMs: z.number().int().positive(),
  })
  .strict();

export type ConsumeProposalRateLimitInput = z.input<typeof inputSchema>;

const rowSchema = z
  .object({
    count: z.coerce.number().int(),
    windowStartedAt: z.coerce.date(),
  })
  .strict();

/**
 * Списание одной заявки из лимита: проверка и запись — один атомарный
 * `INSERT ... ON CONFLICT DO UPDATE`. Первый запрос в окне создаёт строку,
 * последующие увеличивают счётчик; просроченное окно сбрасывается. Конкурирующие
 * инстансы сериализуются блокировкой строки, поэтому лишняя заявка не проскочит.
 */
export const consumeProposalRateLimit = async (
  executor: QueryExecutor,
  input: ConsumeProposalRateLimitInput,
): Promise<ProposalRateLimitDecision> => {
  const { key, now, limit, windowMs } = inputSchema.parse(input);
  // Дата уходит строкой ISO: так драйвер не гадает о типе параметра, Postgres приводит сам.
  const at = now.toISOString();

  // Ленивая очистка: просроченные окна не копятся, отдельный cron не нужен.
  await executor.execute(sql`
    DELETE FROM proposal_rate_limits
    WHERE window_started_at + ${windowMs} * interval '1 millisecond' <= ${at}::timestamptz
  `);

  const rows = (await executor.execute(sql`
    INSERT INTO proposal_rate_limits (key, window_started_at, count)
    VALUES (${key}, ${at}::timestamptz, 1)
    ON CONFLICT (key) DO UPDATE SET
      window_started_at = CASE
        WHEN proposal_rate_limits.window_started_at
          + ${windowMs} * interval '1 millisecond' <= ${at}::timestamptz
        THEN EXCLUDED.window_started_at
        ELSE proposal_rate_limits.window_started_at
      END,
      count = CASE
        WHEN proposal_rate_limits.window_started_at
          + ${windowMs} * interval '1 millisecond' <= ${at}::timestamptz
        THEN 1
        ELSE proposal_rate_limits.count + 1
      END
    RETURNING count, window_started_at AS "windowStartedAt"
  `)) as unknown as Record<string, unknown>[];

  const row = rowSchema.parse(rows[0]);
  if (row.count <= limit) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const retryAfterMs = row.windowStartedAt.getTime() + windowMs - now.getTime();
  return {
    allowed: false,
    // Не ноль и не пустое ожидание: клиент и заголовок Retry-After ждут целые секунды.
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
};

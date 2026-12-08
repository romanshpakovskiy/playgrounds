import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { PROPOSAL_RULES } from "@playgrounds/shared";

import * as schema from "../schema";
import { consumeProposalRateLimit } from "./rateLimits";
import { createTestDatabase, rawRows } from "./testDatabase";

const testDatabase = createTestDatabase();
// В CI интеграционные тесты обязательны: без базы они падают, а не пропускаются.
const describePostgis = process.env.CI
  ? describe
  : describe.runIf(Boolean(process.env.TEST_DATABASE_URL));

const HOUR = PROPOSAL_RULES.windowMs;

describePostgis("proposal rate limit", () => {
  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("allows five proposals per window and refuses the sixth with a retry hint", async () => {
    const database = testDatabase.getDatabase();
    const now = new Date("2026-12-09T12:00:00Z");

    for (let attempt = 1; attempt <= PROPOSAL_RULES.maxPerWindow; attempt += 1) {
      const decision = await consumeProposalRateLimit(database, {
        key: "key-a",
        now,
        limit: PROPOSAL_RULES.maxPerWindow,
        windowMs: HOUR,
      });
      expect(decision.allowed, `attempt ${attempt}`).toBe(true);
      expect(decision.retryAfterSeconds).toBe(0);
    }

    const sixth = await consumeProposalRateLimit(database, {
      key: "key-a",
      now,
      limit: PROPOSAL_RULES.maxPerWindow,
      windowMs: HOUR,
    });
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterSeconds).toBe(HOUR / 1000);

    // Соседний адрес не задет: у него своё окно и свой счётчик.
    const other = await consumeProposalRateLimit(database, {
      key: "key-b",
      now,
      limit: PROPOSAL_RULES.maxPerWindow,
      windowMs: HOUR,
    });
    expect(other.allowed).toBe(true);

    // Окно кончилось — счётчик сбрасывается, заявка снова принимается.
    const nextWindow = await consumeProposalRateLimit(database, {
      key: "key-a",
      now: new Date(now.getTime() + HOUR + 1),
      limit: PROPOSAL_RULES.maxPerWindow,
      windowMs: HOUR,
    });
    expect(nextWindow.allowed).toBe(true);
  });

  it("keeps the limit under concurrent calls from separate connections", async () => {
    const database = testDatabase.getDatabase();
    const now = new Date("2026-12-09T12:00:00Z");

    // Две свои записи: у pooled-клиента одно соединение, а гонка нужна настоящая.
    const databaseUrl = process.env.TEST_DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("TEST_DATABASE_URL is required");
    }
    const clients: Sql[] = [postgres(databaseUrl, { max: 1 }), postgres(databaseUrl, { max: 1 })];
    const executors = clients.map((client) => drizzle(client, { schema }));

    try {
      const decisions = await Promise.all(
        executors.map((executor) =>
          consumeProposalRateLimit(executor, {
            key: "key-race",
            now,
            limit: 1,
            windowMs: HOUR,
          }),
        ),
      );

      // Одна заявка из двух параллельных проходит: вторая видит счётчик уже больше лимита.
      expect(decisions.filter((decision) => decision.allowed)).toHaveLength(1);
      expect(decisions.filter((decision) => !decision.allowed)).toHaveLength(1);

      const rows = await rawRows(
        database,
        sql`SELECT count FROM proposal_rate_limits WHERE key = 'key-race'`,
      );
      expect(rows[0]?.count).toBe(2);
    } finally {
      await Promise.all(clients.map((client) => client.end({ timeout: 5 })));
    }
  });

  it("lazily removes expired windows and never stores the visitor address", async () => {
    const database = testDatabase.getDatabase();
    const now = new Date("2026-12-09T12:00:00Z");

    await consumeProposalRateLimit(database, {
      key: "key-old",
      now: new Date(now.getTime() - 2 * HOUR),
      limit: PROPOSAL_RULES.maxPerWindow,
      windowMs: HOUR,
    });

    // Новый запрос чистит просроченные строки, включая чужие.
    await consumeProposalRateLimit(database, {
      key: "key-new",
      now,
      limit: PROPOSAL_RULES.maxPerWindow,
      windowMs: HOUR,
    });
    const left = await rawRows(database, sql`SELECT key FROM proposal_rate_limits`);
    expect(left.map((row) => row.key)).toEqual(["key-new"]);

    // В таблице нет и не появится колонки с адресом: только ключ, окно и счётчик.
    const columns = await rawRows(
      database,
      sql`
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'proposal_rate_limits'
      `,
    );
    expect(columns.map((row) => row.column_name).sort()).toEqual([
      "count",
      "key",
      "window_started_at",
    ]);
    expect(columns.some((row) => String(row.column_name).includes("ip"))).toBe(false);
  });
});

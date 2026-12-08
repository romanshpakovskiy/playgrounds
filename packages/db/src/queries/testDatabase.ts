import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";

import * as schema from "../schema";

/**
 * Подключение интеграционных тестов к тестовой базе. База одна на все файлы
 * (`TEST_DATABASE_URL`), поэтому в `vitest.config.ts` файлы выполняются по очереди,
 * а `clear` очищает таблицы в порядке внешних ключей.
 */
export const createTestDatabase = () => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  let client: Sql | undefined;
  let database: PostgresJsDatabase<typeof schema> | undefined;

  const getDatabase = (): PostgresJsDatabase<typeof schema> => {
    if (database) {
      return database;
    }
    if (!databaseUrl) {
      throw new Error(
        "TEST_DATABASE_URL is required: PostGIS integration tests are mandatory in CI.",
      );
    }
    client = postgres(databaseUrl, { max: 1 });
    database = drizzle(client, { schema });
    return database;
  };

  // Подключается при необходимости: перед первым тестом файла база может быть не пуста —
  // например, после `pnpm db:seed` в той же базе.
  const clear = async (): Promise<void> => {
    const db = getDatabase();
    await db.execute(sql`DELETE FROM site_proposals`);
    await db.execute(sql`DELETE FROM sites`);
    await db.execute(sql`DELETE FROM photos`);
  };

  const close = async (): Promise<void> => {
    if (database) {
      await clear();
    }
    await client?.end({ timeout: 5 });
    client = undefined;
    database = undefined;
  };

  return { getDatabase, clear, close };
};

/** Строка таблицы как есть — для проверки служебных колонок, которых нет в публичной форме. */
export const rawRows = async (
  database: PostgresJsDatabase<typeof schema>,
  query: ReturnType<typeof sql>,
): Promise<Record<string, unknown>[]> =>
  database.execute(query) as unknown as Promise<Record<string, unknown>[]>;

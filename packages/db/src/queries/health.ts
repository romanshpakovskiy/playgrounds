import { sql, type SQL } from "drizzle-orm";

import type { QueryExecutor } from "../connection";

/** Короткий запрос без параметров: проверяет только, что база отвечает. */
export const buildDatabaseHealthQuery = (): SQL => sql`SELECT 1`;

/** Бросает ошибку, если база недоступна; отвечает успешно — иначе. */
export const checkDatabaseHealth = async (executor: QueryExecutor): Promise<void> => {
  await executor.execute(buildDatabaseHealthQuery());
};

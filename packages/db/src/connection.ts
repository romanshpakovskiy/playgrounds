import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";

import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;
export type QueryExecutor = Pick<Database, "execute">;
/** Транзакция `database.transaction(...)`: те же `execute`, что у базы. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

let client: Sql | undefined;
let database: Database | undefined;

export const getDb = (): Database => {
  if (database) {
    return database;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required. Copy .env.example to .env first.");
  }

  client = postgres(databaseUrl, { max: 10 });
  database = drizzle(client, { schema });
  return database;
};

export const closeDb = async (): Promise<void> => {
  if (client) {
    await client.end({ timeout: 5 });
    client = undefined;
    database = undefined;
  }
};

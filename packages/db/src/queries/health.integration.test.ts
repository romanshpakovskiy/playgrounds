import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "../schema";
import { checkDatabaseHealth } from "./health";

const databaseUrl = process.env.TEST_DATABASE_URL;
// В CI интеграционные тесты обязательны: без базы они падают, а не пропускаются.
const describePostgis = process.env.CI ? describe : describe.runIf(Boolean(databaseUrl));

describePostgis("PostGIS health check", () => {
  let client: Sql | undefined;
  let db: PostgresJsDatabase<typeof schema> | undefined;

  beforeAll(() => {
    if (!databaseUrl) {
      throw new Error(
        "TEST_DATABASE_URL is required: PostGIS integration tests are mandatory in CI.",
      );
    }
    client = postgres(databaseUrl, { max: 1 });
    db = drizzle(client, { schema });
  });

  afterAll(async () => {
    if (client) {
      await client.end({ timeout: 5 });
    }
  });

  it("resolves against a live database", async () => {
    if (!db) {
      throw new Error("Test database is not initialized");
    }
    await expect(checkDatabaseHealth(db)).resolves.toBeUndefined();
  });
});

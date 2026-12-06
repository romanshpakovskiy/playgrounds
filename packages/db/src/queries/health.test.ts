import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { QueryExecutor } from "../connection";
import { buildDatabaseHealthQuery, checkDatabaseHealth } from "./health";

const dialect = new PgDialect();

describe("checkDatabaseHealth", () => {
  it("asks the database one question without parameters", () => {
    const query = dialect.sqlToQuery(buildDatabaseHealthQuery());

    expect(query.sql).toBe("SELECT 1");
    expect(query.params).toEqual([]);
  });

  it("resolves when the database answers", async () => {
    const execute = vi.fn().mockResolvedValue([{ "?column?": 1 }]);
    const executor = { execute } as unknown as QueryExecutor;

    await expect(checkDatabaseHealth(executor)).resolves.toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("rejects when the database is unavailable", async () => {
    const executor = {
      execute: vi.fn().mockRejectedValue(new Error("connection refused")),
    } as unknown as QueryExecutor;

    await expect(checkDatabaseHealth(executor)).rejects.toThrow("connection refused");
  });
});

import { describe, expect, it, vi } from "vitest";

import { version } from "../../../package.json";
import { handleHealthGet } from "./route";

describe("GET /api/health", () => {
  it("returns the aggregated status and the app version when the database answers", async () => {
    const check = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    const response = await handleHealthGet(check);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", version });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("answers 503 with a bare status and no internals when the database is down", async () => {
    const check = vi
      .fn<() => Promise<void>>()
      .mockRejectedValue(
        new Error("connect ECONNREFUSED postgres://pullup:secret@db.internal:5432/playgrounds"),
      );

    const response = await handleHealthGet(check);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ status: "error" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).not.toContain("secret");
    expect(body).not.toContain("postgres://");
    expect(body).not.toContain("ECONNREFUSED");
  });
});

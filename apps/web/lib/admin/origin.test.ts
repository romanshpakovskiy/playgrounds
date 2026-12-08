import { describe, expect, it } from "vitest";

import { assertSameOrigin, isSameOrigin } from "./origin";

const request = (headers: Record<string, string>): Request =>
  new Request("http://localhost:3000/api/admin/session", { headers });

describe("isSameOrigin", () => {
  it("accepts the origin that matches the request host", () => {
    expect(
      isSameOrigin(
        request({ origin: "http://localhost:3000", host: "localhost:3000" }),
      ),
    ).toBe(true);
  });

  it("uses the first x-forwarded-host value and compares case-insensitively", () => {
    expect(
      isSameOrigin(
        request({
          origin: "https://Example.COM",
          host: "internal:3000",
          "x-forwarded-host": "example.com, proxy.internal",
        }),
      ),
    ).toBe(true);
  });

  it("checks the scheme when x-forwarded-proto is present", () => {
    expect(
      isSameOrigin(
        request({
          origin: "https://example.com",
          host: "example.com",
          "x-forwarded-proto": "https, http",
        }),
      ),
    ).toBe(true);
    expect(
      isSameOrigin(
        request({
          origin: "http://example.com",
          host: "example.com",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe(false);
  });

  it("rejects a foreign origin", () => {
    expect(
      isSameOrigin(request({ origin: "https://evil.example", host: "localhost:3000" })),
    ).toBe(false);
    expect(
      isSameOrigin(request({ origin: "http://localhost:3001", host: "localhost:3000" })),
    ).toBe(false);
  });

  it("rejects a missing, empty, null or malformed origin", () => {
    expect(isSameOrigin(request({ host: "localhost:3000" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "", host: "localhost:3000" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "null", host: "localhost:3000" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "not a url", host: "localhost:3000" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "http://localhost:3000/path", host: "localhost:3000" }))).toBe(
      false,
    );
  });

  it("rejects a request without a host", () => {
    expect(isSameOrigin(request({ origin: "http://localhost:3000" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "http://localhost:3000", host: "  " }))).toBe(false);
  });
});

describe("assertSameOrigin", () => {
  it("returns null when the origin is the same", () => {
    expect(assertSameOrigin(request({ origin: "http://localhost:3000", host: "localhost:3000" }))).toBeNull();
  });

  it("returns a bare 403 JSON response when the origin is missing or foreign", async () => {
    const response = assertSameOrigin(request({ origin: "https://evil.example", host: "localhost:3000" }));

    expect(response).not.toBeNull();
    expect(response?.status).toBe(403);
    expect(response?.headers.get("cache-control")).toBe("no-store");
    expect(await response?.json()).toEqual({ error: "forbidden_origin" });
  });
});

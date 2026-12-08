import { describe, expect, it, vi } from "vitest";

import { createSessionToken, SESSION_COOKIE_NAME } from "./session";
import { requireAdmin, withAdmin, type AdminGuardDependencies } from "./guard";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);

const credentials = () => ({ email: EMAIL, passwordHash: PASSWORD_HASH });

const deps = (overrides: Partial<AdminGuardDependencies> = {}): AdminGuardDependencies => ({
  credentials,
  now: () => NOW,
  ...overrides,
});

const request = (cookie?: string): Request =>
  new Request("http://localhost:3000/api/admin/proposals", {
    headers: cookie === undefined ? {} : { cookie },
  });

const validCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

describe("requireAdmin", () => {
  it("returns the administrator email for a valid session", async () => {
    const admin = await requireAdmin(request(validCookie()), deps());

    expect(admin).toEqual({ email: EMAIL });
  });

  it("answers 401 without a cookie", async () => {
    const response = await requireAdmin(request(), deps());

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(401);
    expect(await (response as Response).json()).toEqual({ error: "unauthorized" });
  });

  it("answers 401 for a forged or expired session", async () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });
    const forged = await requireAdmin(request(`${SESSION_COOKIE_NAME}=${token}x`), deps());
    const expired = await requireAdmin(request(validCookie()), {
      ...deps(),
      now: () => NOW + 13 * 60 * 60 * 1000,
    });

    expect((forged as Response).status).toBe(401);
    expect((expired as Response).status).toBe(401);
  });

  it("answers 401 when the administrator is not configured", async () => {
    const response = await requireAdmin(request(validCookie()), deps({ credentials: () => null }));

    expect((response as Response).status).toBe(401);
  });

  it("does not leak the session value or the hash in the 401 body", async () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });
    const response = (await requireAdmin(request(`${SESSION_COOKIE_NAME}=${token}`), {
      ...deps(),
      credentials: () => ({ email: "other@example.com", passwordHash: PASSWORD_HASH }),
    })) as Response;
    const body = await response.text();

    expect(body).toBe(JSON.stringify({ error: "unauthorized" }));
    expect(body).not.toContain(token);
    expect(body).not.toContain(PASSWORD_HASH);
  });
});

describe("withAdmin", () => {
  it("calls the handler with the administrator identity", async () => {
    const handler = vi.fn(async (_request: Request, admin: { email: string }) =>
      Response.json({ seen: admin.email }),
    );

    const response = await withAdmin(handler, deps())(request(validCookie()));

    expect(await response.json()).toEqual({ seen: EMAIL });
    expect(handler).toHaveBeenCalledOnce();
  });

  it("does not call the handler without a valid session", async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));

    const response = await withAdmin(handler, deps())(request());

    expect(response.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });
});

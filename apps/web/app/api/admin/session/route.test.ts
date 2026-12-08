import { ADMIN_LOGIN_LIMIT } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import {
  handleAdminSessionDelete,
  handleAdminSessionGet,
  handleAdminSessionPost,
  type AdminSessionDependencies,
} from "./route";
import { createLoginRateLimiter } from "../../../../lib/admin/rateLimit";
import { createSessionToken, SESSION_COOKIE_NAME, verifySessionToken } from "../../../../lib/admin/session";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const PASSWORD = "correct horse battery staple";
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);
const ORIGIN = "http://localhost:3000";

type RequestOptions = {
  method?: string;
  origin?: string | null | undefined;
  cookie?: string | undefined;
  body?: unknown;
  rawBody?: string | undefined;
  contentType?: string;
};

const buildRequest = (options: RequestOptions = {}): Request => {
  const { method = "POST", origin = ORIGIN, cookie, body, rawBody, contentType = "application/json" } = options;
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "x-forwarded-proto": "http",
    "content-type": contentType,
  };
  if (origin !== null) {
    headers.origin = origin;
  }
  if (cookie !== undefined) {
    headers.cookie = cookie;
  }
  const init: RequestInit = { method, headers };
  if (method !== "GET" && method !== "DELETE") {
    init.body = rawBody ?? JSON.stringify(body);
  }
  return new Request(`${ORIGIN}/api/admin/session`, init);
};

const deps = (overrides: Partial<AdminSessionDependencies> = {}): AdminSessionDependencies => ({
  credentials: () => ({ email: EMAIL, passwordHash: PASSWORD_HASH }),
  now: () => NOW,
  verifyPassword: vi.fn(async (password, encoded) => password === PASSWORD && encoded === PASSWORD_HASH),
  limiter: createLoginRateLimiter({ ...ADMIN_LOGIN_LIMIT, now: () => NOW }),
  secureCookies: false,
  ...overrides,
});

const login = (dependencies: AdminSessionDependencies, body: unknown = { email: EMAIL, password: PASSWORD }) =>
  handleAdminSessionPost(buildRequest({ body }), dependencies);

const sessionCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

describe("POST /api/admin/session", () => {
  it("answers 200 with the email and sets the session cookie", async () => {
    const dependencies = deps();

    const response = await login(dependencies, { email: "  Admin@Example.COM  ", password: PASSWORD });
    const cookie = response.headers.get("set-cookie") ?? "";

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: EMAIL });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Max-Age=43200");
    expect(cookie).not.toContain("Secure");
    expect(dependencies.verifyPassword).toHaveBeenCalledWith(PASSWORD, PASSWORD_HASH);

    const token = cookie.slice(`${SESSION_COOKIE_NAME}=`.length).split(";")[0] ?? "";
    expect(verifySessionToken(token, PASSWORD_HASH, { now: NOW, expectedEmail: EMAIL })).toBe(EMAIL);
  });

  it("adds Secure when the deployment requires it", async () => {
    const response = await login(deps({ secureCookies: true }));

    expect(response.headers.get("set-cookie")).toContain("; Secure");
  });

  it("answers 400 for an empty or malformed email and for an empty password", async () => {
    const cases: [unknown, string][] = [
      [{ email: "", password: PASSWORD }, "invalid_email"],
      [{ email: "   ", password: PASSWORD }, "invalid_email"],
      [{ email: "not-an-email", password: PASSWORD }, "invalid_email"],
      [{ email: EMAIL, password: "" }, "invalid_password"],
      [{ password: PASSWORD }, "invalid_email"],
      [{ email: EMAIL }, "invalid_password"],
    ];

    for (const [body, error] of cases) {
      const response = await login(deps(), body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(await response.json(), JSON.stringify(body)).toEqual({ error });
    }
  });

  it("answers 400 invalid_request for malformed JSON and foreign fields", async () => {
    const malformed = await handleAdminSessionPost(
      buildRequest({ rawBody: "{not json" }),
      deps(),
    );
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: "invalid_request" });

    const foreign = await login(deps(), { email: EMAIL, password: PASSWORD, role: "admin" });
    expect(foreign.status).toBe(400);
    expect(await foreign.json()).toEqual({ error: "invalid_request" });

    const notObject = await login(deps(), "just a string");
    expect(notObject.status).toBe(400);
    expect(await notObject.json()).toEqual({ error: "invalid_request" });
  });

  it("answers 401 invalid_credentials for a wrong password or a wrong email", async () => {
    for (const body of [
      { email: EMAIL, password: "wrong" },
      { email: "other@example.com", password: PASSWORD },
      { email: "other@example.com", password: "wrong" },
    ]) {
      const response = await login(deps(), body);
      expect(response.status, JSON.stringify(body)).toBe(401);
      expect(await response.json(), JSON.stringify(body)).toEqual({ error: "invalid_credentials" });
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });

  it("runs scrypt even when the email does not match, to align timing", async () => {
    const dependencies = deps();

    const response = await login(dependencies, { email: "other@example.com", password: PASSWORD });

    expect(response.status).toBe(401);
    expect(dependencies.verifyPassword).toHaveBeenCalledWith(PASSWORD, PASSWORD_HASH);
  });

  it("answers 429 too_many_attempts after five failures and sends Retry-After", async () => {
    const dependencies = deps();
    const wrong = { email: EMAIL, password: "wrong" };

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      const response = await login(dependencies, wrong);
      expect(response.status, `attempt ${attempt + 1}`).toBe(401);
    }

    const blocked = await login(dependencies, wrong);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect(await blocked.json()).toEqual({ error: "too_many_attempts" });
    // Заблокированная попытка не проверяет пароль и не раскрывает, верный он или нет.
    expect(dependencies.verifyPassword).toHaveBeenCalledTimes(ADMIN_LOGIN_LIMIT.maxAttempts);
  });

  it("resets the failure counter after a successful login", async () => {
    const dependencies = deps();
    const wrong = { email: EMAIL, password: "wrong" };

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts - 1; attempt += 1) {
      expect((await login(dependencies, wrong)).status).toBe(401);
    }
    expect((await login(dependencies)).status).toBe(200);

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      expect((await login(dependencies, wrong)).status, `attempt ${attempt + 1}`).toBe(401);
    }
    expect((await login(dependencies, wrong)).status).toBe(429);
  });

  it("answers 503 admin_login_disabled when the administrator is not configured", async () => {
    const dependencies = deps({ credentials: () => null });

    const response = await login(dependencies);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "admin_login_disabled" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(dependencies.verifyPassword).not.toHaveBeenCalled();
  });

  it("answers 403 forbidden_origin without a matching Origin", async () => {
    for (const origin of [null, "", "https://evil.example"]) {
      const dependencies = deps();
      const response = await handleAdminSessionPost(
        buildRequest({ body: { email: EMAIL, password: PASSWORD }, origin }),
        dependencies,
      );

      expect(response.status, String(origin)).toBe(403);
      expect(await response.json(), String(origin)).toEqual({ error: "forbidden_origin" });
      expect(dependencies.verifyPassword, String(origin)).not.toHaveBeenCalled();
    }
  });

  it("answers 500 with a bare error when password verification fails unexpectedly", async () => {
    const dependencies = deps({
      verifyPassword: vi.fn(async () => {
        throw new Error(`scrypt failed for ${PASSWORD_HASH}`);
      }),
    });

    const response = await login(dependencies);
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe(JSON.stringify({ error: "internal_error" }));
    expect(body).not.toContain(PASSWORD_HASH);
  });
});

describe("GET /api/admin/session", () => {
  it("returns the email for a valid cookie", async () => {
    const response = await handleAdminSessionGet(
      buildRequest({ method: "GET", cookie: sessionCookie() }),
      deps(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: EMAIL });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 401 without a cookie, with a forged or expired one, or without env", async () => {
    const cases: [Request, Partial<AdminSessionDependencies>][] = [
      [buildRequest({ method: "GET" }), {}],
      [buildRequest({ method: "GET", cookie: `${SESSION_COOKIE_NAME}=forged` }), {}],
      [
        buildRequest({ method: "GET", cookie: sessionCookie() }),
        { now: () => NOW + 13 * 60 * 60 * 1000 },
      ],
      [buildRequest({ method: "GET", cookie: sessionCookie() }), { credentials: () => null }],
    ];

    for (const [request, overrides] of cases) {
      const response = await handleAdminSessionGet(request, deps(overrides));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
    }
  });

  it("does not require Origin", async () => {
    const response = await handleAdminSessionGet(
      buildRequest({ method: "GET", origin: null, cookie: sessionCookie() }),
      deps(),
    );

    expect(response.status).toBe(200);
  });
});

describe("DELETE /api/admin/session", () => {
  it("clears the cookie and answers 204 idempotently", async () => {
    for (const cookie of [sessionCookie(), undefined]) {
      const response = await handleAdminSessionDelete(
        buildRequest({ method: "DELETE", cookie }),
        deps(),
      );
      const cleared = response.headers.get("set-cookie") ?? "";

      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
      expect(cleared).toContain(`${SESSION_COOKIE_NAME}=;`);
      expect(cleared).toContain("Path=/");
      expect(cleared).toContain("HttpOnly");
      expect(cleared).toContain("SameSite=Strict");
      expect(cleared).toContain("Max-Age=0");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("adds Secure when the deployment requires it", async () => {
    const response = await handleAdminSessionDelete(
      buildRequest({ method: "DELETE" }),
      deps({ secureCookies: true }),
    );

    expect(response.headers.get("set-cookie")).toContain("; Secure");
  });

  it("answers 403 forbidden_origin for a foreign or missing Origin", async () => {
    for (const origin of [null, "https://evil.example"]) {
      const response = await handleAdminSessionDelete(
        buildRequest({ method: "DELETE", origin }),
        deps(),
      );

      expect(response.status, String(origin)).toBe(403);
      expect(await response.json(), String(origin)).toEqual({ error: "forbidden_origin" });
    }
  });
});

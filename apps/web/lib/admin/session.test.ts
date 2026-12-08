import { describe, expect, it, vi } from "vitest";

import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  readSessionCookie,
  secureCookiesByDefault,
  serializeClearSessionCookie,
  serializeSessionCookie,
  verifySessionToken,
} from "./session";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);

const requestWithCookie = (cookie: string | null): Request =>
  new Request("http://localhost:3000/api/admin/session", {
    headers: cookie === null ? {} : { cookie },
  });

describe("createSessionToken / verifySessionToken", () => {
  it("creates a signed v1 token with the expiry and the email", () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });
    const [version, exp, emailPart, signature] = token.split(".");

    expect(version).toBe("v1");
    expect(Number(exp)).toBe(Math.floor(NOW / 1000) + SESSION_TTL_SECONDS);
    expect(Buffer.from(emailPart ?? "", "base64url").toString("utf8")).toBe(EMAIL);
    expect(signature).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(verifySessionToken(token, PASSWORD_HASH, { now: NOW, expectedEmail: EMAIL })).toBe(EMAIL);
  });

  it("rejects an expired token", () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });
    const afterTtl = NOW + SESSION_TTL_SECONDS * 1000 + 1;

    expect(verifySessionToken(token, PASSWORD_HASH, { now: afterTtl, expectedEmail: EMAIL })).toBeNull();
  });

  it("rejects a tampered signature, payload and version", () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });
    const [version, exp, emailPart, signature] = token.split(".");

    expect(
      verifySessionToken(`${version}.${exp}.${emailPart}.${signature}x`, PASSWORD_HASH, {
        now: NOW,
        expectedEmail: EMAIL,
      }),
    ).toBeNull();
    expect(
      verifySessionToken(
        `${version}.${exp}.${Buffer.from("other@example.com").toString("base64url")}.${signature}`,
        PASSWORD_HASH,
        { now: NOW, expectedEmail: EMAIL },
      ),
    ).toBeNull();
    expect(
      verifySessionToken(
        `v2.${exp}.${emailPart}.${signature}`,
        PASSWORD_HASH,
        { now: NOW, expectedEmail: EMAIL },
      ),
    ).toBeNull();
  });

  it("invalidates every session when the password hash changes", () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });
    const otherHash = PASSWORD_HASH.replace("0123456789abcdef", "fedcba9876543210");

    expect(verifySessionToken(token, otherHash, { now: NOW, expectedEmail: EMAIL })).toBeNull();
  });

  it("rejects a token issued for another administrator email", () => {
    const token = createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW });

    expect(
      verifySessionToken(token, PASSWORD_HASH, { now: NOW, expectedEmail: "other@example.com" }),
    ).toBeNull();
  });

  it("rejects malformed tokens without throwing", () => {
    for (const token of ["", "v1", "v1.1", "v1.1.email", "v1.x.email.sig", "not.a.token.value"]) {
      expect(verifySessionToken(token, PASSWORD_HASH, { now: NOW, expectedEmail: EMAIL }), token).toBeNull();
    }
  });
});

describe("session cookie", () => {
  it("serializes the cookie with the attributes of the specification", () => {
    const cookie = serializeSessionCookie("v1.1.email.sig", { secure: false });

    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=v1.1.email.sig`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain(`Max-Age=${SESSION_TTL_SECONDS}`);
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain("Domain=");
  });

  it("adds Secure when asked to", () => {
    expect(serializeSessionCookie("token", { secure: true })).toContain("; Secure");
    expect(serializeClearSessionCookie({ secure: true })).toContain("; Secure");
  });

  it("clears the cookie with Max-Age=0", () => {
    const cookie = serializeClearSessionCookie({ secure: false });

    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Max-Age=0");
  });

  it("is Secure by default only in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(secureCookiesByDefault()).toBe(true);

    vi.stubEnv("NODE_ENV", "development");
    expect(secureCookiesByDefault()).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ADMIN_COOKIE_SECURE", "0");
    expect(secureCookiesByDefault()).toBe(false);

    vi.unstubAllEnvs();
  });
});

describe("readSessionCookie", () => {
  it("finds the session cookie among other cookies", () => {
    expect(readSessionCookie(requestWithCookie(`theme=dark; ${SESSION_COOKIE_NAME}=v1.1.email.sig`))).toBe(
      "v1.1.email.sig",
    );
    expect(readSessionCookie(requestWithCookie(`${SESSION_COOKIE_NAME}=value`))).toBe("value");
  });

  it("returns null when the cookie is absent or empty", () => {
    expect(readSessionCookie(requestWithCookie(null))).toBeNull();
    expect(readSessionCookie(requestWithCookie("theme=dark"))).toBeNull();
    expect(readSessionCookie(requestWithCookie(`${SESSION_COOKIE_NAME}=`))).toBeNull();
  });
});

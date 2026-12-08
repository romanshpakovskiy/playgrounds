import { describe, expect, it } from "vitest";

import { ADMIN_LOGIN_LIMIT } from "@playgrounds/shared";

import { createLoginRateLimiter, loginKey } from "./rateLimit";

const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const request = (headers: Record<string, string>): Request =>
  new Request("http://localhost:3000/api/admin/session", { headers });

describe("createLoginRateLimiter", () => {
  it("allows five failures and blocks the sixth attempt", () => {
    let now = 1_000_000;
    const limiter = createLoginRateLimiter({ ...ADMIN_LOGIN_LIMIT, now: () => now });
    const key = "key";

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      expect(limiter.check(key).allowed, `attempt ${attempt + 1}`).toBe(true);
      limiter.registerFailure(key);
    }

    const blocked = limiter.check(key);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(15 * 60);

    // Время идёт — Retry-After уменьшается, но не становится нулём до конца окна.
    now += 5 * 60 * 1000;
    expect(limiter.check(key).retryAfterSeconds).toBe(10 * 60);
  });

  it("opens the window again after fifteen minutes", () => {
    let now = 0;
    const limiter = createLoginRateLimiter({ ...ADMIN_LOGIN_LIMIT, now: () => now });

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      limiter.registerFailure("key");
    }
    expect(limiter.check("key").allowed).toBe(false);

    now = ADMIN_LOGIN_LIMIT.windowMs + 1;
    expect(limiter.check("key").allowed).toBe(true);
  });

  it("resets the counter after a successful login", () => {
    const limiter = createLoginRateLimiter({ ...ADMIN_LOGIN_LIMIT, now: () => 0 });

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      limiter.registerFailure("key");
    }
    expect(limiter.check("key").allowed).toBe(false);

    limiter.reset("key");
    expect(limiter.check("key").allowed).toBe(true);

    // После сброса снова доступны все пять попыток.
    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      expect(limiter.check("key").allowed, `attempt ${attempt + 1}`).toBe(true);
      limiter.registerFailure("key");
    }
    expect(limiter.check("key").allowed).toBe(false);
  });

  it("counts each key separately", () => {
    const limiter = createLoginRateLimiter({ ...ADMIN_LOGIN_LIMIT, now: () => 0 });

    for (let attempt = 0; attempt < ADMIN_LOGIN_LIMIT.maxAttempts; attempt += 1) {
      limiter.registerFailure("first");
    }

    expect(limiter.check("first").allowed).toBe(false);
    expect(limiter.check("second").allowed).toBe(true);
  });

  it("does not store an expired counter", () => {
    let now = 0;
    const limiter = createLoginRateLimiter({ ...ADMIN_LOGIN_LIMIT, now: () => now });

    limiter.registerFailure("key");
    now = ADMIN_LOGIN_LIMIT.windowMs + 1;
    expect(limiter.check("key").allowed).toBe(true);

    // Новое окно начинается с одного отказа, а не продолжает старое.
    limiter.registerFailure("key");
    expect(limiter.check("key").allowed).toBe(true);
  });
});

describe("loginKey", () => {
  it("derives a stable HMAC key that never contains the raw IP", () => {
    const first = loginKey(request({ "x-real-ip": "203.0.113.7" }), PASSWORD_HASH);
    const second = loginKey(request({ "x-real-ip": "203.0.113.7" }), PASSWORD_HASH);

    expect(first).toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(first).not.toContain("203.0.113.7");
  });

  it("gives different keys to different IPs and different secrets", () => {
    const one = loginKey(request({ "x-real-ip": "203.0.113.7" }), PASSWORD_HASH);
    const two = loginKey(request({ "x-real-ip": "203.0.113.8" }), PASSWORD_HASH);
    const otherSecret = loginKey(
      request({ "x-real-ip": "203.0.113.7" }),
      PASSWORD_HASH.replace("0123456789abcdef", "fedcba9876543210"),
    );

    expect(one).not.toBe(two);
    expect(one).not.toBe(otherSecret);
  });

  it("takes x-real-ip first, then the last x-forwarded-for value, then unknown", () => {
    const realIp = loginKey(
      request({ "x-real-ip": "198.51.100.1", "x-forwarded-for": "203.0.113.7, 198.51.100.9" }),
      PASSWORD_HASH,
    );
    const forwarded = loginKey(
      request({ "x-forwarded-for": "203.0.113.7, 198.51.100.9" }),
      PASSWORD_HASH,
    );
    const unknown = loginKey(request({}), PASSWORD_HASH);

    expect(realIp).toBe(loginKey(request({ "x-real-ip": "198.51.100.1" }), PASSWORD_HASH));
    expect(forwarded).toBe(loginKey(request({ "x-real-ip": "198.51.100.9" }), PASSWORD_HASH));
    expect(unknown).toBe(loginKey(request({ "x-real-ip": "unknown" }), PASSWORD_HASH));
  });
});

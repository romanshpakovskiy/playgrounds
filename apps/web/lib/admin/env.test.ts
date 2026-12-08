import { afterEach, describe, expect, it, vi } from "vitest";

import { normalizeEmail, readAdminCredentials } from "./env";

const HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("normalizeEmail", () => {
  it("trims and lowercases the address", () => {
    expect(normalizeEmail("  Admin@Example.COM  ")).toBe("admin@example.com");
  });
});

describe("readAdminCredentials", () => {
  it("reads and normalizes the configured administrator", () => {
    vi.stubEnv("ADMIN_EMAIL", "  Admin@Example.COM  ");
    vi.stubEnv("ADMIN_PASSWORD_HASH", HASH);

    expect(readAdminCredentials()).toEqual({
      email: "admin@example.com",
      passwordHash: HASH,
    });
  });

  it("returns null when either variable is missing or empty", () => {
    vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
    vi.stubEnv("ADMIN_PASSWORD_HASH", "");
    expect(readAdminCredentials()).toBeNull();

    vi.stubEnv("ADMIN_EMAIL", "");
    vi.stubEnv("ADMIN_PASSWORD_HASH", HASH);
    expect(readAdminCredentials()).toBeNull();

    vi.stubEnv("ADMIN_EMAIL", "");
    vi.stubEnv("ADMIN_PASSWORD_HASH", "");
    expect(readAdminCredentials()).toBeNull();
  });

  it("returns null for an invalid email or a malformed hash", () => {
    vi.stubEnv("ADMIN_EMAIL", "not-an-email");
    vi.stubEnv("ADMIN_PASSWORD_HASH", HASH);
    expect(readAdminCredentials()).toBeNull();

    vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
    vi.stubEnv("ADMIN_PASSWORD_HASH", "scrypt:bad");
    expect(readAdminCredentials()).toBeNull();
  });

  it("does not cache values: a changed environment is read on the next call", () => {
    vi.stubEnv("ADMIN_EMAIL", "first@example.com");
    vi.stubEnv("ADMIN_PASSWORD_HASH", HASH);
    expect(readAdminCredentials()?.email).toBe("first@example.com");

    vi.stubEnv("ADMIN_EMAIL", "second@example.com");
    expect(readAdminCredentials()?.email).toBe("second@example.com");

    vi.stubEnv("ADMIN_PASSWORD_HASH", "");
    expect(readAdminCredentials()).toBeNull();
  });
});

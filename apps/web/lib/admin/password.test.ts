import { describe, expect, it } from "vitest";

import { hashPassword, parsePasswordHash, verifyPassword } from "./password";

const SALT = Buffer.from("0123456789abcdef", "utf8");

describe("hashPassword", () => {
  it("writes a self-describing scrypt hash with base64url parts and no padding", async () => {
    const encoded = await hashPassword("correct horse battery staple");

    expect(encoded).toMatch(/^scrypt:32768:8:1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(encoded).not.toContain("=");

    const parsed = parsePasswordHash(encoded);
    expect(parsed).toMatchObject({ N: 32768, r: 8, p: 1 });
    expect(parsed?.salt).toHaveLength(16);
    expect(parsed?.hash).toHaveLength(64);
  });

  it("uses a fresh salt for every hash", async () => {
    const first = await hashPassword("same password");
    const second = await hashPassword("same password");

    expect(first).not.toBe(second);
    expect(await verifyPassword("same password", first)).toBe(true);
    expect(await verifyPassword("same password", second)).toBe(true);
  });
});

describe("verifyPassword", () => {
  it("accepts the right password and rejects every other one", async () => {
    const encoded = await hashPassword("secret password");

    expect(await verifyPassword("secret password", encoded)).toBe(true);
    expect(await verifyPassword("secret", encoded)).toBe(false);
    expect(await verifyPassword(" secret password", encoded)).toBe(false);
    expect(await verifyPassword("secret password ", encoded)).toBe(false);
    expect(await verifyPassword("", encoded)).toBe(false);
  });

  it("rejects malformed hashes without throwing", async () => {
    for (const encoded of [
      "",
      "scrypt",
      "scrypt:32768:8:1:onlysalt",
      "bcrypt:32768:8:1:c2FsdA:aGFzaA",
      "scrypt:not-a-number:8:1:c2FsdA:aGFzaA",
      "scrypt:32768:8:1::aGFzaA",
      "scrypt:32768:8:1:c2FsdA:",
      "scrypt:32768:8:1:c2FsdA:aGFzaA:extra",
      "scrypt:1000:8:1:c2FsdA:aGFzaA",
      "scrypt:32768:0:1:c2FsdA:aGFzaA",
      "scrypt:32768:8:0:c2FsdA:aGFzaA",
      "scrypt:32768:8:1:not base64url:aGFzaA",
    ]) {
      expect(await verifyPassword("secret password", encoded), encoded).toBe(false);
    }
  });

  it("rejects a hash whose parameters are outside the safe bounds", () => {
    // 1M × 8 × 128 превышает maxmem в 64 МБ: опечатка в .env не должна вешать процесс.
    expect(parsePasswordHash(`scrypt:1048576:8:1:${SALT.toString("base64url")}:aGFzaA`)).toBeNull();
    expect(parsePasswordHash(`scrypt:32768:65:1:${SALT.toString("base64url")}:aGFzaA`)).toBeNull();
    expect(parsePasswordHash(`scrypt:32768:8:17:${SALT.toString("base64url")}:aGFzaA`)).toBeNull();
  });
});

describe("parsePasswordHash", () => {
  it("accepts a manually built hash and keeps the encoded parameters", () => {
    const encoded = `scrypt:16384:4:2:${SALT.toString("base64url")}:${Buffer.alloc(32, 7).toString("base64url")}`;

    expect(parsePasswordHash(encoded)).toEqual({
      N: 16384,
      r: 4,
      p: 2,
      salt: SALT,
      hash: Buffer.alloc(32, 7),
    });
  });
});

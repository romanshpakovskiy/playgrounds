import type { StoredPhoto } from "@playgrounds/db";
import { describe, expect, it, vi } from "vitest";

import { createSessionToken, SESSION_COOKIE_NAME } from "../../../../../lib/admin/session";
import { handleAdminPhotoGet, type AdminPhotoDependencies } from "./route";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ORIGIN = "http://localhost:3000";
// Живое «сейчас»: замороженная дата устаревает вместе с 12-часовой сессией.
const NOW = Date.now();
const PHOTO_ID = "123e4567-e89b-42d3-a456-426614174000";

const photo: StoredPhoto = {
  id: PHOTO_ID,
  data: Buffer.from("RIFF-webp-bytes-of-an-unchecked-photo"),
  width: 1280,
  height: 960,
  sizeBytes: 36,
};

const buildRequest = (cookie?: string): Request => {
  const headers: Record<string, string> = { host: "localhost:3000" };
  if (cookie !== undefined) {
    headers.cookie = cookie;
  }
  return new Request(`${ORIGIN}/api/admin/photos/${PHOTO_ID}`, { headers });
};

const deps = (overrides: Partial<AdminPhotoDependencies> = {}): AdminPhotoDependencies => ({
  credentials: () => ({ email: EMAIL, passwordHash: PASSWORD_HASH }),
  finder: vi.fn(async () => photo),
  ...overrides,
});

const sessionCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

describe("GET /api/admin/photos/[id]", () => {
  it("returns an unchecked photo as WebP that no cache may keep", async () => {
    const dependencies = deps();
    const response = await handleAdminPhotoGet(buildRequest(sessionCookie()), PHOTO_ID, dependencies);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    // Непроверенный снимок не должен оседать в общих кэшах (ADR 0009).
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(photo.data));
    expect(dependencies.finder).toHaveBeenCalledWith(PHOTO_ID);
  });

  it("answers 401 without a cookie or without env, without asking the database", async () => {
    const cases: [string, string | undefined, Partial<AdminPhotoDependencies>][] = [
      ["no cookie", undefined, {}],
      ["forged cookie", `${SESSION_COOKIE_NAME}=forged`, {}],
      ["no env", sessionCookie(), { credentials: () => null }],
    ];

    for (const [name, cookie, overrides] of cases) {
      const dependencies = deps(overrides);
      const response = await handleAdminPhotoGet(buildRequest(cookie), PHOTO_ID, dependencies);

      expect(response.status, name).toBe(401);
      expect(await response.json(), name).toEqual({ error: "unauthorized" });
      expect(dependencies.finder, name).not.toHaveBeenCalled();
    }
  });

  it("answers 400 invalid_request for an id that is not a uuid", async () => {
    const dependencies = deps();

    for (const id of ["node/1", "1; DROP TABLE photos", "", `${PHOTO_ID}x`]) {
      const response = await handleAdminPhotoGet(buildRequest(sessionCookie()), id, dependencies);
      expect(response.status, id).toBe(400);
      expect(await response.json(), id).toEqual({ error: "invalid_request" });
    }
    expect(dependencies.finder).not.toHaveBeenCalled();
  });

  it("answers 404 photo_not_found when there is no such photo", async () => {
    const dependencies = deps({ finder: vi.fn(async () => null) });

    const response = await handleAdminPhotoGet(buildRequest(sessionCookie()), PHOTO_ID, dependencies);

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "photo_not_found" });
  });

  it("answers 503 with a bare error when the database fails", async () => {
    const dependencies = deps({
      finder: vi.fn(async () => {
        throw new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds");
      }),
    });

    const response = await handleAdminPhotoGet(buildRequest(sessionCookie()), PHOTO_ID, dependencies);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("ECONNREFUSED");
  });
});

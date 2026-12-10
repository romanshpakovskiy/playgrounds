import { PhotoError } from "@playgrounds/images";
import {
  CITIES,
  SITE_LIMITS,
  type SitePatch,
  type SiteSummary,
} from "@playgrounds/shared";
import { describe, expect, it, vi, type Mock } from "vitest";

import type { AdminCredentials } from "../../../../../lib/admin/env";
import { createSessionToken, SESSION_COOKIE_NAME } from "../../../../../lib/admin/session";
import type { PhotoProcessor } from "../../../../../lib/siteForm";
import {
  handleAdminSiteDelete,
  handleAdminSitePatch,
  type AdminSiteDeleter,
  type AdminSiteUpdater,
} from "./route";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ORIGIN = "http://localhost:3000";
// Живое «сейчас»: замороженная дата устаревает вместе с 12-часовой сессией.
const NOW = Date.now();
const SITE_ID = "223e4567-e89b-42d3-a456-426614174111";

const location = { lon: 27.57, lat: 53.905 };
const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const validPatch: SitePatch = {
  name: "Название админа",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location,
  equipment: ["pull_up_bar", "parallel_bars"],
};

/** Площадка после правки: замки и отметки — дело updateSite, маршрут только переносит поля. */
const updatedSite: SiteSummary = {
  id: SITE_ID,
  externalId: null,
  city: "minsk",
  name: "Название админа",
  location,
  equipment: ["pull_up_bar", "parallel_bars"],
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  photoId: null,
  source: "user",
};

type RequestOptions = {
  origin?: string | null | undefined;
  cookie?: string | undefined;
  fields?: Record<string, string | File>;
  /** Тело, которое не является multipart-формой. */
  jsonBody?: string;
  /** Объявленный объём запроса, не читая самого тела. */
  contentLength?: number;
};

const buildRequest = (options: RequestOptions = {}): Request => {
  const { origin = ORIGIN, cookie, fields, jsonBody, contentLength } = options;
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "x-forwarded-proto": "http",
  };
  if (origin !== null) {
    headers.origin = origin;
  }
  if (cookie !== undefined) {
    headers.cookie = cookie;
  }
  if (contentLength !== undefined) {
    headers["content-length"] = String(contentLength);
  }

  if (jsonBody !== undefined) {
    return new Request(`${ORIGIN}/api/admin/sites/${SITE_ID}`, {
      method: "PATCH",
      headers: { ...headers, "content-type": "application/json" },
      body: jsonBody,
    });
  }

  const form = new FormData();
  for (const [name, value] of Object.entries(fields ?? { data: JSON.stringify(validPatch) })) {
    form.append(name, value);
  }
  return new Request(`${ORIGIN}/api/admin/sites/${SITE_ID}`, { method: "PATCH", headers, body: form });
};

type Doubles = {
  credentials: () => AdminCredentials | null;
  processor: Mock<PhotoProcessor>;
  updater: Mock<AdminSiteUpdater>;
  deleter: Mock<AdminSiteDeleter>;
};

const deps = (): Doubles => {
  const processor = vi.fn<PhotoProcessor>();
  processor.mockResolvedValue({
    data: Buffer.from([0x52, 0x49, 0x46, 0x46]),
    width: 640,
    height: 480,
    mime: "image/webp",
  });
  const updater = vi.fn<AdminSiteUpdater>();
  updater.mockResolvedValue(updatedSite);
  const deleter = vi.fn<AdminSiteDeleter>();
  deleter.mockResolvedValue(true);
  return {
    credentials: () => ({ email: EMAIL, passwordHash: PASSWORD_HASH }),
    processor,
    updater,
    deleter,
  };
};

const sessionCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

const authorized = (overrides: Partial<Doubles> = {}): Doubles => ({ ...deps(), ...overrides });

describe("PATCH /api/admin/sites/[id]", () => {
  it("updates the site, returns it with 200 and never caches the answer", async () => {
    const doubles = authorized();
    const { processor, updater } = doubles;

    const response = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: {
          data: JSON.stringify(validPatch),
          photo: new File([photoBytes], "site.jpg"),
        },
      }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ site: updatedSite });
    expect(processor).toHaveBeenCalledOnce();
    // Правка передаётся как есть: замки и edited_at — дело updateSite (ADR 0011 §2).
    expect(updater).toHaveBeenCalledExactlyOnceWith(SITE_ID, validPatch, {
      action: "replace",
      photo: { data: Buffer.from([0x52, 0x49, 0x46, 0x46]), width: 640, height: 480 },
    });
  });

  it("keeps the photo when the form carries neither a file nor an action", async () => {
    const doubles = authorized();
    const { processor, updater } = doubles;

    const response = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(validPatch) } }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(200);
    expect(processor).not.toHaveBeenCalled();
    expect(updater).toHaveBeenCalledExactlyOnceWith(SITE_ID, validPatch, { action: "keep" });
  });

  it("removes the photo when the form asks for it", async () => {
    const doubles = authorized();
    const { updater } = doubles;

    const response = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validPatch), photoAction: "remove" },
      }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(200);
    expect(updater).toHaveBeenCalledExactlyOnceWith(SITE_ID, validPatch, { action: "remove" });
  });

  it("answers 404 when the updater reports the site missing or deleted", async () => {
    const doubles = authorized({ updater: vi.fn<AdminSiteUpdater>().mockResolvedValue(null) });

    const response = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(validPatch) } }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "site_not_found" });
  });

  it("answers 403 forbidden_origin without a matching Origin and saves nothing", async () => {
    for (const origin of [null, "", "https://evil.example"]) {
      const doubles = authorized();
      const { updater } = doubles;

      const response = await handleAdminSitePatch(
        buildRequest({ origin, cookie: sessionCookie() }),
        SITE_ID,
        doubles,
      );

      expect(response.status, String(origin)).toBe(403);
      expect(await response.json(), String(origin)).toEqual({ error: "forbidden_origin" });
      expect(updater, String(origin)).not.toHaveBeenCalled();
    }
  });

  it("answers 401 without a cookie or without env, and never caches the refusal", async () => {
    const cases: [string, string | undefined, Partial<Doubles>][] = [
      ["no cookie", undefined, {}],
      ["forged cookie", `${SESSION_COOKIE_NAME}=forged`, {}],
      ["env is not configured", sessionCookie(), { credentials: vi.fn(() => null) }],
    ];
    for (const [name, cookie, overrides] of cases) {
      const doubles = authorized(overrides);
      const { updater } = doubles;

      const response = await handleAdminSitePatch(buildRequest({ cookie }), SITE_ID, doubles);

      expect(response.status, name).toBe(401);
      expect(await response.json(), name).toEqual({ error: "unauthorized" });
      expect(response.headers.get("cache-control"), name).toBe("no-store");
      expect(updater, name).not.toHaveBeenCalled();
    }
  });

  it("answers 400 invalid_request for a bad site id", async () => {
    const doubles = authorized();
    const { updater } = doubles;

    for (const id of ["not-a-uuid", ""]) {
      const response = await handleAdminSitePatch(
        buildRequest({ cookie: sessionCookie() }),
        id,
        doubles,
      );

      expect(response.status, JSON.stringify(id)).toBe(400);
      expect(await response.json(), JSON.stringify(id)).toEqual({ error: "invalid_request" });
    }
    expect(updater).not.toHaveBeenCalled();
  });

  it("answers 400 invalid_request when the body is not a multipart form", async () => {
    const doubles = authorized();
    const { updater } = doubles;

    const response = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), jsonBody: JSON.stringify(validPatch) }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
    expect(updater).not.toHaveBeenCalled();
  });

  it("refuses broken or empty patches with 400 invalid_site field errors", async () => {
    // Поле data — не строка, битый JSON, его нет вовсе или правка пуста: псевдополе form.
    for (const data of ["", "{not json", '"a string"']) {
      const doubles = authorized();
      const { updater } = doubles;

      const response = await handleAdminSitePatch(
        buildRequest({ cookie: sessionCookie(), fields: { data } }),
        SITE_ID,
        doubles,
      );

      expect(response.status, JSON.stringify(data)).toBe(400);
      expect(await response.json(), JSON.stringify(data)).toEqual({
        error: "invalid_site",
        errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
      });
      expect(updater, JSON.stringify(data)).not.toHaveBeenCalled();
    }

    const doubles = authorized();
    const { updater } = doubles;
    const empty = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify({}) } }),
      SITE_ID,
      doubles,
    );
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
    });

    // Чужое поле в правке — не наш контракт (strict-схема).
    const foreign = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify({ ...validPatch, source: "osm" }) },
      }),
      SITE_ID,
      authorized(),
    );
    expect(foreign.status).toBe(400);
    expect(updater).not.toHaveBeenCalled();
  });

  it("refuses a moved point outside the pilot city and accepts the border", async () => {
    const outside: SitePatch = { ...validPatch, location: { lon: 10, lat: 10 } };
    const doubles = authorized();
    const { updater } = doubles;

    const response = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(outside) } }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "location", reason: "outside_city", message: expect.any(String) }],
    });
    expect(updater).not.toHaveBeenCalled();

    // Границы включительно; правка без точки город не проверяет вовсе.
    const bbox = CITIES.minsk.bbox;
    const onBorder: SitePatch = { name: "Название админа", location: { lon: bbox.west, lat: bbox.south } };
    const borderless = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(onBorder) } }),
      SITE_ID,
      authorized(),
    );
    expect(borderless.status).toBe(200);

    const withoutPoint: SitePatch = { name: "Название админа" };
    const noPoint = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(withoutPoint) } }),
      SITE_ID,
      authorized(),
    );
    expect(noPoint.status).toBe(200);
  });

  it("answers 400 invalid_request for a bad photoAction and for a file sent with it", async () => {
    const doubles = authorized();
    const { updater } = doubles;

    const invalid = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validPatch), photoAction: "replace" },
      }),
      SITE_ID,
      doubles,
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "invalid_request" });

    const conflict = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: {
          data: JSON.stringify(validPatch),
          photo: new File([photoBytes], "site.jpg"),
          photoAction: "keep",
        },
      }),
      SITE_ID,
      authorized(),
    );
    expect(conflict.status).toBe(400);
    expect(await conflict.json()).toEqual({ error: "invalid_request" });
    expect(updater).not.toHaveBeenCalled();
  });

  it("answers 400 with a field error when the replacement photo is not accepted", async () => {
    const cases = [
      ["photo_type", "The photo is not a JPEG, PNG or WebP image."],
      ["photo_too_large", "The photo is over 8 MB."],
      ["photo_broken", "The photo is damaged."],
    ] as const;
    for (const [code, message] of cases) {
      const doubles = authorized();
      const { processor, updater } = doubles;
      processor.mockRejectedValue(new PhotoError(code, message));

      const response = await handleAdminSitePatch(
        buildRequest({
          cookie: sessionCookie(),
          fields: { data: JSON.stringify(validPatch), photo: new File([photoBytes], "site.jpg") },
        }),
        SITE_ID,
        doubles,
      );

      expect(response.status, code).toBe(400);
      expect(await response.json(), code).toEqual({
        error: "invalid_site",
        errors: [{ field: "photo", reason: code, message }],
      });
      expect(updater, code).not.toHaveBeenCalled();
    }
  });

  it("rejects a photo field that carries a file name instead of a file", async () => {
    const doubles = authorized();
    const { processor, updater } = doubles;

    const response = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validPatch), photo: "site.jpg" },
      }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "photo", reason: "photo_type", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(updater).not.toHaveBeenCalled();
  });

  it("rejects a photo over 8 MB before processing it", async () => {
    const doubles = authorized();
    const { processor, updater } = doubles;
    const big = new File([new Uint8Array(SITE_LIMITS.photoBytes + 1)], "site.jpg");

    const response = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validPatch), photo: big },
      }),
      SITE_ID,
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(updater).not.toHaveBeenCalled();
  });

  it("does not read a request that cannot hold anything but an oversized photo", async () => {
    const doubles = authorized();
    const { processor, updater } = doubles;

    const request = new Request(`${ORIGIN}/api/admin/sites/${SITE_ID}`, {
      method: "PATCH",
      // Поток, который никогда не отдаёт данные: если бы маршрут начал читать тело, тест завис бы.
      body: new ReadableStream<Uint8Array>({
        start() {},
      }),
      duplex: "half",
      headers: {
        origin: ORIGIN,
        host: "localhost:3000",
        "x-forwarded-proto": "http",
        cookie: sessionCookie(),
        "content-type": "multipart/form-data; boundary=----x",
        "content-length": String(SITE_LIMITS.photoBytes + 65 * 1024),
      },
    } as RequestInit);

    const response = await handleAdminSitePatch(request, SITE_ID, doubles);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(updater).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const doubles = authorized({
      updater: vi
        .fn<AdminSiteUpdater>()
        .mockRejectedValue(
          new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
        ),
    });

    const response = await handleAdminSitePatch(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(validPatch) } }),
      SITE_ID,
      doubles,
    );
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(body).toBe(JSON.stringify({ error: "database_unavailable" }));
    expect(body).not.toContain("secret");
  });

  it("answers 500 with a bare error when photo processing fails unexpectedly", async () => {
    const doubles = authorized();
    const { processor, updater } = doubles;
    processor.mockRejectedValue(new Error("libvips panic at /usr/lib/libvips.so"));

    const response = await handleAdminSitePatch(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validPatch), photo: new File([photoBytes], "site.jpg") },
      }),
      SITE_ID,
      doubles,
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe(JSON.stringify({ error: "internal_error" }));
    expect(body).not.toContain("libvips");
    expect(updater).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/admin/sites/[id]", () => {
  const buildDeleteRequest = (options: RequestOptions = {}): Request => {
    const { origin = ORIGIN, cookie } = options;
    const headers: Record<string, string> = {
      host: "localhost:3000",
      "x-forwarded-proto": "http",
    };
    if (origin !== null) {
      headers.origin = origin;
    }
    if (cookie !== undefined) {
      headers.cookie = cookie;
    }
    return new Request(`${ORIGIN}/api/admin/sites/${SITE_ID}`, { method: "DELETE", headers });
  };

  it("deletes the site and answers 204 without a body", async () => {
    const doubles = authorized();
    const { deleter } = doubles;

    const response = await handleAdminSiteDelete(buildDeleteRequest({ cookie: sessionCookie() }), SITE_ID, doubles);

    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(deleter).toHaveBeenCalledExactlyOnceWith(SITE_ID);
  });

  it("answers 404 when the deleter reports the site missing or already deleted", async () => {
    const doubles = authorized({ deleter: vi.fn<AdminSiteDeleter>().mockResolvedValue(false) });

    const response = await handleAdminSiteDelete(buildDeleteRequest({ cookie: sessionCookie() }), SITE_ID, doubles);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "site_not_found" });
  });

  it("answers 403 forbidden_origin without a matching Origin and deletes nothing", async () => {
    for (const origin of [null, "", "https://evil.example"]) {
      const doubles = authorized();
      const { deleter } = doubles;

      const response = await handleAdminSiteDelete(buildDeleteRequest({ origin, cookie: sessionCookie() }), SITE_ID, doubles);

      expect(response.status, String(origin)).toBe(403);
      expect(deleter, String(origin)).not.toHaveBeenCalled();
    }
  });

  it("answers 401 without a cookie or without env, and never caches the refusal", async () => {
    const cases: [string, string | undefined, Partial<Doubles>][] = [
      ["no cookie", undefined, {}],
      ["forged cookie", `${SESSION_COOKIE_NAME}=forged`, {}],
      ["env is not configured", sessionCookie(), { credentials: vi.fn(() => null) }],
    ];
    for (const [name, cookie, overrides] of cases) {
      const doubles = authorized(overrides);
      const { deleter } = doubles;

      const response = await handleAdminSiteDelete(buildDeleteRequest({ cookie }), SITE_ID, doubles);

      expect(response.status, name).toBe(401);
      expect(await response.json(), name).toEqual({ error: "unauthorized" });
      expect(response.headers.get("cache-control"), name).toBe("no-store");
      expect(deleter, name).not.toHaveBeenCalled();
    }
  });

  it("answers 400 invalid_request for a bad site id", async () => {
    const doubles = authorized();
    const { deleter } = doubles;

    const response = await handleAdminSiteDelete(buildDeleteRequest({ cookie: sessionCookie() }), "not-a-uuid", doubles);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
    expect(deleter).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const doubles = authorized({
      deleter: vi
        .fn<AdminSiteDeleter>()
        .mockRejectedValue(
          new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
        ),
    });

    const response = await handleAdminSiteDelete(buildDeleteRequest({ cookie: sessionCookie() }), SITE_ID, doubles);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(body).toBe(JSON.stringify({ error: "database_unavailable" }));
    expect(body).not.toContain("secret");
  });
});

import { PhotoError } from "@playgrounds/images";
import {
  CITIES,
  SITE_LIMITS,
  type SiteInput,
  type SiteSummary,
} from "@playgrounds/shared";
import { describe, expect, it, vi, type Mock } from "vitest";

import type { AdminCredentials } from "../../../../lib/admin/env";
import { createSessionToken, SESSION_COOKIE_NAME } from "../../../../lib/admin/session";
import type { PhotoProcessor } from "../../../../lib/siteForm";
import { handleAdminSitePost, type AdminSiteSaver } from "./route";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ORIGIN = "http://localhost:3000";
// Живое «сейчас»: замороженная дата устаревает вместе с 12-часовой сессией.
const NOW = Date.now();

const location = { lon: 27.57, lat: 53.905 };
const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const validData: SiteInput = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location,
  equipment: ["pull_up_bar", "parallel_bars"],
};

/** Площадка, как её возвращает createOwnSite: источник user, внешний идентификатор пуст. */
const createdSite: SiteSummary = {
  id: "223e4567-e89b-42d3-a456-426614174111",
  externalId: null,
  city: "minsk",
  name: "Турники у школы",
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
    return new Request(`${ORIGIN}/api/admin/sites`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: jsonBody,
    });
  }

  const form = new FormData();
  for (const [name, value] of Object.entries(fields ?? { data: JSON.stringify(validData) })) {
    form.append(name, value);
  }
  return new Request(`${ORIGIN}/api/admin/sites`, { method: "POST", headers, body: form });
};

type Doubles = {
  credentials: () => AdminCredentials | null;
  processor: Mock<PhotoProcessor>;
  saver: Mock<AdminSiteSaver>;
};

const deps = (): Doubles => {
  const processor = vi.fn<PhotoProcessor>();
  processor.mockResolvedValue({
    data: Buffer.from([0x52, 0x49, 0x46, 0x46]),
    width: 640,
    height: 480,
    mime: "image/webp",
  });
  const saver = vi.fn<AdminSiteSaver>();
  saver.mockResolvedValue(createdSite);
  return {
    credentials: () => ({ email: EMAIL, passwordHash: PASSWORD_HASH }),
    processor,
    saver,
  };
};

const sessionCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

const authorized = (overrides: Partial<Doubles> = {}): Doubles => ({ ...deps(), ...overrides });

describe("POST /api/admin/sites", () => {
  it("creates the site, returns it with 201 and never caches the answer", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;

    const response = await handleAdminSitePost(
      buildRequest({
        cookie: sessionCookie(),
        fields: {
          data: JSON.stringify(validData),
          photo: new File([photoBytes], "site.jpg"),
        },
      }),
      doubles,
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ site: createdSite });
    expect(processor).toHaveBeenCalledOnce();
    // Фото обработано до сохранения; наружу — площадка целиком.
    expect(saver).toHaveBeenCalledExactlyOnceWith(validData, {
      data: Buffer.from([0x52, 0x49, 0x46, 0x46]),
      width: 640,
      height: 480,
    });
  });

  it("accepts a site without a photo and without any antibot fields", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;

    // Ни website, ни elapsedMs: антибот публичной формы к админу не применяется (ADR 0010 §4).
    const response = await handleAdminSitePost(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(validData) } }),
      doubles,
    );

    expect(response.status).toBe(201);
    expect(processor).not.toHaveBeenCalled();
    expect(saver).toHaveBeenCalledExactlyOnceWith(validData, null);
  });

  it("answers 403 forbidden_origin without a matching Origin and saves nothing", async () => {
    for (const origin of [null, "", "https://evil.example"]) {
      const doubles = authorized();
      const { processor, saver } = doubles;

      const response = await handleAdminSitePost(
        buildRequest({ origin, cookie: sessionCookie() }),
        doubles,
      );

      expect(response.status, String(origin)).toBe(403);
      expect(await response.json(), String(origin)).toEqual({ error: "forbidden_origin" });
      expect(processor, String(origin)).not.toHaveBeenCalled();
      expect(saver, String(origin)).not.toHaveBeenCalled();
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
      const { saver } = doubles;

      const response = await handleAdminSitePost(buildRequest({ cookie }), doubles);

      expect(response.status, name).toBe(401);
      expect(await response.json(), name).toEqual({ error: "unauthorized" });
      // Отказ сессии тоже не оседает в кэшах (замечание критика TASK-45 — здесь с первого дня).
      expect(response.headers.get("cache-control"), name).toBe("no-store");
      expect(saver, name).not.toHaveBeenCalled();
    }
  });

  it("refuses invalid input with 400 invalid_site field errors and saves nothing", async () => {
    const cases: [string, unknown, { field: string; reason: string }[]][] = [
      ["an empty name", { ...validData, name: "   " }, [{ field: "name", reason: "required" }]],
      [
        "unknown equipment",
        { ...validData, equipment: ["trampoline"] },
        [{ field: "equipment", reason: "unknown_value" }],
      ],
      [
        "an impossible point",
        { ...validData, location: { lon: 27.57, lat: 95 } },
        [{ field: "location", reason: "invalid_value" }],
      ],
      ["a missing name", { location }, [{ field: "name", reason: "invalid" }]],
    ];
    for (const [name, data, expected] of cases) {
      const doubles = authorized();
      const { processor, saver } = doubles;

      const response = await handleAdminSitePost(
        buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(data) } }),
        doubles,
      );

      expect(response.status, name).toBe(400);
      expect(await response.json(), name).toEqual({
        error: "invalid_site",
        errors: expected.map((error) => ({ ...error, message: expect.any(String) })),
      });
      expect(processor, name).not.toHaveBeenCalled();
      expect(saver, name).not.toHaveBeenCalled();
    }

    // Поле data — не строка, битый JSON или его нет вовсе: отказ по псевдополю form.
    for (const data of ["", "{not json", '"a string"']) {
      const doubles = authorized();

      const response = await handleAdminSitePost(
        buildRequest({ cookie: sessionCookie(), fields: { data } }),
        doubles,
      );

      expect(response.status, JSON.stringify(data)).toBe(400);
      expect(await response.json(), JSON.stringify(data)).toEqual({
        error: "invalid_site",
        errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
      });
    }

    const withoutData = await handleAdminSitePost(
      buildRequest({ cookie: sessionCookie(), fields: { photo: new File([photoBytes], "site.jpg") } }),
      authorized(),
    );
    expect(withoutData.status).toBe(400);
  });

  it("refuses a point outside the pilot city with a field error", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;
    const outside: SiteInput = { ...validData, location: { lon: 10, lat: 10 } };

    const response = await handleAdminSitePost(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(outside) } }),
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "location", reason: "outside_city", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("accepts a point on the border of the city bbox", async () => {
    const doubles = authorized();
    const { saver } = doubles;
    const bbox = CITIES.minsk.bbox;
    const onBorder: SiteInput = {
      ...validData,
      location: { lon: bbox.west, lat: bbox.south },
    };

    const response = await handleAdminSitePost(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(onBorder) } }),
      doubles,
    );

    expect(response.status).toBe(201);
    expect(saver).toHaveBeenCalledExactlyOnceWith(onBorder, null);
  });

  it("answers 400 with a field error when the photo is not accepted", async () => {
    const cases = [
      ["photo_type", "The photo is not a JPEG, PNG or WebP image."],
      ["photo_too_large", "The photo is over 8 MB."],
      ["photo_broken", "The photo is damaged."],
    ] as const;
    for (const [code, message] of cases) {
      const doubles = authorized();
      const { processor, saver } = doubles;
      processor.mockRejectedValue(new PhotoError(code, message));

      const response = await handleAdminSitePost(
        buildRequest({
          cookie: sessionCookie(),
          fields: { data: JSON.stringify(validData), photo: new File([photoBytes], "site.jpg") },
        }),
        doubles,
      );

      expect(response.status, code).toBe(400);
      expect(await response.json(), code).toEqual({
        error: "invalid_site",
        errors: [{ field: "photo", reason: code, message }],
      });
      expect(saver, code).not.toHaveBeenCalled();
    }
  });

  it("rejects a photo field that carries a file name instead of a file", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;

    const response = await handleAdminSitePost(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validData), photo: "site.jpg" },
      }),
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "photo", reason: "photo_type", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("rejects a photo over 8 MB before processing it", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;
    const big = new File([new Uint8Array(SITE_LIMITS.photoBytes + 1)], "site.jpg");

    const response = await handleAdminSitePost(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validData), photo: big },
      }),
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("does not read a request that cannot hold anything but an oversized photo", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;

    const request = new Request(`${ORIGIN}/api/admin/sites`, {
      method: "POST",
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

    const response = await handleAdminSitePost(request, doubles);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_site",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 400 invalid_request when the body is not a multipart form", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;

    const response = await handleAdminSitePost(
      buildRequest({ cookie: sessionCookie(), jsonBody: JSON.stringify(validData) }),
      doubles,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const doubles = authorized();
    const { saver } = doubles;
    saver.mockRejectedValue(
      new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
    );

    const response = await handleAdminSitePost(
      buildRequest({ cookie: sessionCookie(), fields: { data: JSON.stringify(validData) } }),
      doubles,
    );
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(body).toBe(JSON.stringify({ error: "database_unavailable" }));
    expect(body).not.toContain("secret");
  });

  it("answers 500 with a bare error when photo processing fails unexpectedly", async () => {
    const doubles = authorized();
    const { processor, saver } = doubles;
    processor.mockRejectedValue(new Error("libvips panic at /usr/lib/libvips.so"));

    const response = await handleAdminSitePost(
      buildRequest({
        cookie: sessionCookie(),
        fields: { data: JSON.stringify(validData), photo: new File([photoBytes], "site.jpg") },
      }),
      doubles,
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe(JSON.stringify({ error: "internal_error" }));
    expect(body).not.toContain("libvips");
    expect(saver).not.toHaveBeenCalled();
  });
});

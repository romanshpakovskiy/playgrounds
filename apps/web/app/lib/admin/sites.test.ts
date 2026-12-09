import { CITIES, type SiteInput, type SiteSummary } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { sendSite, type SendSiteResult } from "./sites";

const location = { lon: 27.57, lat: 53.905 };

const input: SiteInput = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location,
  equipment: ["pull_up_bar"],
};

const createdSite: SiteSummary = {
  id: "223e4567-e89b-42d3-a456-426614174111",
  externalId: null,
  city: "minsk",
  name: "Турники у школы",
  location,
  equipment: ["pull_up_bar"],
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  photoId: null,
  source: "user",
};

const respond = (status: number, body: unknown) => {
  const send = vi.fn<typeof fetch>();
  send.mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  return send;
};

describe("sendSite", () => {
  it("posts the site as multipart form data and returns the created site", async () => {
    const send = respond(201, { site: createdSite });
    const photo = new File([new Uint8Array([0xff, 0xd8])], "site.jpg");

    const result = await sendSite(input, photo, send);

    expect(result).toEqual({ ok: true, site: createdSite });
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe("/api/admin/sites");
    expect(init?.method).toBe("POST");
    // Поле data — проверенные данные формы; фото — файлом.
    const body = init?.body as FormData;
    expect(JSON.parse(String(body.get("data")))).toEqual(input);
    expect(body.get("photo")).toBeInstanceOf(File);
  });

  it("adds no antibot fields: the admin route does not ask for them", async () => {
    const send = respond(201, { site: createdSite });

    await sendSite(input, null, send);

    const body = send.mock.calls[0]?.[1]?.body as FormData;
    expect([...body.keys()]).toEqual(["data"]);
  });

  it("validates the input before sending, with the public form field errors", async () => {
    const send = vi.fn<typeof fetch>();

    expect(await sendSite({ ...input, name: "   " }, null, send)).toEqual({
      ok: false,
      kind: "fields",
      errors: [expect.objectContaining({ field: "name", reason: "required" })],
    });
    // Сознательно неизвестный снаряд: тип входа узкий, а схема обязана отказать.
    const withUnknownEquipment = { ...input, equipment: ["trampoline"] } as unknown as SiteInput;
    expect(await sendSite(withUnknownEquipment, null, send)).toEqual({
      ok: false,
      kind: "fields",
      errors: [expect.objectContaining({ field: "equipment", reason: "unknown_value" })],
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses a point outside the pilot city before sending anything", async () => {
    const send = vi.fn<typeof fetch>();
    const outside = { ...input, location: { lon: 10, lat: 10 } };

    expect(await sendSite(outside, null, send)).toEqual({
      ok: false,
      kind: "fields",
      errors: [expect.objectContaining({ field: "location", reason: "outside_city" })],
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("accepts a point on the border of the city bbox", async () => {
    const bbox = CITIES.minsk.bbox;
    const onBorder = { ...input, location: { lon: bbox.west, lat: bbox.south } };
    const send = respond(201, { site: { ...createdSite, location: onBorder.location } });

    expect(await sendSite(onBorder, null, send)).toEqual({
      ok: true,
      site: { ...createdSite, location: onBorder.location },
    });
  });

  it("shows the field errors of a refused input", async () => {
    const send = respond(400, {
      error: "invalid_site",
      errors: [{ field: "name", reason: "required", message: "The name is required." }],
    });

    expect(await sendSite(input, null, send)).toEqual({
      ok: false,
      kind: "fields",
      errors: [{ field: "name", reason: "required", message: "The name is required." }],
    });
  });

  it("names every other kind of failure so the UI can explain it", async () => {
    const cases: [number, unknown, Extract<SendSiteResult, { ok: false }>["kind"]][] = [
      [401, { error: "unauthorized" }, "unauthorized"],
      [503, { error: "database_unavailable" }, "unavailable"],
      // 403 у браузерного клиента не бывает: Origin шлёт сам браузер.
      [403, { error: "forbidden_origin" }, "unavailable"],
    ];
    for (const [status, body, kind] of cases) {
      expect(await sendSite(input, null, respond(status, body)), String(status)).toEqual({
        ok: false,
        kind,
      });
    }
  });

  it("treats malformed answers and network failures as an unavailable service", async () => {
    expect(await sendSite(input, null, respond(201, { site: null }))).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(
      await sendSite(input, null, respond(400, { error: "invalid_proposal", errors: [] })),
    ).toEqual({ ok: false, kind: "unavailable" });

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sendSite(input, null, failing)).toEqual({ ok: false, kind: "unavailable" });
  });
});

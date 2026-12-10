import { SITE_LIMITS } from "@playgrounds/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import { nominatimReverse } from "./upstream";

/** Ответ апстрима с адресом — как Nominatim отдаёт при addressdetails=1. */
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

const withRoad = {
  road: "Социалистическая улица",
  house_number: "12",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("nominatimReverse", () => {
  it("asks the default Nominatim instance with the documented parameters", async () => {
    const send = respond(200, { address: withRoad });

    const result = await nominatimReverse(27.5615, 53.9045, send);

    expect(result).toEqual({ ok: true, address: "Социалистическая улица, 12" });
    const [url, init] = send.mock.calls[0] ?? [];
    const requested = url as URL;
    expect(requested.origin + requested.pathname).toBe(
      "https://nominatim.openstreetmap.org/reverse",
    );
    // Параметры — по политике и ADR 0013: формат, детали адреса, зум, русский язык.
    expect(Object.fromEntries(requested.searchParams)).toMatchObject({
      lon: "27.5615",
      lat: "53.9045",
      format: "jsonv2",
      addressdetails: "1",
      zoom: "18",
      "accept-language": "ru",
    });
    // Идентификация обязательна: User-Agent называет приложение.
    expect(new Headers(init?.headers).get("User-Agent")).toMatch(/^playgrounds-pilot\//);
  });

  it("follows the GEOCODER_URL override without any code change", async () => {
    vi.stubEnv("GEOCODER_URL", "https://geocoder.example/reverse");
    const send = respond(200, { address: withRoad });

    await nominatimReverse(27.56, 53.9, send);

    const [url] = send.mock.calls[0] ?? [];
    expect(`${(url as URL).origin}${(url as URL).pathname}`).toBe("https://geocoder.example/reverse");
  });

  it("composes the street with the house and keeps the street alone", async () => {
    expect(await nominatimReverse(1, 1, respond(200, { address: withRoad }))).toEqual({
      ok: true,
      address: "Социалистическая улица, 12",
    });
    expect(
      await nominatimReverse(1, 1, respond(200, { address: { road: "улица Кульман" } })),
    ).toEqual({ ok: true, address: "улица Кульман" });
    // Дом без улицы и пустой ответ — честное «не нашлось», не сбой.
    expect(
      await nominatimReverse(1, 1, respond(200, { address: { house_number: "36" } })),
    ).toEqual({ ok: true, address: null });
    expect(await nominatimReverse(1, 1, respond(200, { error: "Unable to geocode" }))).toEqual({
      ok: true,
      address: null,
    });
  });

  it("trims the address to the field limit", async () => {
    const road = "у".repeat(SITE_LIMITS.address + 10);
    const result = await nominatimReverse(1, 1, respond(200, { address: { road } }));

    expect(result).toEqual({ ok: true, address: road.slice(0, SITE_LIMITS.address) });
  });

  it("reports upstream failures: bad status and malformed body", async () => {
    expect(await nominatimReverse(1, 1, respond(503, {}))).toEqual({ ok: false });

    const broken = vi.fn<typeof fetch>();
    broken.mockResolvedValue(new Response("{not json", { status: 200 }));
    expect(await nominatimReverse(1, 1, broken)).toEqual({ ok: false });
  });

  it("gives up after the timeout when the upstream hangs", async () => {
    // Зависший апстрим: отказ приходит только по сигналу таймаута — как настоящий fetch.
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });

    const result = await nominatimReverse(1, 1, hanging, 30);

    expect(result).toEqual({ ok: false });
  });
});

import { CITIES } from "@playgrounds/shared";
import { describe, expect, it, vi, type Mock } from "vitest";

import { createGeocodeCache } from "../../../lib/geocode/cache";
import { createGeocodeRateLimiter } from "../../../lib/geocode/rateLimit";
import type { UpstreamResult } from "../../../lib/geocode/upstream";
import { handleGeocodeGet } from "./route";

const center = CITIES.minsk.center;

/** Рабочая точка в центре Минска — внутри bbox города пилота. */
const buildRequest = (lon: string, lat: string): Request =>
  new Request(`http://localhost:3000/api/geocode?lon=${lon}&lat=${lat}`, { method: "GET" });

type Doubles = {
  upstream: Mock<(lon: number, lat: number) => Promise<UpstreamResult>>;
  limiter: ReturnType<typeof createGeocodeRateLimiter>;
  cache: ReturnType<typeof createGeocodeCache>;
};

const deps = (overrides: Partial<Doubles> = {}): Doubles => ({
  upstream: vi.fn(async () => ({ ok: true, address: "Интернациональная улица, 36" }) as const),
  limiter: createGeocodeRateLimiter({ max: 20, windowMs: 60_000 }),
  cache: createGeocodeCache({ ttlMs: 10 * 60_000, maxEntries: 200 }),
  ...overrides,
});

describe("GET /api/geocode", () => {
  it("answers with the address and never caches it in intermediaries", async () => {
    const doubles = deps();

    const response = await handleGeocodeGet(
      buildRequest(String(center.lon), String(center.lat)),
      doubles,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ address: "Интернациональная улица, 36" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(doubles.upstream).toHaveBeenCalledExactlyOnceWith(center.lon, center.lat);
  });

  it("answers 200 with a null address when the street is not found", async () => {
    const doubles = deps({
      upstream: vi.fn(async () => ({ ok: true, address: null }) as const),
    });

    const response = await handleGeocodeGet(
      buildRequest(String(center.lon), String(center.lat)),
      doubles,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ address: null });
  });

  it("answers 400 for missing, malformed or out-of-range coordinates without calling upstream", async () => {
    const cases = [
      "",
      "abc",
      "181",
    ];
    for (const lon of cases) {
      const doubles = deps();

      const response = await handleGeocodeGet(buildRequest(lon, String(center.lat)), doubles);

      expect(response.status, String(lon)).toBe(400);
      expect(await response.json(), String(lon)).toEqual({ error: "invalid_request" });
      expect(doubles.upstream, String(lon)).not.toHaveBeenCalled();
    }

    const noLat = await handleGeocodeGet(buildRequest(String(center.lon), ""), deps());
    expect(noLat.status).toBe(400);
  });

  it("answers 400 for a point outside the pilot city without calling upstream", async () => {
    const doubles = deps();

    const response = await handleGeocodeGet(buildRequest("10", "50"), doubles);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
    expect(doubles.upstream).not.toHaveBeenCalled();
  });

  it("serves the second call for a nearby point from the cache", async () => {
    const doubles = deps();

    // Два клика в радиусе ~1 м: округление до 4 знаков кладёт их в одну запись.
    const first = await handleGeocodeGet(buildRequest("27.56151", "53.90451"), doubles);
    const second = await handleGeocodeGet(buildRequest("27.56152", "53.90452"), doubles);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ address: "Интернациональная улица, 36" });
    expect(doubles.upstream).toHaveBeenCalledOnce();
  });

  it("caches the honest null too: a nearby repeat does not call upstream again", async () => {
    const doubles = deps({
      upstream: vi.fn(async () => ({ ok: true, address: null }) as const),
    });

    await handleGeocodeGet(buildRequest(String(center.lon), String(center.lat)), doubles);
    await handleGeocodeGet(buildRequest(String(center.lon), String(center.lat)), doubles);

    expect(doubles.upstream).toHaveBeenCalledOnce();
  });

  it("answers 429 with Retry-After when the politeness limit is exhausted", async () => {
    const doubles = deps({
      limiter: createGeocodeRateLimiter({ max: 1, windowMs: 60_000 }),
    });

    const first = await handleGeocodeGet(
      buildRequest(String(center.lon - 0.001), String(center.lat)),
      doubles,
    );
    const second = await handleGeocodeGet(
      buildRequest(String(center.lon), String(center.lat)),
      doubles,
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await second.json()).toEqual({ error: "geocode_limit" });
    // Первый запрос до апстрима дошёл, второй был остановлен лимитом.
    expect(doubles.upstream).toHaveBeenCalledOnce();
  });

  it("answers 502 when the upstream fails and does not cache the failure", async () => {
    const doubles = deps({
      upstream: vi.fn(async () => ({ ok: false }) as const),
    });

    const response = await handleGeocodeGet(
      buildRequest(String(center.lon), String(center.lat)),
      doubles,
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "geocoder_unavailable" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    // Сбой не закрепляется: следующая попытка снова идёт к апстриму.
    await handleGeocodeGet(buildRequest(String(center.lon), String(center.lat)), doubles);
    expect(doubles.upstream).toHaveBeenCalledTimes(2);
  });

  it("never stores the answer in intermediaries, whatever it answers", async () => {
    const responses = [
      await handleGeocodeGet(buildRequest(String(center.lon), String(center.lat)), deps()),
      await handleGeocodeGet(buildRequest("abc", String(center.lat)), deps()),
      await handleGeocodeGet(buildRequest("10", "50"), deps()),
    ];
    for (const response of responses) {
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });
});

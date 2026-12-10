import { geocodeQuerySchema, isWithinPilotCity } from "@playgrounds/shared";

import { createGeocodeCache, type GeocodeCache } from "../../../lib/geocode/cache";
import {
  createGeocodeRateLimiter,
  type GeocodeRateLimiter,
} from "../../../lib/geocode/rateLimit";
import { nominatimReverse, type UpstreamResult } from "../../../lib/geocode/upstream";
import { clientIp } from "../../../lib/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status: number, headers?: Record<string, string>): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });

/** Вежливость к общему инстансу Nominatim: ~20 запросов в минуту с одного адреса (ADR 0013 §2). */
const GEOCODE_LIMIT = { max: 20, windowMs: 60_000 } as const;
/** Кэш округлённых точек: соседние клики не дергают апстрим (ADR 0013 §2). */
const GEOCODE_CACHE = { ttlMs: 10 * 60_000, maxEntries: 200 } as const;

export type GeocodeRouteDependencies = {
  upstream: (lon: number, lat: number) => Promise<UpstreamResult>;
  limiter: GeocodeRateLimiter;
  cache: GeocodeCache;
};

// Один набор на инстанс: счётчики и кэш живут в памяти процесса.
const defaultDependencies: GeocodeRouteDependencies = {
  upstream: (lon, lat) => nominatimReverse(lon, lat),
  limiter: createGeocodeRateLimiter(GEOCODE_LIMIT),
  cache: createGeocodeCache(GEOCODE_CACHE),
};

/** Кэш-ключ: точка, округлённая до 4 знаков (≈10 м), — соседние клики бьют в одну запись. */
const cacheKeyOf = (lon: number, lat: number): string => `${lon.toFixed(4)}:${lat.toFixed(4)}`;

/**
 * Автоопределение адреса по выбранной точке (ADR 0013): публичный прокси к
 * Nominatim. Порядок: схема координат → границы города пилота (вне Минска адреса
 * не ищем, апстрим не вызывается) → вежливый in-memory лимит → кэш округлённых
 * точек → один запрос к апстриму. Ответ — 200 `{ address }` (`null` — улицы не
 * нашлось); все ответы не кэшируются посредниками, наружу уходят только коды.
 */
export async function handleGeocodeGet(
  request: Request,
  deps: GeocodeRouteDependencies = defaultDependencies,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const query = geocodeQuerySchema.safeParse({
    lon: params.get("lon"),
    lat: params.get("lat"),
  });
  if (!query.success) {
    return json({ error: "invalid_request" }, 400);
  }
  const { lon, lat } = query.data;

  // Вне города пилота адрес не ищем: строка площадки живёт с city = minsk,
  // а прямоугольник общий с импортом OSM и картой (ADR 0008 §1, 0013 §2).
  if (!isWithinPilotCity({ lon, lat })) {
    return json({ error: "invalid_request" }, 400);
  }

  // Ключ — адрес посетителя, но только в памяти окна: ни в базу, ни в логи
  // (ADR 0013 §2 — заявлению политики это не противоречит).
  const limit = deps.limiter.take(clientIp(request));
  if (!limit.allowed) {
    return json({ error: "geocode_limit" }, 429, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const cacheKey = cacheKeyOf(lon, lat);
  const cached = deps.cache.get(cacheKey);
  if (cached !== undefined) {
    return json({ address: cached }, 200);
  }

  const result = await deps.upstream(lon, lat);
  if (!result.ok) {
    // Сбой и таймаут апстрима не кэшируются: минутная неисправность не закрепляется.
    return json({ error: "geocoder_unavailable" }, 502);
  }
  deps.cache.set(cacheKey, result.address);
  return json({ address: result.address }, 200);
}

export async function GET(request: Request): Promise<Response> {
  return handleGeocodeGet(request);
}

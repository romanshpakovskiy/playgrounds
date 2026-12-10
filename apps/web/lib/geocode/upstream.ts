import { geocodeUpstreamBodySchema, SITE_LIMITS } from "@playgrounds/shared";

/** Публичный инстанс Nominatim по умолчанию; замена — GEOCODER_URL без правки кода (ADR 0013 §1). */
const DEFAULT_GEOCODER_URL = "https://nominatim.openstreetmap.org/reverse";

/** Политика Nominatim требует представляться: приложение обязано назвать себя.
 *  Заголовок обязан быть латиницей: HTTP-заголовки не принимают кириллицу. */
const UPSTREAM_USER_AGENT = "playgrounds-pilot/1.0 (public map of outdoor gyms)";

/** Что ответил апстрим: адрес, честное «не нашлось» или сбой — маршрут ответит 502. */
export type UpstreamResult = { ok: true; address: string | null } | { ok: false };

/**
 * Один обратный запрос к Nominatim по координатам выбранной точки. Уходит только
 * пара координат: ни адреса посетителя, ни чего-либо о нём (ADR 0013 §2).
 * `send` передаётся параметром — тестам не нужен настоящий fetch; таймаут —
 * родной `AbortSignal.timeout`.
 */
export const nominatimReverse = async (
  lon: number,
  lat: number,
  send: typeof fetch = fetch,
  timeoutMs = 3000,
): Promise<UpstreamResult> => {
  const url = new URL(process.env.GEOCODER_URL ?? DEFAULT_GEOCODER_URL);
  url.searchParams.set("lon", String(lon));
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("zoom", "18");
  url.searchParams.set("accept-language", "ru");

  try {
    const response = await send(url, {
      headers: { "User-Agent": UPSTREAM_USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { ok: false };
    }
    const parsed = geocodeUpstreamBodySchema.safeParse(await response.json());
    if (!parsed.success) {
      // Негодный ответ апстрима — его сбой, а не «не нашлось».
      return { ok: false };
    }
    const road = parsed.data.address?.road?.trim() ?? "";
    const house = parsed.data.address?.house_number?.trim() ?? "";
    // Дом без улицы адресом не считается.
    const composed = road ? (house ? `${road}, ${house}` : road) : "";
    if (!composed) {
      return { ok: true, address: null };
    }
    return { ok: true, address: composed.slice(0, SITE_LIMITS.address) };
  } catch {
    // Таймаут, сеть, отмена — маршруту достаточно знать, что апстрим не ответил.
    return { ok: false };
  }
};

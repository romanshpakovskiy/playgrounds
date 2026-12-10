import { geocodeResponseSchema, type Coordinate } from "@playgrounds/shared";

/**
 * Клиент автоопределения адреса (ADR 0013 §3): один запрос на выбранную точку.
 * «Не нашлось» и любой сбой для формы одно и то же — тихий `null`: адрес —
 * удобство, а не обязательный шаг, форма решает сама, что с этим делать.
 * `send` передаётся параметром — тестам не нужен настоящий fetch.
 */
export const fetchAddress = async (
  location: Coordinate,
  send: typeof fetch = fetch,
): Promise<string | null> => {
  const query = new URLSearchParams({
    lon: String(location.lon),
    lat: String(location.lat),
  });
  try {
    const response = await send(`/api/geocode?${query.toString()}`, { method: "GET" });
    if (!response.ok) {
      return null;
    }
    const parsed = geocodeResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.address : null;
  } catch {
    return null;
  }
};

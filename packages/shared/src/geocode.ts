import { z } from "zod";

import { latitudeSchema, longitudeSchema } from "./geo";
import { SITE_LIMITS } from "./proposals";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

/**
 * Запрос `GET /api/geocode` — координаты выбранной на карте точки, как их шлёт
 * браузер: строками query. Проверяется общей схемой координат (границы широты
 * и долготы), город пилота — уже на маршруте.
 */
export const geocodeQuerySchema = z
  .object({
    lon: z.preprocess(emptyToUndefined, z.coerce.number().pipe(longitudeSchema)),
    lat: z.preprocess(emptyToUndefined, z.coerce.number().pipe(latitudeSchema)),
  })
  .strict();
export type GeocodeQuery = z.infer<typeof geocodeQuerySchema>;

/**
 * Ответ `GET /api/geocode`: адрес «улица + дом» по точке. `null` — улицы не
 * нашлось; пустой строки не бывает: адрес либо есть, либо его нет.
 */
export const geocodeResponseSchema = z
  .object({ address: z.string().min(1).max(SITE_LIMITS.address).nullable() })
  .strict();
export type GeocodeResponse = z.infer<typeof geocodeResponseSchema>;

/**
 * Тело ответа reverse-запроса Nominatim: из него берутся только улица и номер
 * дома (ADR 0013 §1). display_name и имя ближайшего POI не используются — в поле
 * адреса нужна «улица и дом». Nominatim при пустом результате отдаёт объект с
 * полем error — адреса в нём нет, это честное «не нашлось», а не сбой. Схема
 * живёт в общем пакете: весь Zod — здесь, apps/web его не тянет.
 */
export const geocodeUpstreamBodySchema = z
  .object({
    address: z
      .object({ road: z.string().optional(), house_number: z.string().optional() })
      .optional(),
  })
  .passthrough();
export type GeocodeUpstreamBody = z.infer<typeof geocodeUpstreamBodySchema>;

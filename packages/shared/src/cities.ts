import { z } from "zod";

import type { Coordinate } from "./geo";

export const cityKeySchema = z.enum(["minsk"]);
export type CityKey = z.infer<typeof cityKeySchema>;

export const CITIES = {
  minsk: {
    label: "Минск",
    /** Имя города в адресах сторонних сервисов, например 2ГИС. */
    slug: "minsk",
    center: { lon: 27.5615, lat: 53.9045 },
    bbox: { south: 53.8, west: 27.3, north: 54, east: 27.7 },
  },
} as const satisfies Record<CityKey, unknown>;

/**
 * Точка в пределах города пилота: границы включительно (ADR 0008). Прямоугольник —
 * тот же, по которому работает импорт OSM, поэтому один источник границы оставляет
 * клиента и сервер в согласии: клиент не пропустит то, что отклонит сервер.
 */
export const isWithinPilotCity = (location: Coordinate): boolean => {
  const { south, west, north, east } = CITIES.minsk.bbox;
  return (
    location.lon >= west &&
    location.lon <= east &&
    location.lat >= south &&
    location.lat <= north
  );
};

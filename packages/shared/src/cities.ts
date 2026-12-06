import { z } from "zod";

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

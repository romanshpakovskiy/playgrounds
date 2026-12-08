import { describe, expect, it } from "vitest";

import { CITIES, isWithinPilotCity } from "./cities";

const bbox = CITIES.minsk.bbox;

describe("isWithinPilotCity", () => {
  it("accepts the city center and the borders of the bbox", () => {
    expect(isWithinPilotCity(CITIES.minsk.center)).toBe(true);
    // Границы включительно: угол прямоугольника — всё ещё город.
    expect(isWithinPilotCity({ lon: bbox.west, lat: bbox.south })).toBe(true);
    expect(isWithinPilotCity({ lon: bbox.east, lat: bbox.north })).toBe(true);
  });

  it("rejects points beyond each side of the bbox", () => {
    expect(isWithinPilotCity({ lon: bbox.west - 0.001, lat: 53.9 })).toBe(false);
    expect(isWithinPilotCity({ lon: bbox.east + 0.001, lat: 53.9 })).toBe(false);
    expect(isWithinPilotCity({ lon: 27.5, lat: bbox.south - 0.001 })).toBe(false);
    expect(isWithinPilotCity({ lon: 27.5, lat: bbox.north + 0.001 })).toBe(false);
    // Совсем чужие координаты — тоже вне города: грубые ошибки отсекаются сразу.
    expect(isWithinPilotCity({ lon: 10, lat: 10 })).toBe(false);
  });
});

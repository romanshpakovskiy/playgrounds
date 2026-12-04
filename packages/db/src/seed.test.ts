import { CITIES, EQUIPMENT_VALUES, osmSiteInputSchema } from "@playgrounds/shared";
import { describe, expect, it } from "vitest";

import { SEED_SITES } from "./seed";

const center = CITIES.minsk.center;

/** Расстояние по прямой, метры (по формуле гаверсинусов). */
const distanceMeters = (a: { lon: number; lat: number }, b: { lon: number; lat: number }): number => {
  const radius = 6_371_000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(h));
};

describe("SEED_SITES", () => {
  it("holds valid sites with unique ids of the pilot city", () => {
    const ids = SEED_SITES.map((site) => site.externalId);

    for (const site of SEED_SITES) {
      expect(osmSiteInputSchema.parse(site)).toEqual(site);
      expect(site.city).toBe("minsk");
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never collides with real OSM objects", () => {
    for (const site of SEED_SITES) {
      const numericId = Number(site.externalId.split("/")[1]);
      expect(numericId).toBeGreaterThanOrEqual(9_000_000_000);
    }
  });

  it("keeps every site inside the city bounds and most of them near the centre", () => {
    const { south, west, north, east } = CITIES.minsk.bbox;
    let nearCentre = 0;

    for (const site of SEED_SITES) {
      const { lon, lat } = site.location;
      expect(lon).toBeGreaterThan(west);
      expect(lon).toBeLessThan(east);
      expect(lat).toBeGreaterThan(south);
      expect(lat).toBeLessThan(north);
      if (distanceMeters(center, site.location) <= 1_000) {
        nearCentre += 1;
      }
    }

    // Стартовый экран карты и список на странице «О проекте» берут площадки у центра.
    expect(nearCentre).toBeGreaterThanOrEqual(3);
    expect(SEED_SITES.length).toBeGreaterThanOrEqual(6);
  });

  it("covers every equipment type and a site without equipment", () => {
    const used = new Set(SEED_SITES.flatMap((site) => site.equipment));

    expect([...used].sort()).toEqual([...EQUIPMENT_VALUES].sort());
    expect(SEED_SITES.some((site) => site.equipment.length === 0)).toBe(true);
  });
});

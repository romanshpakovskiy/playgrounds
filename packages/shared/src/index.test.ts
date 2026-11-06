import { describe, expect, it } from "vitest";

import {
  BOOLEAN_EQUIPMENT_TAGS,
  CITIES,
  EQUIPMENT_VALUES,
  FITNESS_STATION_EQUIPMENT,
  cityKeySchema,
  coordinateSchema,
  defaultLocale,
  equipmentSchema,
  messages,
  nearbyQuerySchema,
  osmExternalIdSchema,
  osmSiteInputSchema,
  overpassResponseSchema,
  siteSchema,
  translate,
} from "./index";

describe("coordinateSchema", () => {
  it("keeps longitude and latitude in explicit (lon, lat) order", () => {
    expect(coordinateSchema.parse({ lon: 27.5615, lat: 53.9045 })).toEqual({
      lon: 27.5615,
      lat: 53.9045,
    });
  });

  it("rejects out-of-range coordinates", () => {
    expect(() => coordinateSchema.parse({ lon: 181, lat: 53.9 })).toThrow();
    expect(() => coordinateSchema.parse({ lon: 27.5, lat: -91 })).toThrow();
  });
});

describe("nearbyQuerySchema", () => {
  it("coerces URL parameters and applies safe defaults", () => {
    expect(nearbyQuerySchema.parse({ lon: "27.5615", lat: "53.9045" })).toEqual({
      lon: 27.5615,
      lat: 53.9045,
      radius: 3_000,
      limit: 50,
    });
  });

  it("rejects missing coordinates and excessive radius", () => {
    expect(() => nearbyQuerySchema.parse({ lat: "53.9" })).toThrow();
    expect(() =>
      nearbyQuerySchema.parse({ lon: "27.5", lat: "53.9", radius: "10001" }),
    ).toThrow();
  });
});

describe("overpassResponseSchema", () => {
  it("accepts node coordinates and way/relation centers", () => {
    const response = overpassResponseSchema.parse({
      elements: [
        { type: "node", id: 1, lat: 53.9, lon: 27.5, tags: { leisure: "fitness_station" } },
        { type: "way", id: 2, center: { lat: 53.91, lon: 27.51 } },
        { type: "relation", id: 3, center: { lat: 53.92, lon: 27.52 } },
      ],
    });

    expect(response.elements).toHaveLength(3);
  });

  it("rejects non-node elements without a center and invalid coordinates", () => {
    expect(() =>
      overpassResponseSchema.parse({ elements: [{ type: "way", id: 2 }] }),
    ).toThrow();
    expect(() =>
      overpassResponseSchema.parse({
        elements: [{ type: "node", id: 1, lat: 100, lon: 27.5 }],
      }),
    ).toThrow();
  });
});

describe("i18n", () => {
  it("uses Russian messages from the first day", () => {
    expect(defaultLocale).toBe("ru");
    expect(messages["app.title"]).toBe("Playgrounds");
    expect(messages["map.attribution"]).toContain("OpenStreetMap");
    expect(translate("app.pilot")).toBe(messages["app.pilot"]);
  });
});

describe("boundary validation", () => {
  it("rejects non-finite coordinates and unknown fields", () => {
    expect(() => coordinateSchema.parse({ lon: Number.NaN, lat: 53.9 })).toThrow();
    expect(() =>
      coordinateSchema.parse({ lon: 27.5, lat: Number.POSITIVE_INFINITY }),
    ).toThrow();
    expect(() =>
      coordinateSchema.parse({ lon: 27.5, lat: 53.9, altitude: 200 }),
    ).toThrow();
  });

  it("rejects empty, malformed and fractional numeric URL parameters", () => {
    expect(() => nearbyQuerySchema.parse({ lon: "", lat: "53.9" })).toThrow();
    expect(() => nearbyQuerySchema.parse({ lon: "27.5", lat: "north" })).toThrow();
    expect(() =>
      nearbyQuerySchema.parse({ lon: "27.5", lat: "53.9", radius: "10.5" }),
    ).toThrow();
    expect(() =>
      nearbyQuerySchema.parse({ lon: "27.5", lat: "53.9", unsupported: "1" }),
    ).toThrow();
  });

  it("applies defaults for optional Overpass tags and rejects malformed tags", () => {
    const response = overpassResponseSchema.parse({
      elements: [{ type: "node", id: 1, lat: 53.9, lon: 27.5 }],
    });

    expect(response.elements[0]?.tags).toEqual({});
    expect(() =>
      overpassResponseSchema.parse({
        elements: [{ type: "node", id: 0, lat: 53.9, lon: 27.5 }],
      }),
    ).toThrow();
    expect(() =>
      overpassResponseSchema.parse({
        elements: [
          { type: "node", id: 1, lat: 53.9, lon: 27.5, tags: { leisure: 42 } },
        ],
      }),
    ).toThrow();
  });
});

describe("equipment", () => {
  it("accepts every declared equipment value and rejects unknown values", () => {
    for (const equipment of EQUIPMENT_VALUES) {
      expect(equipmentSchema.parse(equipment)).toBe(equipment);
    }
    expect(() => equipmentSchema.parse("unknown")).toThrow();
  });

  it("keeps all OSM mappings within the declared equipment vocabulary", () => {
    for (const equipment of [
      ...Object.values(FITNESS_STATION_EQUIPMENT),
      ...Object.values(BOOLEAN_EQUIPMENT_TAGS),
    ]) {
      expect(equipmentSchema.parse(equipment)).toBe(equipment);
    }
  });
});

describe("cities", () => {
  it("supports Minsk with valid center and bounds", () => {
    expect(cityKeySchema.parse("minsk")).toBe("minsk");
    expect(coordinateSchema.parse(CITIES.minsk.center)).toEqual(CITIES.minsk.center);
    expect(CITIES.minsk.bbox.south).toBeLessThan(CITIES.minsk.bbox.north);
    expect(CITIES.minsk.bbox.west).toBeLessThan(CITIES.minsk.bbox.east);
    expect(() => cityKeySchema.parse("grodno")).toThrow();
  });
});

describe("site schemas", () => {
  const location = { lon: 27.5615, lat: 53.9045 };

  it("accepts canonical OSM external IDs", () => {
    for (const id of ["node/1", "way/42", "relation/100"]) {
      expect(osmExternalIdSchema.parse(id)).toBe(id);
    }
    for (const id of ["1", "node", "node/abc", "node/1/extra"]) {
      expect(() => osmExternalIdSchema.parse(id)).toThrow();
    }
  });

  it("validates a public site DTO", () => {
    const site = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      externalId: "node/1",
      city: "minsk",
      name: null,
      location,
      equipment: ["pull_up_bar"],
      distanceMeters: 0,
    };

    expect(siteSchema.parse(site)).toEqual(site);
    expect(() => siteSchema.parse({ ...site, distanceMeters: -1 })).toThrow();
    expect(() => siteSchema.parse({ ...site, equipment: ["unknown"] })).toThrow();
    expect(() => siteSchema.parse({ ...site, internal: true })).toThrow();
  });

  it("validates normalized OSM input and string-only source tags", () => {
    const input = {
      externalId: "way/42",
      city: "minsk",
      name: "Площадка",
      location,
      equipment: ["parallel_bars"],
      sourceTags: { leisure: "fitness_station" },
    };

    expect(osmSiteInputSchema.parse(input)).toEqual(input);
    expect(() =>
      osmSiteInputSchema.parse({ ...input, sourceTags: { leisure: 42 } }),
    ).toThrow();
  });
});

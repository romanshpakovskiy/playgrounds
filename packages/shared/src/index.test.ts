import { describe, expect, it } from "vitest";

import {
  coordinateSchema,
  defaultLocale,
  messages,
  nearbyQuerySchema,
  overpassResponseSchema,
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
  });
});

import { describe, expect, it } from "vitest";

import {
  BOOLEAN_EQUIPMENT_TAGS,
  CITIES,
  EQUIPMENT_VALUES,
  FITNESS_STATION_EQUIPMENT,
  bboxQuerySchema,
  bboxSchema,
  cityKeySchema,
  coordinateSchema,
  defaultLocale,
  equipmentFilterSchema,
  equipmentSchema,
  formatMessage,
  messages,
  nearbyQuerySchema,
  osmExternalIdSchema,
  osmSiteInputSchema,
  overpassResponseSchema,
  siteSchema,
  siteSummarySchema,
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

  it("provides loading, error, empty and geolocation user-facing strings", () => {
    for (const key of [
      "map.state.loading",
      "map.state.error",
      "map.state.empty",
      "map.state.mapError",
      "map.state.reload",
      "map.geolocation.unsupported",
      "map.geolocation.denied",
      "map.geolocation.reset",
      "map.controls.filters",
      "map.controls.myLocation",
      "map.details.title",
      "map.details.openInOsm",
      "map.details.route.yandex",
      "map.details.route.twogis",
      "map.details.route.google",
      "map.details.report",
      "map.details.coordinates",
      "map.details.empty",
      "app.mapStatus",
      "app.privacyLink",
      "app.termsLink",
    ] as const) {
      expect(typeof messages[key]).toBe("string");
      expect(messages[key].length).toBeGreaterThan(0);
    }
  });
});

describe("game i18n", () => {
  it("provides every user-facing string of the pull-up game in Russian", () => {
    for (const key of [
      "game.title",
      "game.description",
      "game.howToPlay",
      "game.backToMap",
      "game.hint.start",
      "game.scene.label",
      "game.score.label",
      "game.score.value",
      "game.grip.label",
      "game.grip.value",
      "game.best.label",
      "game.best.value",
      "game.stumble.text",
      "game.stumble.announcement",
      "game.roundOver.title",
      "game.roundOver.announcement",
      "game.roundOver.announcementNewBest",
      "game.roundOver.newBest",
      "game.roundOver.restart",
      "game.link.play",
      "game.link.full",
    ] as const) {
      expect(messages[key].length).toBeGreaterThan(0);
      // Пользовательские строки — на русском: в каждой есть кириллица.
      expect(messages[key]).toMatch(/[а-яё]/i);
    }
  });

  it("names the controls the way the game rules do", () => {
    expect(messages["game.hint.start"]).toBe("Кликни, чтобы подтянуться");
    expect(messages["game.roundOver.newBest"]).toBe("Новый рекорд!");
    expect(messages["game.roundOver.restart"]).toBe("Ещё раз");
    expect(messages["game.score.label"]).toBe("Подтягиваний");
    expect(messages["game.grip.label"]).toBe("Хват");
    expect(messages["game.best.label"]).toBe("Рекорд");
  });

  it("keeps the compact link label inside the full one for voice control", () => {
    expect(messages["game.link.full"]).toContain(messages["game.link.play"]);
  });
});

describe("formatMessage", () => {
  it("substitutes numbers and strings into placeholders", () => {
    expect(formatMessage("game.grip.value", { grip: 2, total: 3 })).toBe("Хват: 2 из 3");
    expect(formatMessage("game.score.value", { count: 12 })).toBe("Подтягиваний: 12");
    expect(
      formatMessage("game.stumble.announcement", {
        grip: formatMessage("game.grip.value", { grip: 1, total: 3 }),
      }),
    ).toBe("Сбой! Хват: 1 из 3");
  });

  it("returns a message without placeholders untouched", () => {
    expect(formatMessage("game.roundOver.restart", {})).toBe(messages["game.roundOver.restart"]);
    expect(translate("game.title")).toBe(formatMessage("game.title", {}));
  });

  it("leaves a placeholder in place when its parameter is missing", () => {
    expect(formatMessage("game.score.value", {})).toBe("Подтягиваний: {count}");
    expect(formatMessage("game.grip.value", { grip: 2 })).toBe("Хват: 2 из {total}");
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

  it("gives every equipment value a filter label", () => {
    for (const equipment of EQUIPMENT_VALUES) {
      expect(messages[`map.filter.${equipment}` as keyof typeof messages]).toBeTruthy();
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

  it("validates a site summary without distanceMeters", () => {
    const summary = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      externalId: "node/1",
      city: "minsk",
      name: null,
      location,
      equipment: ["pull_up_bar"],
    };

    expect(siteSummarySchema.parse(summary)).toEqual(summary);
    expect(() =>
      siteSummarySchema.parse({ ...summary, distanceMeters: 0 }),
    ).toThrow();
  });
});

describe("bbox schemas", () => {
  const bbox = { west: "27.3", south: "53.8", east: "27.7", north: "54" };

  it("coerces URL parameters and keeps (lon, lat) field names", () => {
    expect(bboxSchema.parse(bbox)).toEqual({
      west: 27.3,
      south: 53.8,
      east: 27.7,
      north: 54,
    });
  });

  it("rejects inverted or missing bounds", () => {
    expect(() => bboxSchema.parse({ ...bbox, west: "27.7", east: "27.3" })).toThrow();
    expect(() => bboxSchema.parse({ ...bbox, south: "54", north: "53.8" })).toThrow();
    expect(() => bboxSchema.parse({ south: "53.8", east: "27.7", north: "54" })).toThrow();
  });

  it("parses equipment filter, limit and defaults in bboxQuerySchema", () => {
    expect(
      bboxQuerySchema.parse({
        ...bbox,
        equipment: "pull_up_bar,parallel_bars",
      }),
    ).toEqual({
      west: 27.3,
      south: 53.8,
      east: 27.7,
      north: 54,
      equipment: ["pull_up_bar", "parallel_bars"],
      limit: 200,
    });
  });

  it("treats empty equipment as no filter and rejects unknown equipment", () => {
    expect(bboxQuerySchema.parse({ ...bbox, equipment: "" }).equipment).toBeUndefined();
    expect(() =>
      bboxQuerySchema.parse({ ...bbox, equipment: "unknown" }),
    ).toThrow();
  });

  it("rejects excessive limit", () => {
    expect(() =>
      bboxQuerySchema.parse({ ...bbox, limit: "501" }),
    ).toThrow();
  });

  it("equipmentFilterSchema accepts declared values only", () => {
    expect(equipmentFilterSchema.parse(["pull_up_bar", "rings"])).toEqual([
      "pull_up_bar",
      "rings",
    ]);
    expect(() => equipmentFilterSchema.parse(["unknown"])).toThrow();
  });
});

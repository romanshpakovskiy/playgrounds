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
  detectPhotoFormat,
  equipmentFilterSchema,
  equipmentSchema,
  formatMessage,
  messages,
  nearbyQuerySchema,
  osmExternalIdSchema,
  osmSiteInputSchema,
  overpassResponseSchema,
  photoIdSchema,
  photoSchema,
  proposalCreatedSchema,
  proposalErrorsSchema,
  proposalSchema,
  SITE_LIMITS,
  siteIdSchema,
  siteInputSchema,
  sitePatchSchema,
  siteSchema,
  siteSummarySchema,
  toProposalFieldErrors,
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
      "map.details.description",
      "map.details.openInOsm",
      "map.details.route.yandex",
      "map.details.route.twogis",
      "map.details.route.google",
      "map.details.report",
      "map.details.coordinates",
      "map.card.details",
      "map.youAreHere",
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
      description: null,
      address: null,
      photoId: null,
      source: "osm",
      distanceMeters: 0,
    };

    expect(siteSchema.parse(site)).toEqual(site);
    expect(() => siteSchema.parse({ ...site, distanceMeters: -1 })).toThrow();
    expect(() => siteSchema.parse({ ...site, equipment: ["unknown"] })).toThrow();
    expect(() => siteSchema.parse({ ...site, internal: true })).toThrow();
    expect(() => siteSchema.parse({ ...site, source: "wikidata" })).toThrow();
  });

  it("validates a site added in the app: no external id, source user", () => {
    const site = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      externalId: null,
      city: "minsk",
      name: "Турники у школы",
      location,
      equipment: ["pull_up_bar"],
      description: "Два турника и брусья.",
      address: "ул. Школьная, 21",
      photoId: "223e4567-e89b-42d3-a456-426614174000",
      source: "user",
    };

    expect(siteSummarySchema.parse(site)).toEqual(site);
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
      description: null,
      address: null,
      photoId: null,
      source: "osm",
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

describe("site form schemas", () => {
  const location = { lon: 27.57, lat: 53.905 };

  it("siteInputSchema fills the optional fields and trims the name", () => {
    expect(siteInputSchema.parse({ name: "  Турники у школы  ", location })).toEqual({
      name: "Турники у школы",
      description: "",
      address: null,
      location,
      equipment: [],
    });
  });

  it("siteInputSchema removes repeated equipment", () => {
    const input = siteInputSchema.parse({
      name: "Площадка",
      location,
      equipment: ["rings", "pull_up_bar", "rings"],
    });

    expect(input.equipment).toEqual(["rings", "pull_up_bar"]);
  });

  it("siteInputSchema rejects bad names, unknown equipment and foreign fields", () => {
    expect(() => siteInputSchema.parse({ name: "   ", location })).toThrow();
    expect(() =>
      siteInputSchema.parse({ name: "x".repeat(SITE_LIMITS.name + 1), location }),
    ).toThrow();
    expect(() =>
      siteInputSchema.parse({ name: "x".repeat(SITE_LIMITS.name), location }),
    ).not.toThrow();
    expect(() =>
      siteInputSchema.parse({
        name: "Площадка",
        location,
        description: "x".repeat(SITE_LIMITS.description + 1),
      }),
    ).toThrow();
    expect(() =>
      siteInputSchema.parse({ name: "Площадка", location, address: "x".repeat(SITE_LIMITS.address + 1) }),
    ).toThrow();
    expect(() =>
      siteInputSchema.parse({ name: "Площадка", location, equipment: ["unknown"] }),
    ).toThrow();
    expect(() => siteInputSchema.parse({ name: "Площадка", location, source: "osm" })).toThrow();
  });

  it("sitePatchSchema takes any subset of the fields and refuses an empty patch", () => {
    expect(sitePatchSchema.parse({ name: "Новое название" })).toEqual({
      name: "Новое название",
    });
    expect(sitePatchSchema.parse({ address: null })).toEqual({ address: null });
    expect(() => sitePatchSchema.parse({})).toThrow();

    // Значения по умолчанию в правку не попадают: иначе пустая правка стирала бы
    // описание, адрес и снаряды.
    expect(sitePatchSchema.parse({ name: "Новое название" })).not.toHaveProperty("description");
    expect(sitePatchSchema.parse({ name: "Новое название" })).not.toHaveProperty("equipment");
  });
});

describe("form i18n", () => {
  it("provides every user-facing string of the site form in Russian", () => {
    for (const key of [
      "form.suggest",
      "form.title",
      "form.hint",
      "form.submit",
      "form.done",
      "form.name",
      "form.namePlaceholder",
      "form.description",
      "form.descriptionPlaceholder",
      "form.photo",
      "form.photoPick",
      "form.photoRemove",
      "form.photoRule",
      "form.address",
      "form.addressPlaceholder",
      "form.pointAsAddress",
      "form.point",
      "form.pointPicked",
      "form.pointLabel",
      "form.equipment",
      "form.requiredHint",
      "form.legalNote",
      "form.legalTerms",
      "form.legalPrivacy",
      "form.addressLooking",
      "form.pick.hint",
      "form.pick.cancel",
      "form.pick.draftPin",
      "form.error.limit",
      "form.error.unavailable",
      "form.error.invalid",
      "form.error.required",
      "form.error.too_long",
      "form.error.unknown_value",
      "form.error.invalid_value",
      "form.error.photo_too_large",
      "form.error.photo_type",
      "form.error.photo_broken",
    ] as const) {
      expect(messages[key].length).toBeGreaterThan(0);
      expect(messages[key]).toMatch(/[а-яё]/i);
    }
  });

  it("keeps the texts of the specification", () => {
    expect(messages["form.title"]).toBe("Предложить площадку");
    expect(messages["form.submit"]).toBe("Отправить на проверку");
    expect(messages["form.done"]).toBe("Спасибо! Площадка отправлена на проверку");
    expect(messages["form.point"]).toBe("Указать точку на карте");
    expect(messages["form.pointPicked"]).toBe("Точка выбрана · изменить");
    expect(messages["form.requiredHint"]).toBe(
      "Чтобы отправить, укажите название и точку на карте.",
    );
    expect(messages["form.pick.hint"]).toBe("Нажмите на карту, чтобы поставить точку");
    expect(messages["form.pick.cancel"]).toBe("Отмена");
    expect(messages["form.pointAsAddress"]).toBe("Точка на карте");
    // Строка согласия собирается из трёх частей: текст и две ссылки на документы.
    expect(`${messages["form.legalNote"]} ${messages["form.legalTerms"]} и ${messages["form.legalPrivacy"]}.`).toBe(
      "Отправляя заявку, вы соглашаетесь с условиями использования и политикой конфиденциальности.",
    );
    // Автоопределение адреса — приглушённая строка под полем, не блокирует ввод.
    expect(messages["form.addressLooking"]).toBe("Определяем адрес…");
  });
});

describe("proposal error contract", () => {
  const location = { lon: 27.57, lat: 53.905 };

  const errorsOf = (input: unknown) => {
    const result = siteInputSchema.safeParse(input);
    if (result.success) {
      throw new Error("The input was expected to be rejected");
    }
    return toProposalFieldErrors(result.error);
  };

  it("names the field and the reason: an empty name is required, a long description is too long", () => {
    expect(errorsOf({ name: "   ", location })).toEqual([
      { field: "name", reason: "required", message: expect.any(String) },
    ]);
    expect(errorsOf({ name: "Площадка", location, description: "x".repeat(SITE_LIMITS.description + 1) })).toEqual([
      { field: "description", reason: "too_long", message: expect.any(String) },
    ]);
    expect(errorsOf({ name: "x".repeat(SITE_LIMITS.name + 1), location })).toEqual([
      { field: "name", reason: "too_long", message: expect.any(String) },
    ]);
  });

  it("reports unknown equipment and an impossible point under their own fields", () => {
    expect(errorsOf({ name: "Площадка", location, equipment: ["trampoline"] })).toEqual([
      { field: "equipment", reason: "unknown_value", message: expect.any(String) },
    ]);
    expect(errorsOf({ name: "Площадка", location: { lon: 27.57, lat: 95 } })).toEqual([
      { field: "location", reason: "invalid_value", message: expect.any(String) },
    ]);
    expect(errorsOf({ name: "Площадка", location: { lon: "27.57", lat: 53.905 } })).toEqual([
      { field: "location", reason: "invalid_value", message: expect.any(String) },
    ]);
  });

  it("blames the form itself when the data is not an object or carries foreign fields", () => {
    expect(errorsOf("Просто строка")).toEqual([
      { field: "form", reason: "invalid", message: expect.any(String) },
    ]);
    expect(errorsOf({ name: "Площадка", location, source: "osm" })).toEqual([
      { field: "form", reason: "invalid", message: expect.any(String) },
    ]);
  });

  it("describes the error body and the created answer of POST /api/proposals", () => {
    const body = {
      error: "invalid_proposal",
      errors: [
        { field: "photo", reason: "photo_type", message: "The photo is not a JPEG, PNG or WebP image." },
      ],
    };
    expect(proposalErrorsSchema.parse(body)).toEqual(body);
    expect(proposalErrorsSchema.safeParse({ ...body, error: "database_unavailable" }).success).toBe(false);
    expect(proposalErrorsSchema.safeParse({ ...body, errors: [{ field: "city", reason: "invalid", message: "x" }] }).success).toBe(false);

    const id = "123e4567-e89b-42d3-a456-426614174000";
    expect(proposalCreatedSchema.parse({ id })).toEqual({ id });
    expect(proposalCreatedSchema.safeParse({ id: "node/1" }).success).toBe(false);
  });
});

describe("detectPhotoFormat", () => {
  it("reads the format from the first bytes: enough to recognise, too little to decode", () => {
    expect(detectPhotoFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(detectPhotoFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(
      detectPhotoFormat(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])),
    ).toBe("webp");
  });

  it("returns null for other formats and for files that are not images", () => {
    for (const input of [
      new Uint8Array(),
      new Uint8Array([0x47, 0x49, 0x46, 0x38]), // GIF
      new Uint8Array([0x3c, 0x73, 0x76, 0x67]), // SVG
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49]), // RIFF, но не WebP
    ]) {
      expect(detectPhotoFormat(input)).toBeNull();
    }
  });
});

describe("id schemas", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";

  it("accept a uuid and reject every other identifier", () => {
    expect(siteIdSchema.parse(id)).toBe(id);
    expect(photoIdSchema.parse(id)).toBe(id);
    for (const bad of ["node/1", "1; DROP TABLE photos", "", `${id}0`]) {
      expect(() => siteIdSchema.parse(bad)).toThrow();
      expect(() => photoIdSchema.parse(bad)).toThrow();
    }
  });
});

describe("proposal and photo schemas", () => {
  it("proposalSchema turns API dates into Date objects", () => {
    const proposal = proposalSchema.parse({
      id: "123e4567-e89b-42d3-a456-426614174000",
      name: "Новая площадка у реки",
      description: null,
      address: "ул. Речная, 8",
      location: { lon: 27.57, lat: 53.905 },
      equipment: ["pull_up_bar"],
      photoId: null,
      status: "pending",
      createdAt: "2026-12-06T12:00:00.000Z",
      decidedAt: null,
      siteId: null,
    });

    expect(proposal.createdAt).toEqual(new Date("2026-12-06T12:00:00.000Z"));
    expect(proposal.status).toBe("pending");
    expect(() => proposalSchema.parse({ ...proposal, status: "published" })).toThrow();
  });

  it("photoSchema requires positive dimensions", () => {
    const photo = { id: "123e4567-e89b-42d3-a456-426614174000", sizeBytes: 2048 };

    expect(photoSchema.parse({ ...photo, width: 1280, height: 960 })).toMatchObject({
      width: 1280,
      height: 960,
    });
    expect(() => photoSchema.parse({ ...photo, width: 0, height: 960 })).toThrow();
    expect(() => photoSchema.parse({ ...photo, width: 1280, height: 960, data: "x" })).toThrow();
  });
});

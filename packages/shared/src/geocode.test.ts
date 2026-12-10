import { describe, expect, it } from "vitest";

import { geocodeQuerySchema, geocodeResponseSchema, geocodeUpstreamBodySchema } from "./geocode";

describe("geocodeQuerySchema", () => {
  it("reads the coordinates of the picked point from the query strings", () => {
    expect(geocodeQuerySchema.parse({ lon: "27.5615", lat: "53.9045" })).toEqual({
      lon: 27.5615,
      lat: 53.9045,
    });
    expect(geocodeQuerySchema.parse({ lon: "-0.5", lat: "-0.25" })).toEqual({
      lon: -0.5,
      lat: -0.25,
    });
  });

  it("rejects empty, malformed and out-of-range values", () => {
    for (const query of [
      { lon: "", lat: "53.9" },
      { lon: "27.5", lat: "" },
      { lon: "abc", lat: "53.9" },
      { lon: "27.5", lat: "abc" },
      { lon: "181", lat: "53.9" },
      { lon: "27.5", lat: "91" },
      { lon: "27.5" },
      { lat: "53.9" },
      {},
    ]) {
      expect(() => geocodeQuerySchema.parse(query), JSON.stringify(query)).toThrow();
    }
  });

  it("rejects foreign fields: only the pair of coordinates is our contract", () => {
    expect(() => geocodeQuerySchema.parse({ lon: "27.5", lat: "53.9", zoom: "18" })).toThrow();
  });
});

describe("geocodeResponseSchema", () => {
  it("describes the address of the picked point, up to the field limit", () => {
    expect(geocodeResponseSchema.parse({ address: "Интернациональная улица, 36" })).toEqual({
      address: "Интернациональная улица, 36",
    });
    // «Улицы не нашлось» — честный null, а не пустая строка.
    expect(geocodeResponseSchema.parse({ address: null })).toEqual({ address: null });
    expect(geocodeResponseSchema.parse({ address: "у".repeat(200) })).toEqual({
      address: "у".repeat(200),
    });
  });

  it("rejects an empty or overlong address and foreign fields", () => {
    expect(() => geocodeResponseSchema.parse({ address: "" })).toThrow();
    expect(() => geocodeResponseSchema.parse({ address: "у".repeat(201) })).toThrow();
    expect(() => geocodeResponseSchema.parse({ address: "ул. X", display: "y" })).toThrow();
    expect(() => geocodeResponseSchema.parse({})).toThrow();
  });
});

describe("geocodeUpstreamBodySchema", () => {
  it("reads only the street and the house from the Nominatim answer", () => {
    expect(
      geocodeUpstreamBodySchema.parse({
        place_id: 1,
        name: "Vino&Vino",
        display_name: "Vino&Vino, 36, Интернациональная улица, Минск",
        address: { road: "Интернациональная улица", house_number: "36" },
      }),
      // passthrough: лишние поля остаются (мы читаем только дорогу и дом), но
      // адресная часть разобрана строго.
    ).toMatchObject({ address: { road: "Интернациональная улица", house_number: "36" } });
    // Пустой результат Nominatim: объекта адреса нет — «не нашлось».
    const empty = geocodeUpstreamBodySchema.parse({ error: "Unable to geocode" });
    expect(empty.address).toBeUndefined();
    // Негодное тело: адрес не объект — сбой апстрима, не «не нашлось».
    expect(() => geocodeUpstreamBodySchema.parse({ address: "ул. X" })).toThrow();
  });
});

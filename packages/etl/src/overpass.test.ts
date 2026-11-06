import { describe, expect, it } from "vitest";

import { buildOverpassQuery } from "./overpass";

describe("buildOverpassQuery", () => {
  it("builds an Overpass query for the Minsk bounding box and fitness stations", () => {
    const query = buildOverpassQuery("minsk");

    expect(query).toContain("[out:json][timeout:60]");
    expect(query).toContain('["leisure"="fitness_station"]');
    expect(query).toContain('["leisure"="outdoor_gym"]');
    expect(query).toContain('["sport"="fitness"]');
    expect(query).toContain("(53.8,27.3,54,27.7)");
    expect(query).toContain("out center tags;");
  });

  it("rejects unsupported cities", () => {
    expect(() => buildOverpassQuery("grodno" as never)).toThrow();
  });
});

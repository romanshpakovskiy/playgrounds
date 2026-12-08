import { describe, expect, it } from "vitest";

import { sitesResponseSchema } from "./sites";

const site = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  externalId: "node/2001",
  city: "minsk",
  name: "Турники у школы",
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["pull_up_bar"],
  description: null,
  address: null,
  photoId: null,
  source: "osm",
  distanceMeters: 32.4,
};

describe("sitesResponseSchema", () => {
  it("accepts the answer of GET /api/sites with the distance to the point", () => {
    expect(sitesResponseSchema.parse({ sites: [site] })).toEqual({ sites: [site] });
    expect(sitesResponseSchema.parse({ sites: [] })).toEqual({ sites: [] });
  });

  it("rejects an answer without the distance or with a stranger field", () => {
    expect(sitesResponseSchema.safeParse({ sites: [{ ...site, distanceMeters: undefined }] }).success).toBe(false);
    expect(sitesResponseSchema.safeParse({ sites: [site], extra: 1 }).success).toBe(false);
  });
});

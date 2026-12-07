import type { NearbyQuery, Site } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { handleSitesGet } from "./route";

const site: Site = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  externalId: "node/1",
  city: "minsk",
  name: "Площадка",
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar"],
  description: null,
  address: null,
  photoId: null,
  source: "osm",
  distanceMeters: 0,
};

const validUrl =
  "http://127.0.0.1:3000/api/sites?lon=27.5615&lat=53.9045&radius=1000&limit=5";

describe("GET /api/sites", () => {
  it("returns 200 and sites for a valid nearby query", async () => {
    const finder = vi.fn<(query: NearbyQuery) => Promise<Site[]>>();
    finder.mockResolvedValue([site]);

    const response = await handleSitesGet(new Request(validUrl), finder);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sites: [site] });
    expect(finder).toHaveBeenCalledWith({
      lon: 27.5615,
      lat: 53.9045,
      radius: 1000,
      limit: 5,
    });
  });

  it("returns 400 when latitude is missing", async () => {
    const finder = vi.fn<(query: NearbyQuery) => Promise<Site[]>>();

    const response = await handleSitesGet(
      new Request("http://127.0.0.1:3000/api/sites?lon=27.5"),
      finder,
    );

    expect(response.status).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("returns 400 when radius exceeds the allowed maximum", async () => {
    const finder = vi.fn<(query: NearbyQuery) => Promise<Site[]>>();

    const response = await handleSitesGet(
      new Request(
          "http://127.0.0.1:3000/api/sites?lon=27.5&lat=53.9&radius=100000",
      ),
      finder,
    );

    expect(response.status).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const finder = vi.fn<(query: NearbyQuery) => Promise<Site[]>>();
    finder.mockRejectedValue(
      new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
    );

    const response = await handleSitesGet(new Request(validUrl), finder);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("ECONNREFUSED");
  });
});

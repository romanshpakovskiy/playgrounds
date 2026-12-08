import type { BboxQuery, SiteSummary } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { handleSitesWithinGet } from "./route";

const summary: SiteSummary = {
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
};

const validUrl =
  "http://127.0.0.1:3000/api/sites/within?west=27.3&south=53.8&east=27.7&north=54&equipment=pull_up_bar&limit=10";

describe("GET /api/sites/within", () => {
  it("returns 200 and summaries for a valid bbox query", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();
    finder.mockResolvedValue([summary]);

    const response = await handleSitesWithinGet(new Request(validUrl), finder);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sites: [summary] });
    expect(finder).toHaveBeenCalledWith({
      west: 27.3,
      south: 53.8,
      east: 27.7,
      north: 54,
      equipment: ["pull_up_bar"],
      limit: 10,
    });
  });

  it("returns the card fields of a site added in the app: no external id, source user", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();
    const own: SiteSummary = {
      ...summary,
      id: "323e4567-e89b-42d3-a456-426614174000",
      externalId: null,
      description: "Два турника и брусья.",
      address: "ул. Школьная, 21",
      photoId: "223e4567-e89b-42d3-a456-426614174000",
      source: "user",
    };
    finder.mockResolvedValue([summary, own]);

    const response = await handleSitesWithinGet(new Request(validUrl), finder);

    expect(await response.json()).toEqual({ sites: [summary, own] });
  });

  it("treats empty equipment as no filter", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();
    finder.mockResolvedValue([]);

    const response = await handleSitesWithinGet(
      new Request(
        "http://127.0.0.1:3000/api/sites/within?west=27.3&south=53.8&east=27.7&north=54&equipment=",
      ),
      finder,
    );

    expect(response.status).toBe(200);
    expect(finder).toHaveBeenCalledWith({
      west: 27.3,
      south: 53.8,
      east: 27.7,
      north: 54,
      limit: 200,
    });
  });

  it("returns 400 when west is missing", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();

    const response = await handleSitesWithinGet(
      new Request(
        "http://127.0.0.1:3000/api/sites/within?south=53.8&east=27.7&north=54",
      ),
      finder,
    );

    expect(response.status).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("returns 400 when west is not less than east", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();

    const response = await handleSitesWithinGet(
      new Request(
        "http://127.0.0.1:3000/api/sites/within?west=27.7&south=53.8&east=27.3&north=54",
      ),
      finder,
    );

    expect(response.status).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("returns 400 for unknown equipment values", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();

    const response = await handleSitesWithinGet(
      new Request(
        "http://127.0.0.1:3000/api/sites/within?west=27.3&south=53.8&east=27.7&north=54&equipment=unknown",
      ),
      finder,
    );

    expect(response.status).toBe(400);
    expect(finder).not.toHaveBeenCalled();
  });

  it("returns 400 when limit exceeds 500", async () => {
    const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();

    const response = await handleSitesWithinGet(
      new Request(
          "http://127.0.0.1:3000/api/sites/within?west=27.3&south=53.8&east=27.7&north=54&limit=501",
        ),
        finder,
      );

      expect(response.status).toBe(400);
      expect(finder).not.toHaveBeenCalled();
    });

    it("answers 503 with a bare error when the database is unavailable", async () => {
      const finder = vi.fn<(query: BboxQuery) => Promise<SiteSummary[]>>();
      finder.mockRejectedValue(
        new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
      );

      const response = await handleSitesWithinGet(new Request(validUrl), finder);
      const body = await response.text();

      expect(response.status).toBe(503);
      expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
      expect(body).not.toContain("secret");
      expect(body).not.toContain("ECONNREFUSED");
    });
});

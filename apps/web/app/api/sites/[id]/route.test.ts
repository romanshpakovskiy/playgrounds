import type { SiteSummary } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { handleSiteGet, type SiteFinder } from "./route";

const site: SiteSummary = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  externalId: null,
  city: "minsk",
  name: "Турники у школы",
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["pull_up_bar", "parallel_bars"],
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  photoId: "223e4567-e89b-42d3-a456-426614174000",
  source: "user",
};

describe("GET /api/sites/[id]", () => {
  it("returns 200 and the card of one site", async () => {
    const finder = vi.fn<SiteFinder>();
    finder.mockResolvedValue(site);

    const response = await handleSiteGet(site.id, finder);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ site });
    expect(finder).toHaveBeenCalledWith(site.id);
  });

  it("returns 404 for an unknown or deleted site", async () => {
    const finder = vi.fn<SiteFinder>();
    finder.mockResolvedValue(null);

    const response = await handleSiteGet(site.id, finder);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "site_not_found" });
  });

  it("returns 400 without asking the database for an id that is not a uuid", async () => {
    const finder = vi.fn<SiteFinder>();

    for (const id of ["node/1", "1; DROP TABLE sites", "", `${site.id}0`]) {
      const response = await handleSiteGet(id, finder);
      expect(response.status, id).toBe(400);
    }
    expect(finder).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const finder = vi.fn<SiteFinder>();
    finder.mockRejectedValue(
      new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
    );

    const response = await handleSiteGet(site.id, finder);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("ECONNREFUSED");
  });
});

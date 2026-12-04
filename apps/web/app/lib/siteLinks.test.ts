import type { SiteSummary } from "@playgrounds/shared";
import { describe, expect, it } from "vitest";

import { osmObjectUrl, reportUrl } from "./siteLinks";

const site: SiteSummary = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  externalId: "node/123",
  city: "minsk",
  name: "Турник у парка",
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar"],
};

describe("osmObjectUrl", () => {
  it("points to the OSM object by its external id", () => {
    expect(osmObjectUrl("node/123")).toBe("https://www.openstreetmap.org/node/123");
    expect(osmObjectUrl("way/45")).toBe("https://www.openstreetmap.org/way/45");
  });
});

describe("reportUrl", () => {
  it("fills title and body with public facts about the site", () => {
    const url = reportUrl(
      "https://github.com/owner/repo/issues/new?title={title}&body={body}",
      site,
    );
    const parsed = new URL(url);

    expect(parsed.origin + parsed.pathname).toBe("https://github.com/owner/repo/issues/new");
    expect(parsed.searchParams.get("title")).toBe("Ошибка в данных: Турник у парка (node/123)");
    expect(parsed.searchParams.get("body")).toBe(
      "Площадка: Турник у парка\nОбъект OSM: https://www.openstreetmap.org/node/123\n\nЧто неточно:\n",
    );
  });

  it("names a nameless site by its id", () => {
    const url = reportUrl("https://t.me/example_bot?text={text}", { ...site, name: null });

    expect(new URL(url).searchParams.get("text")).toBe(
      "Ошибка в данных: node/123\n\nПлощадка: node/123\nОбъект OSM: https://www.openstreetmap.org/node/123\n\nЧто неточно:\n",
    );
  });

  it("returns a template without placeholders untouched", () => {
    expect(reportUrl("https://example.test/report", site)).toBe("https://example.test/report");
  });
});

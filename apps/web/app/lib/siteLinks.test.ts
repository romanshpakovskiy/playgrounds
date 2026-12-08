import {
  EQUIPMENT_VALUES,
  type Equipment,
  type SiteSummary,
} from "@playgrounds/shared";
import { describe, expect, it } from "vitest";

import {
  MAP_FETCH_LIMIT,
  equipmentLabels,
  isOsmSite,
  osmObjectUrl,
  reportUrl,
  routeLinks,
  type OsmSite,
} from "./siteLinks";

const site: OsmSite = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  externalId: "node/123",
  city: "minsk",
  name: "Турник у парка",
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar"],
  description: null,
  address: null,
  photoId: null,
  source: "osm",
};

const ownSite: SiteSummary = { ...site, externalId: null, source: "user" };

describe("osmObjectUrl", () => {
  it("points to the OSM object by its external id", () => {
    expect(osmObjectUrl("node/123")).toBe("https://www.openstreetmap.org/node/123");
    expect(osmObjectUrl("way/45")).toBe("https://www.openstreetmap.org/way/45");
  });
});

describe("isOsmSite", () => {
  it("separates sites loaded from OSM from the ones added in the app", () => {
    expect(isOsmSite(site)).toBe(true);
    expect(isOsmSite(ownSite)).toBe(false);
  });

  it("builds route links for a site added in the app as well", () => {
    expect(routeLinks(ownSite).map((link) => link.id)).toEqual([
      "yandex",
      "twogis",
      "google",
    ]);
  });
});

describe("MAP_FETCH_LIMIT", () => {
  it("covers a whole city in one request", () => {
    expect(MAP_FETCH_LIMIT).toBe(500);
  });
});

describe("routeLinks", () => {
  it("builds walking routes and a point link in the order each service expects", () => {
    const links = routeLinks(site);

    expect(links.map((link) => link.id)).toEqual(["yandex", "twogis", "google"]);
    // Яндекс: маршрут пешком от текущего положения (~) до точки (широта, долгота).
    expect(links[0]?.href).toBe("https://yandex.ru/maps/?rtext=~53.9045%2C27.5615&rtt=pd");
    // 2ГИС: точка (долгота, широта) и масштаб в городе площадки.
    expect(links[1]?.href).toBe("https://2gis.by/minsk?m=27.5615%2C53.9045%2C17");
    expect(links[2]?.href).toBe(
      "https://www.google.com/maps/search/?api=1&query=53.9045,27.5615",
    );
  });
});

describe("equipmentLabels", () => {
  it("names every equipment value in the interface language", () => {
    expect(equipmentLabels(EQUIPMENT_VALUES)).toEqual([
      "Турник",
      "Брусья",
      "Рукоход",
      "Кольца",
      "Шведская стенка",
      "Брусья для отжиманий",
      "Скамья для пресса",
    ]);
  });

  it("keeps an unknown key visible instead of dropping it", () => {
    expect(equipmentLabels(["exercise_machine" as Equipment])).toEqual([
      "exercise_machine",
    ]);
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

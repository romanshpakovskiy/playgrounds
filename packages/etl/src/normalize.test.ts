import type { OverpassElement } from "@playgrounds/shared";
import { describe, expect, it } from "vitest";

import { normalizeOverpassElement } from "./normalize";

const node: OverpassElement = {
  type: "node",
  id: 1,
  lon: 27.5615,
  lat: 53.9045,
  tags: {
    leisure: "fitness_station",
    "fitness_station": "horizontal_bar",
    "pull_up_bar": "yes",
    name: "Площадка у парка",
  },
};

describe("normalizeOverpassElement", () => {
  it("maps node coordinates and OSM tags to a normalized site input", () => {
    expect(normalizeOverpassElement(node, "minsk")).toEqual({
      externalId: "node/1",
      city: "minsk",
      name: "Площадка у парка",
      location: { lon: 27.5615, lat: 53.9045 },
      equipment: ["pull_up_bar"],
      sourceTags: node.tags,
    });
  });

  it("uses center coordinates for ways and relations", () => {
    const way: OverpassElement = {
      type: "way",
      id: 2,
      center: { lon: 27.562, lat: 53.9045 },
      tags: { "parallel_bars": "yes", "name:ru": "Брусья" },
    };

    expect(normalizeOverpassElement(way, "minsk")).toEqual({
      externalId: "way/2",
      city: "minsk",
      name: "Брусья",
      location: { lon: 27.562, lat: 53.9045 },
      equipment: ["parallel_bars"],
      sourceTags: way.tags,
    });
  });

  it("deduplicates equipment from fitness_station and boolean tags", () => {
    const element: OverpassElement = {
      ...node,
      tags: {
        "fitness_station": "horizontal_bar",
        "horizontal_bar": "yes",
        "pull_up_bar": "yes",
        "monkey_bars": "yes",
      },
    };

    expect(normalizeOverpassElement(element, "minsk").equipment).toEqual([
      "pull_up_bar",
      "monkey_bars",
    ]);
  });

  it("returns an empty equipment list and null name when no relevant tags are present", () => {
    const element: OverpassElement = {
      type: "relation",
      id: 3,
      center: { lon: 27.563, lat: 53.9046 },
      tags: { leisure: "park" },
    };

    expect(normalizeOverpassElement(element, "minsk")).toEqual({
      externalId: "relation/3",
      city: "minsk",
      name: null,
      location: { lon: 27.563, lat: 53.9046 },
      equipment: [],
      sourceTags: element.tags,
    });
  });
});

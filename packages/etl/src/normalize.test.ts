import type { OverpassElement } from "@playgrounds/shared";
import { describe, expect, it } from "vitest";

import { isOutdoorTrainingSite, normalizeOverpassElement } from "./normalize";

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

describe("equipment lists and synonyms", () => {
  const withFitnessStation = (value: string): OverpassElement => ({
    ...node,
    tags: { leisure: "fitness_station", fitness_station: value },
  });

  it("splits semicolon lists in the fitness_station tag", () => {
    expect(
      normalizeOverpassElement(
        withFitnessStation("horizontal_bar;parallel_bars;sit-up;"),
        "minsk",
      ).equipment,
    ).toEqual(["pull_up_bar", "parallel_bars", "sit_up_bench"]);
  });

  it.each([
    ["horizontal_ladder", "monkey_bars"],
    [" Horizontal_Ladder ", "monkey_bars"],
    ["stall_bars", "wall_bars"],
    ["push-up", "dip_bars"],
    ["situps", "sit_up_bench"],
    ["брусья", "parallel_bars"],
    ["Турник", "pull_up_bar"],
    ["кольца", "rings"],
  ])("recognises %j as %s", (value, expected) => {
    expect(normalizeOverpassElement(withFitnessStation(value), "minsk").equipment).toEqual([
      expected,
    ]);
  });

  it("ignores unknown values and keeps the order of the tag", () => {
    expect(
      normalizeOverpassElement(withFitnessStation("stairs;vertical_bar;monkey_bars"), "minsk")
        .equipment,
    ).toEqual(["monkey_bars"]);
  });
});

describe("isOutdoorTrainingSite", () => {
  const cases: readonly [string, Record<string, string>, boolean][] = [
    ["fitness station", { leisure: "fitness_station" }, true],
    ["outdoor gym", { leisure: "outdoor_gym" }, true],
    ["fitness station with a second leisure value", { leisure: "fitness_station;playground" }, true],
    ["fitness station inside a building outline", { leisure: "fitness_station", building: "yes" }, true],
    ["sport pitch for fitness", { leisure: "pitch", sport: "fitness" }, true],
    ["workout ground without equipment tags", { leisure: "pitch", sport: "working_out" }, true],
    ["fitness club", { leisure: "sports_centre", sport: "fitness", name: "Клуб" }, false],
    ["sports hall", { leisure: "sports_hall", sport: "fitness" }, false],
    ["fitness centre", { leisure: "fitness_centre", sport: "fitness" }, false],
    ["stadium", { leisure: "stadium", sport: "fitness" }, false],
    ["club mapped as a building", { building: "yes", sport: "fitness", club: "sport" }, false],
    ["indoor object", { sport: "fitness", indoor: "yes" }, false],
    ["park without a sport tag", { leisure: "park" }, false],
    ["no tags", {}, false],
  ];

  it.each(cases)("%s", (_name, tags, expected) => {
    expect(isOutdoorTrainingSite(tags)).toBe(expected);
  });
});

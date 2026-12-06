import type { OsmSiteInput } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { runOsmEtl } from "./etl";

const overpassPayload = {
  elements: [
    {
      type: "node",
      id: 1,
      lon: 27.5615,
      lat: 53.9045,
      tags: { leisure: "fitness_station", "fitness_station": "horizontal_bar", name: "Site 1" },
    },
    {
      type: "way",
      id: 2,
      center: { lon: 27.562, lat: 53.9045 },
      tags: { leisure: "fitness_station", "parallel_bars": "yes" },
    },
  ],
};

const fitnessClub = {
  type: "node",
  id: 3,
  lon: 27.57,
  lat: 53.91,
  tags: { leisure: "sports_centre", sport: "fitness", name: "Фитнес-клуб" },
};

const makeFetch = (payload: unknown, status = 200) =>
  vi.fn().mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

const etlOptions = { city: "minsk", overpassUrl: "https://example.test/api" };
const saveNothing = async () => ({ imported: 0, removed: 0 });

describe("runOsmEtl", () => {
  it("validates, normalizes and saves OSM elements", async () => {
    const saved: OsmSiteInput[] = [];
    const result = await runOsmEtl({
      ...etlOptions,
      fetchImpl: makeFetch(overpassPayload),
      save: async (inputs) => {
        saved.push(...inputs);
        return { imported: inputs.length, removed: 0 };
      },
    });

    expect(result).toEqual({ fetched: 2, imported: 2, removed: 0 });
    expect(saved).toHaveLength(2);
    expect(saved[0]?.externalId).toBe("node/1");
    expect(saved[1]?.externalId).toBe("way/2");
    expect(saved[0]?.equipment).toEqual(["pull_up_bar"]);
  });

  it("skips indoor objects and hands the city over together with the snapshot", async () => {
    const saved: OsmSiteInput[] = [];
    let savedCity: string | undefined;
    const result = await runOsmEtl({
      ...etlOptions,
      fetchImpl: makeFetch({ elements: [...overpassPayload.elements, fitnessClub] }),
      save: async (inputs, city) => {
        saved.push(...inputs);
        savedCity = city;
        return { imported: inputs.length, removed: 1 };
      },
    });

    expect(result).toEqual({ fetched: 3, imported: 2, removed: 1 });
    expect(saved.map((site) => site.externalId)).toEqual(["node/1", "way/2"]);
    expect(savedCity).toBe("minsk");
  });

  it("refuses a snapshot without outdoor sites so that the city is never wiped", async () => {
    const save = vi.fn().mockResolvedValue({ imported: 0, removed: 0 });

    await expect(
      runOsmEtl({
        ...etlOptions,
        fetchImpl: makeFetch({ elements: [fitnessClub] }),
        save,
      }),
    ).rejects.toThrow(/no outdoor training sites/);
    expect(save).not.toHaveBeenCalled();
  });

  it("throws on non-ok Overpass responses", async () => {
    await expect(
      runOsmEtl({
        ...etlOptions,
        fetchImpl: makeFetch("error", 500),
        save: saveNothing,
      }),
    ).rejects.toThrow(/Overpass responded with 500/);
  });

  it("throws on invalid Overpass payloads", async () => {
    await expect(
      runOsmEtl({
        ...etlOptions,
        fetchImpl: makeFetch({ elements: [{ type: "node", id: 1 }] }),
        save: saveNothing,
      }),
    ).rejects.toThrow();
  });

  it("rejects unsupported cities before any network call", async () => {
    const fetchImpl = vi.fn();
    await expect(
      runOsmEtl({ ...etlOptions, city: "grodno", fetchImpl, save: saveNothing }),
    ).rejects.toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends an identifying User-Agent to Overpass", async () => {
    const fetchImpl = makeFetch(overpassPayload);
    await runOsmEtl({ ...etlOptions, fetchImpl, save: saveNothing });

    const options = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(options.headers);
    expect(headers.get("User-Agent")).toMatch(/playgrounds/);
  });
});

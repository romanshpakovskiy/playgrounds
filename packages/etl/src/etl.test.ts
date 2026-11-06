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
      tags: { "parallel_bars": "yes" },
    },
  ],
};

const makeFetch = (payload: unknown, status = 200) =>
  vi.fn().mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

describe("runOsmEtl", () => {
  it("validates, normalizes and upserts OSM elements", async () => {
    const upserted: OsmSiteInput[] = [];
    const result = await runOsmEtl({
      city: "minsk",
      overpassUrl: "https://example.test/api",
      fetchImpl: makeFetch(overpassPayload),
      upsert: async (inputs) => {
        upserted.push(...inputs);
        return inputs.length;
      },
    });

    expect(result).toEqual({ fetched: 2, imported: 2 });
    expect(upserted).toHaveLength(2);
    expect(upserted[0]?.externalId).toBe("node/1");
    expect(upserted[1]?.externalId).toBe("way/2");
    expect(upserted[0]?.equipment).toEqual(["pull_up_bar"]);
  });

  it("throws on non-ok Overpass responses", async () => {
    await expect(
      runOsmEtl({
        city: "minsk",
        overpassUrl: "https://example.test/api",
        fetchImpl: makeFetch("error", 500),
        upsert: async () => 0,
      }),
    ).rejects.toThrow(/Overpass responded with 500/);
  });

  it("throws on invalid Overpass payloads", async () => {
    await expect(
      runOsmEtl({
        city: "minsk",
        overpassUrl: "https://example.test/api",
        fetchImpl: makeFetch({ elements: [{ type: "node", id: 1 }] }),
        upsert: async () => 0,
      }),
    ).rejects.toThrow();
  });

  it("rejects unsupported cities before any network call", async () => {
    const fetchImpl = vi.fn();
    await expect(
      runOsmEtl({
        city: "grodno",
        overpassUrl: "https://example.test/api",
        fetchImpl,
        upsert: async () => 0,
      }),
    ).rejects.toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends an identifying User-Agent to Overpass", async () => {
    const fetchImpl = makeFetch(overpassPayload);
    await runOsmEtl({
      city: "minsk",
      overpassUrl: "https://example.test/api",
      fetchImpl,
      upsert: async () => 0,
    });

    const options = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(options.headers);
    expect(headers.get("User-Agent")).toMatch(/playgrounds/);
  });
});

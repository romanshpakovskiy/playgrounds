import type { OsmSiteInput } from "@playgrounds/shared";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  buildDeleteSitesMissingQuery,
  buildNearbySitesQuery,
  buildOsmSitesUpsertQuery,
  buildSitesInBoundingBoxQuery,
  parseBboxSiteRows,
  parseNearbySiteRows,
} from "./sites";

const dialect = new PgDialect();

const minskInput: OsmSiteInput = {
  externalId: "node/1",
  city: "minsk",
  name: 'Test"); DROP TABLE sites; --',
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar", "parallel_bars"],
  sourceTags: { leisure: "fitness_station" },
};

describe("buildNearbySitesQuery", () => {
  it("binds coordinates once in (lon, lat) order and parameterizes limits", () => {
    const query = dialect.sqlToQuery(
      buildNearbySitesQuery({ lon: 27.5615, lat: 53.9045, radius: 3_000, limit: 50 }),
    );

    expect(query.params).toEqual([27.5615, 53.9045, 3_000, 50]);
    expect(query.sql).toContain("ST_MakePoint($1, $2)");
    expect(query.sql).toContain("ST_DWithin");
    expect(query.sql).toContain("ST_Distance");
    expect(query.sql).toContain("4326");
    expect(query.sql).not.toContain("27.5615");
  });
});

describe("buildOsmSitesUpsertQuery", () => {
  it("parameterizes values and updates the existing external ID", () => {
    const query = dialect.sqlToQuery(buildOsmSitesUpsertQuery([minskInput]));

    expect(query.sql).toContain("ON CONFLICT");
    expect(query.sql).toContain("external_id");
    expect(query.sql).toContain("ST_MakePoint");
    expect(query.sql).toContain("jsonb_array_elements_text");
    expect(query.sql).not.toContain("DROP TABLE");
    expect(query.params).toEqual([
      "node/1",
      "minsk",
      'Test"); DROP TABLE sites; --',
      27.5615,
      53.9045,
      JSON.stringify(["pull_up_bar", "parallel_bars"]),
      JSON.stringify({ leisure: "fitness_station" }),
    ]);
  });

  it("rejects an empty batch", () => {
    expect(() => buildOsmSitesUpsertQuery([])).toThrow();
  });
});

describe("buildDeleteSitesMissingQuery", () => {
  it("deletes only the city's rows whose external id is outside the snapshot", () => {
    const query = dialect.sqlToQuery(
      buildDeleteSitesMissingQuery("minsk", ["node/1", "way/2"]),
    );

    expect(query.sql).toContain("DELETE FROM sites");
    expect(query.sql).toContain("external_id != ALL");
    expect(query.params).toEqual(["minsk", JSON.stringify(["node/1", "way/2"])]);
    expect(query.sql).not.toContain("node/1");
  });

  it("rejects an empty snapshot: it would delete the whole city", () => {
    expect(() => buildDeleteSitesMissingQuery("minsk", [])).toThrow();
  });

  it("rejects unsupported cities and malformed ids", () => {
    expect(() => buildDeleteSitesMissingQuery("grodno", ["node/1"])).toThrow();
    expect(() => buildDeleteSitesMissingQuery("minsk", ["not-an-id"])).toThrow();
  });
});

describe("parseNearbySiteRows", () => {
  it("maps database longitude/latitude columns to a public location", () => {
    const [site] = parseNearbySiteRows([
      {
        id: "123e4567-e89b-42d3-a456-426614174000",
        externalId: "node/1",
        city: "minsk",
        name: null,
        lon: 27.5615,
        lat: 53.9045,
        equipment: ["pull_up_bar"],
        distanceMeters: "12.5",
      },
    ]);

    expect(site).toEqual({
      id: "123e4567-e89b-42d3-a456-426614174000",
      externalId: "node/1",
      city: "minsk",
      name: null,
      location: { lon: 27.5615, lat: 53.9045 },
      equipment: ["pull_up_bar"],
      distanceMeters: 12.5,
    });
  });

  it("rejects malformed database rows", () => {
    expect(() => parseNearbySiteRows([{ id: "invalid" }])).toThrow();
  });
});

describe("buildSitesInBoundingBoxQuery", () => {
  const bbox = { west: 27.3, south: 53.8, east: 27.7, north: 54, limit: 200 };

  it("binds bbox in (west, south, east, north) order without equipment filter", () => {
    const query = dialect.sqlToQuery(buildSitesInBoundingBoxQuery(bbox));

    expect(query.params).toEqual([27.3, 53.8, 27.7, 54, 200]);
    expect(query.sql).toContain("ST_MakeEnvelope");
    expect(query.sql).toContain("&&");
    expect(query.sql).not.toContain("sites.equipment &&");
    expect(query.sql).not.toContain("27.3");
  });

  it("appends an equipment overlap filter parameterized via JSONB", () => {
    const query = dialect.sqlToQuery(
      buildSitesInBoundingBoxQuery({
        ...bbox,
        equipment: ["pull_up_bar", "parallel_bars"],
      }),
    );

    expect(query.params).toEqual([
      27.3,
      53.8,
      27.7,
      54,
      JSON.stringify(["pull_up_bar", "parallel_bars"]),
      200,
    ]);
    expect(query.sql).toContain("sites.equipment");
    expect(query.sql).toContain("jsonb_array_elements_text");
  });

  it("treats an empty equipment array as no filter", () => {
    const query = dialect.sqlToQuery(
      buildSitesInBoundingBoxQuery({ ...bbox, equipment: [] }),
    );

    expect(query.params).toEqual([27.3, 53.8, 27.7, 54, 200]);
    expect(query.sql).not.toContain("sites.equipment &&");
  });
});

describe("parseBboxSiteRows", () => {
  it("maps database rows to site summaries without distanceMeters", () => {
    const [site] = parseBboxSiteRows([
      {
        id: "123e4567-e89b-42d3-a456-426614174000",
        externalId: "node/1",
        city: "minsk",
        name: null,
        lon: 27.5615,
        lat: 53.9045,
        equipment: ["pull_up_bar"],
      },
    ]);

    expect(site).toEqual({
      id: "123e4567-e89b-42d3-a456-426614174000",
      externalId: "node/1",
      city: "minsk",
      name: null,
      location: { lon: 27.5615, lat: 53.9045 },
      equipment: ["pull_up_bar"],
    });
  });

  it("rejects rows with distanceMeters or invalid ids", () => {
    expect(() =>
      parseBboxSiteRows([
        {
          id: "123e4567-e89b-42d3-a456-426614174000",
          externalId: "node/1",
          city: "minsk",
          name: null,
          lon: 27.5615,
          lat: 53.9045,
          equipment: ["pull_up_bar"],
          distanceMeters: 0,
        },
      ]),
    ).toThrow();
    expect(() => parseBboxSiteRows([{ id: "invalid" }])).toThrow();
  });
});

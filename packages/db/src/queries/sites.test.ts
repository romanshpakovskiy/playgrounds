import type { OsmSiteInput } from "@playgrounds/shared";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import type { Database } from "../connection";
import {
  buildDeleteSitesMissingQuery,
  buildNearbySitesQuery,
  buildOsmSitesUpsertQuery,
  buildSiteByIdQuery,
  buildSitesInBoundingBoxQuery,
  parseBboxSiteRows,
  parseNearbySiteRows,
  syncOsmSnapshot,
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

const siteId = "123e4567-e89b-42d3-a456-426614174000";
const photoId = "223e4567-e89b-42d3-a456-426614174000";

/** Строка площадки, как её отдаёт Postgres: точка — двумя столбцами. */
const osmRow = {
  id: siteId,
  externalId: "node/1",
  city: "minsk",
  name: null,
  lon: 27.5615,
  lat: 53.9045,
  equipment: ["pull_up_bar"],
  description: null,
  address: null,
  photoId: null,
  source: "osm",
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

  it("returns the card fields and skips deleted sites", () => {
    const query = dialect.sqlToQuery(
      buildNearbySitesQuery({ lon: 27.5615, lat: 53.9045, radius: 3_000, limit: 50 }),
    );

    expect(query.sql).toContain('sites.description AS description');
    expect(query.sql).toContain('sites.address AS address');
    expect(query.sql).toContain('sites.photo_id AS "photoId"');
    expect(query.sql).toContain("sites.deleted_at IS NULL");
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

  it("keeps the name, point and equipment the admin locked instead of overwriting them", () => {
    const query = dialect.sqlToQuery(buildOsmSitesUpsertQuery([minskInput])).sql;

    for (const field of ["name", "location", "equipment"]) {
      expect(query).toContain(
        `'${field}' = ANY(sites.locked_fields) THEN sites.${field} ELSE EXCLUDED.${field}`,
      );
    }
    // Город и теги администратор не правит — они всегда приходят из снимка.
    expect(query).toContain("city = EXCLUDED.city");
    expect(query).toContain("source_tags = EXCLUDED.source_tags");
    // Импорт не снимает ни отметку удаления, ни сами замки.
    expect(query).not.toMatch(/\bdeleted_at\b/);
    expect(query).not.toMatch(/\blocked_fields\s*=/);
  });
});

describe("syncOsmSnapshot", () => {
  const refusingDatabase = {
    transaction: () => {
      throw new Error("the transaction must not open on invalid input");
    },
  } as unknown as Database;

  it("validates the snapshot and the city before opening a transaction", async () => {
    await expect(syncOsmSnapshot(refusingDatabase, [], "minsk")).rejects.toThrow();
    await expect(syncOsmSnapshot(refusingDatabase, [minskInput], "grodno")).rejects.toThrow();
    await expect(
      syncOsmSnapshot(refusingDatabase, [{ ...minskInput, city: "grodno" }], "grodno"),
    ).rejects.toThrow();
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

  it("touches only sites loaded from OSM and takes their photos along", () => {
    const query = dialect.sqlToQuery(
      buildDeleteSitesMissingQuery("minsk", ["node/1", "way/2"]),
    ).sql;

    // Собственные площадки импорт не видит: в его снимке их нет.
    expect(query).toContain("source = 'osm'");
    expect(query).toContain("DELETE FROM photos");
    expect(query).toContain("RETURNING id, photo_id");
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
      { ...osmRow, distanceMeters: "12.5" },
    ]);

    expect(site).toEqual({
      id: siteId,
      externalId: "node/1",
      city: "minsk",
      name: null,
      location: { lon: 27.5615, lat: 53.9045 },
      equipment: ["pull_up_bar"],
      description: null,
      address: null,
      photoId: null,
      source: "osm",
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

  it("skips deleted sites", () => {
    const query = dialect.sqlToQuery(buildSitesInBoundingBoxQuery(bbox));

    expect(query.sql).toContain("sites.deleted_at IS NULL");
  });
});

describe("parseBboxSiteRows", () => {
  it("maps a database row of an OSM site to a site summary", () => {
    const [site] = parseBboxSiteRows([osmRow]);

    expect(site).toEqual({
      id: siteId,
      externalId: "node/1",
      city: "minsk",
      name: null,
      location: { lon: 27.5615, lat: 53.9045 },
      equipment: ["pull_up_bar"],
      description: null,
      address: null,
      photoId: null,
      source: "osm",
    });
  });

  it("maps a site added in the app: no external id, description, address and photo", () => {
    const [site] = parseBboxSiteRows([
      {
        ...osmRow,
        externalId: null,
        name: "Турники у школы",
        description: "Два турника и брусья.",
        address: "ул. Школьная, 21",
        photoId,
        source: "user",
      },
    ]);

    expect(site).toMatchObject({
      externalId: null,
      name: "Турники у школы",
      description: "Два турника и брусья.",
      address: "ул. Школьная, 21",
      photoId,
      source: "user",
    });
  });

  it("rejects rows with distanceMeters, without the source or with invalid ids", () => {
    expect(() => parseBboxSiteRows([{ ...osmRow, distanceMeters: 0 }])).toThrow();
    expect(() =>
      parseBboxSiteRows([Object.fromEntries(Object.entries(osmRow).filter(([key]) => key !== "source"))]),
    ).toThrow();
    expect(() => parseBboxSiteRows([{ id: "invalid" }])).toThrow();
  });
});

describe("buildSiteByIdQuery", () => {
  it("selects one visible site by a validated uuid", () => {
    const query = dialect.sqlToQuery(buildSiteByIdQuery(siteId));

    expect(query.params).toEqual([siteId]);
    expect(query.sql).toContain("sites.id = $1");
    expect(query.sql).toContain("sites.deleted_at IS NULL");
    expect(query.sql).not.toContain(siteId);
  });

  it("rejects identifiers that are not uuids", () => {
    expect(() => buildSiteByIdQuery("1; DROP TABLE sites")).toThrow();
    expect(() => buildSiteByIdQuery("node/1")).toThrow();
  });
});

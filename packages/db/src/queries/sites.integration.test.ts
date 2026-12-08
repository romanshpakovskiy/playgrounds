import type { OsmSiteInput } from "@playgrounds/shared";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as schema from "../schema";
import {
  deleteSitesMissingFromSnapshot,
  findNearbySites,
  findSiteById,
  findSitesInBoundingBox,
  upsertOsmSites,
} from "./sites";

const databaseUrl = process.env.TEST_DATABASE_URL;
// В CI интеграционные тесты обязательны: без базы они падают, а не пропускаются.
const describePostgis = process.env.CI
  ? describe
  : describe.runIf(Boolean(databaseUrl));

const center: OsmSiteInput = {
  externalId: "node/1001",
  city: "minsk",
  name: "Central site",
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar"],
  sourceTags: { leisure: "fitness_station" },
};

const nearby: OsmSiteInput = {
  ...center,
  externalId: "node/1002",
  name: "Nearby site",
  location: { lon: 27.562, lat: 53.9045 },
  equipment: [],
};

const farAway: OsmSiteInput = {
  ...center,
  externalId: "node/1003",
  name: "Far site",
  location: { lon: 27.65, lat: 53.9045 },
};

describePostgis("PostGIS sites queries", () => {
  let client: Sql | undefined;
  let db: PostgresJsDatabase<typeof schema> | undefined;

  const getDatabase = () => {
    if (!db) {
      throw new Error("Test database is not initialized");
    }
    return db;
  };

  beforeAll(() => {
    if (!databaseUrl) {
      throw new Error(
        "TEST_DATABASE_URL is required: PostGIS integration tests are mandatory in CI.",
      );
    }
    client = postgres(databaseUrl, { max: 1 });
    db = drizzle(client, { schema });
  });

  beforeEach(async () => {
    await getDatabase().delete(schema.sites);
  });

  afterAll(async () => {
    if (db) {
      await db.delete(schema.sites);
    }
    await client?.end();
  });

  it("finds ordered nearby sites and updates rather than duplicates OSM sites", async () => {
    const database = getDatabase();
    expect(await upsertOsmSites(database, [center, nearby, farAway])).toBe(3);

    const firstResult = await findNearbySites(database, {
      lon: 27.5615,
      lat: 53.9045,
      radius: 1_000,
      limit: 50,
    });
    expect(firstResult.map((site) => site.externalId)).toEqual([
      "node/1001",
      "node/1002",
    ]);
    expect(firstResult[0]?.distanceMeters).toBe(0);
    expect(firstResult[1]?.distanceMeters).toBeGreaterThan(0);
    expect(firstResult[1]?.equipment).toEqual([]);
    const originalId = firstResult[0]?.id;

    // Площадка из OSM: описания, адреса и фото нет, источник — osm (спецификация 0004).
    expect(firstResult[0]).toMatchObject({
      source: "osm",
      description: null,
      address: null,
      photoId: null,
    });

    expect(
      await upsertOsmSites(database, [
        { ...center, name: "Updated site", equipment: ["dip_bars"] },
      ]),
    ).toBe(1);
    expect(await database.$count(schema.sites)).toBe(3);

    const secondResult = await findNearbySites(database, {
      lon: 27.5615,
      lat: 53.9045,
      radius: 1_000,
      limit: 50,
    });
    expect(secondResult[0]).toMatchObject({
      id: originalId,
      externalId: "node/1001",
      name: "Updated site",
      equipment: ["dip_bars"],
      location: center.location,
    });
  });

  it("returns sites within a bounding box and applies equipment filter", async () => {
    const database = getDatabase();
    await upsertOsmSites(database, [center, nearby, farAway]);

    const within = await findSitesInBoundingBox(database, {
      west: 27.55,
      south: 53.9,
      east: 27.57,
      north: 53.91,
      limit: 50,
    });
    expect(within.map((site) => site.externalId).sort()).toEqual([
      "node/1001",
      "node/1002",
    ]);

    const filtered = await findSitesInBoundingBox(database, {
      west: 27.55,
      south: 53.9,
      east: 27.57,
      north: 53.91,
      equipment: ["pull_up_bar"],
      limit: 50,
    });
    expect(filtered.map((site) => site.externalId)).toEqual(["node/1001"]);
  });

  it("removes only the rows missing from the snapshot and never on an empty one", async () => {
    const database = getDatabase();
    await upsertOsmSites(database, [center, nearby, farAway]);

    const removed = await deleteSitesMissingFromSnapshot(database, "minsk", [
      center.externalId,
      nearby.externalId,
    ]);
    expect(removed).toBe(1);

    const remaining = await findSitesInBoundingBox(database, {
      west: 27.5,
      south: 53.85,
      east: 27.7,
      north: 53.95,
      limit: 50,
    });
    expect(remaining.map((site) => site.externalId).sort()).toEqual([
      "node/1001",
      "node/1002",
    ]);

    // Повторный запуск с тем же снимком ничего не удаляет; пустой снимок отклоняется.
    expect(
      await deleteSitesMissingFromSnapshot(database, "minsk", [
        center.externalId,
        nearby.externalId,
      ]),
    ).toBe(0);
    await expect(deleteSitesMissingFromSnapshot(database, "minsk", [])).rejects.toThrow();
  });

  it("finds one site by id and nothing for an unknown id", async () => {
    const database = getDatabase();
    await upsertOsmSites(database, [center]);
    const [site] = await findSitesInBoundingBox(database, {
      west: 27.55,
      south: 53.9,
      east: 27.57,
      north: 53.91,
      limit: 50,
    });

    expect(site).toBeDefined();
    if (!site) {
      throw new Error("Expected the OSM site in the bounding box");
    }
    expect(await findSiteById(database, site.id)).toEqual(site);
    expect(
      await findSiteById(database, "123e4567-e89b-42d3-a456-426614174000"),
    ).toBeNull();
    await expect(findSiteById(database, "node/1001")).rejects.toThrow();
  });
});

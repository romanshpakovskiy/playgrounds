import type { OsmSiteInput, SiteInput } from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { getPhoto } from "./photos";
import { findSiteById, findSitesInBoundingBox, syncOsmSnapshot } from "./sites";
import { createOwnSite, deleteSite, updateSite } from "./siteEdits";
import { createTestDatabase, rawRows } from "./testDatabase";

const testDatabase = createTestDatabase();
// В CI интеграционные тесты обязательны: без базы они падают, а не пропускаются.
const describePostgis = process.env.CI
  ? describe
  : describe.runIf(Boolean(process.env.TEST_DATABASE_URL));

const center: OsmSiteInput = {
  externalId: "node/3001",
  city: "minsk",
  name: "Турники в парке",
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar"],
  sourceTags: { leisure: "fitness_station" },
};

const other: OsmSiteInput = {
  ...center,
  externalId: "node/3002",
  name: "Брусья во дворе",
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["parallel_bars"],
};

const input: SiteInput = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location: { lon: 27.58, lat: 53.92 },
  equipment: ["pull_up_bar"],
};

const photo = { data: Buffer.from("RIFF-webp-bytes"), width: 1280, height: 960 };
const bbox = { west: 27.5, south: 53.85, east: 27.7, north: 53.95, limit: 50 };

/** Площадка, как её видит карта, по внешнему идентификатору OSM; нет — ошибка теста. */
const osmSite = async (externalId: string) => {
  const site = (await findSitesInBoundingBox(testDatabase.getDatabase(), bbox)).find(
    (item) => item.externalId === externalId,
  );
  if (!site) {
    throw new Error(`Expected the site ${externalId} on the map`);
  }
  return site;
};

const siteRows = (externalId: string) =>
  rawRows(
    testDatabase.getDatabase(),
    sql`SELECT id, deleted_at AS "deletedAt" FROM sites WHERE external_id = ${externalId}`,
  );

describePostgis("OSM import against admin edits and deletions", () => {
  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("updates what the admin did not touch and keeps the edited name, point and equipment", async () => {
    const database = testDatabase.getDatabase();
    await syncOsmSnapshot(database, [center, other], "minsk");
    const site = await osmSite(center.externalId);
    await updateSite(database, site.id, {
      name: "Название админа",
      location: { lon: 27.6, lat: 53.92 },
      equipment: ["rings"],
    });

    // В OSM поменяли всё подряд: название, точку, снаряды и теги.
    const result = await syncOsmSnapshot(
      database,
      [
        {
          ...center,
          name: "Новое название в OSM",
          location: { lon: 27.57, lat: 53.91 },
          equipment: ["parallel_bars"],
          sourceTags: { leisure: "fitness_station", sport: "fitness" },
        },
        { ...other, name: "Переименовали в OSM" },
      ],
      "minsk",
    );

    expect(result).toEqual({ imported: 2, removed: 0 });
    expect(await findSiteById(database, site.id)).toMatchObject({
      id: site.id,
      name: "Название админа",
      location: { lon: 27.6, lat: 53.92 },
      equipment: ["rings"],
      // Не правит администратор только город и теги — они приходят из снимка.
      city: "minsk",
    });
    const [row] = await rawRows(
      database,
      sql`SELECT source_tags AS tags, locked_fields AS "lockedFields" FROM sites
          WHERE sites.id = ${site.id}`,
    );
    expect(row).toMatchObject({
      tags: { leisure: "fitness_station", sport: "fitness" },
      lockedFields: ["name", "location", "equipment"],
    });
    expect((await osmSite(other.externalId)).name).toBe("Переименовали в OSM");
  });

  it("does not bring back a site the admin deleted while its object is still in OSM", async () => {
    const database = testDatabase.getDatabase();
    await syncOsmSnapshot(database, [center, other], "minsk");
    const site = await osmSite(center.externalId);
    expect(await deleteSite(database, site.id)).toBe(true);

    const result = await syncOsmSnapshot(
      database,
      [{ ...center, name: "Изменили в OSM" }, other],
      "minsk",
    );

    expect(result).toEqual({ imported: 2, removed: 0 });
    expect(await findSiteById(database, site.id)).toBeNull();
    expect(
      (await findSitesInBoundingBox(database, bbox)).map((item) => item.externalId),
    ).toEqual([other.externalId]);
    // Запись та же, с отметкой удаления, — а не вторая копия площадки.
    const rows = await siteRows(center.externalId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: site.id, deletedAt: expect.stringMatching(/^\d{4}/) });
  });

  it("removes the deletion mark together with the record and its photo once the object is gone from OSM", async () => {
    const database = testDatabase.getDatabase();
    await syncOsmSnapshot(database, [center, other], "minsk");
    const site = await osmSite(center.externalId);
    const withPhoto = await updateSite(
      database,
      site.id,
      { name: "Турники в парке" },
      { action: "replace", photo },
    );
    await deleteSite(database, site.id);

    const result = await syncOsmSnapshot(database, [other], "minsk");

    expect(result).toEqual({ imported: 1, removed: 1 });
    expect(await siteRows(center.externalId)).toEqual([]);
    expect(await getPhoto(database, withPhoto?.photoId ?? "")).toBeNull();
    expect((await osmSite(other.externalId)).id).toBeDefined();
  });

  it("removes a site that is gone from OSM together with the photo the admin added to it", async () => {
    const database = testDatabase.getDatabase();
    await syncOsmSnapshot(database, [center, other], "minsk");
    const site = await osmSite(center.externalId);
    const withPhoto = await updateSite(
      database,
      site.id,
      { name: "Турники в парке" },
      { action: "replace", photo },
    );

    expect(await syncOsmSnapshot(database, [other], "minsk")).toEqual({
      imported: 1,
      removed: 1,
    });
    expect(await siteRows(center.externalId)).toEqual([]);
    expect(await getPhoto(database, withPhoto?.photoId ?? "")).toBeNull();
  });

  it("leaves the sites added in the app alone", async () => {
    const database = testDatabase.getDatabase();
    const own = await createOwnSite(database, input, { city: "minsk", photo });

    // Своих площадок в снимке OSM нет — импорт не должен считать их пропавшими.
    const result = await syncOsmSnapshot(database, [center], "minsk");

    expect(result).toEqual({ imported: 1, removed: 0 });
    expect(await findSiteById(database, own.id)).toEqual(own);
    expect(await getPhoto(database, own.photoId ?? "")).not.toBeNull();
  });
});

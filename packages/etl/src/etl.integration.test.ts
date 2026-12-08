import {
  closeDb,
  createOwnSite,
  findSiteById,
  getDb,
  photos,
  siteProposals,
  sites,
} from "@playgrounds/db";
import type { SiteInput } from "@playgrounds/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { runOsmEtl } from "./etl";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
// В CI интеграционные тесты обязательны: без базы они падают, а не пропускаются.
const describePostgis = process.env.CI
  ? describe
  : describe.runIf(Boolean(testDatabaseUrl));

const element = (id: number, name: string) => ({
  type: "node",
  id,
  lon: 27.5615,
  lat: 53.9045,
  tags: { leisure: "fitness_station", fitness_station: "horizontal_bar", name },
});

const makeFetch = (payload: unknown) =>
  vi.fn().mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );

const etlOptions = { city: "minsk", overpassUrl: "https://example.test/api" };

const input: SiteInput = {
  name: "Турники у школы",
  location: { lon: 27.58, lat: 53.92 },
  equipment: ["pull_up_bar"],
};

const savedSites = async () =>
  getDb()
    .select({ externalId: sites.externalId, name: sites.name })
    .from(sites)
    .orderBy(sites.externalId);

describePostgis("runOsmEtl with the default save", () => {
  beforeAll(() => {
    if (!testDatabaseUrl) {
      throw new Error(
        "TEST_DATABASE_URL is required: PostGIS integration tests are mandatory in CI.",
      );
    }
    // Сохранение по умолчанию берёт базу из DATABASE_URL — так же, как CLI.
    // Для теста это тестовая база.
    vi.stubEnv("DATABASE_URL", testDatabaseUrl);
  });

  // В CI база тестов — та же, куда затем сеют данные для e2e: после тестов она должна
  // остаться пустой.
  const clear = async () => {
    const database = getDb();
    await database.delete(siteProposals);
    await database.delete(sites);
    await database.delete(photos);
  };

  beforeEach(clear);

  afterAll(async () => {
    await clear();
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("writes the snapshot to the database", async () => {
    const result = await runOsmEtl({
      ...etlOptions,
      fetchImpl: makeFetch({ elements: [element(1, "Site 1"), element(2, "Site 2")] }),
    });

    expect(result).toEqual({ fetched: 2, imported: 2, removed: 0 });
    expect(await savedSites()).toEqual([
      { externalId: "node/1", name: "Site 1" },
      { externalId: "node/2", name: "Site 2" },
    ]);
  });

  it("updates on the next run, drops what is gone from OSM and keeps the site added in the app", async () => {
    const own = await createOwnSite(getDb(), input, { city: "minsk", photo: null });
    await runOsmEtl({
      ...etlOptions,
      fetchImpl: makeFetch({ elements: [element(1, "Site 1"), element(2, "Site 2")] }),
    });

    const result = await runOsmEtl({
      ...etlOptions,
      fetchImpl: makeFetch({ elements: [element(1, "Renamed in OSM")] }),
    });

    expect(result).toEqual({ fetched: 1, imported: 1, removed: 1 });
    expect(await savedSites()).toEqual([
      { externalId: "node/1", name: "Renamed in OSM" },
      { externalId: null, name: "Турники у школы" },
    ]);
    expect(await findSiteById(getDb(), own.id)).toEqual(own);
  });

  it("leaves the database unchanged when the snapshot is empty", async () => {
    await runOsmEtl({
      ...etlOptions,
      fetchImpl: makeFetch({ elements: [element(1, "Site 1")] }),
    });

    await expect(
      runOsmEtl({ ...etlOptions, fetchImpl: makeFetch({ elements: [] }) }),
    ).rejects.toThrow(/no outdoor training sites/);
    expect(await savedSites()).toEqual([{ externalId: "node/1", name: "Site 1" }]);
  });
});

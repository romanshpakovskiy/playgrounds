import { SITE_LIMITS, type OsmSiteInput, type SiteInput } from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  ProposalAlreadyDecidedError,
  ProposalNotFoundError,
  createProposal,
  decideProposal,
  deleteRejectedProposals,
  findProposalById,
  listProposals,
} from "./proposals";
import { getPhoto, getPublishedPhoto } from "./photos";
import { findSiteById, findSitesInBoundingBox, upsertOsmSites } from "./sites";
import { createOwnSite, deleteSite, updateSite } from "./siteEdits";
import { createTestDatabase, rawRows } from "./testDatabase";

const testDatabase = createTestDatabase();
// В CI интеграционные тесты обязательны: без базы они падают, а не пропускаются.
const describePostgis = process.env.CI
  ? describe
  : describe.runIf(Boolean(process.env.TEST_DATABASE_URL));

const center: OsmSiteInput = {
  externalId: "node/2001",
  city: "minsk",
  name: "OSM site",
  location: { lon: 27.5615, lat: 53.9045 },
  equipment: ["pull_up_bar"],
  sourceTags: { leisure: "fitness_station" },
};

const input: SiteInput = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["pull_up_bar", "parallel_bars"],
};

const photo = { data: Buffer.from("RIFF-webp-bytes"), width: 1280, height: 960 };
const anotherPhoto = { data: Buffer.from("RIFF-another-webp"), width: 800, height: 600 };

const bbox = { west: 27.5, south: 53.85, east: 27.7, north: 53.95, limit: 50 };

describePostgis("Proposals", () => {
  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("creates a pending proposal with its photo and keeps it off the public map", async () => {
    const database = testDatabase.getDatabase();

    const proposal = await createProposal(database, input, photo);

    expect(proposal).toMatchObject({
      name: "Турники у школы",
      description: "Два турника и брусья.",
      address: "ул. Школьная, 21",
      location: { lon: 27.57, lat: 53.905 },
      equipment: ["pull_up_bar", "parallel_bars"],
      status: "pending",
      decidedAt: null,
      siteId: null,
    });
    expect(proposal.photoId).not.toBeNull();
    expect((await getPhoto(database, proposal.photoId ?? ""))?.data.equals(photo.data)).toBe(
      true,
    );
    expect((await listProposals(database, "pending")).map((item) => item.id)).toEqual([
      proposal.id,
    ]);
    expect(await findSitesInBoundingBox(database, bbox)).toEqual([]);
  });

  it("creates a proposal without a photo and without an address", async () => {
    const proposal = await createProposal(
      testDatabase.getDatabase(),
      {
        name: "Турник во дворе",
        location: input.location,
      },
      null,
    );

    expect(proposal).toMatchObject({
      description: null,
      address: null,
      equipment: [],
      photoId: null,
    });
  });

  it("rejects input without a name or a point", async () => {
    const database = testDatabase.getDatabase();

    await expect(
      createProposal(database, { ...input, name: "   " }, null),
    ).rejects.toThrow();
    await expect(createProposal(database, { ...input, location: { lon: 999, lat: 0 } }, null))
      .rejects.toThrow();
  });

  it("stores no photo when the proposal itself cannot be saved", async () => {
    const database = testDatabase.getDatabase();

    await expect(
      createProposal(database, { ...input, name: "x".repeat(SITE_LIMITS.name + 1) }, photo),
    ).rejects.toThrow();

    expect(await rawRows(database, sql`SELECT id FROM photos`)).toEqual([]);
    expect(await listProposals(database, "pending")).toEqual([]);
  });

  it("approves: creates a site of the user source with the proposal's fields and photo", async () => {
    const database = testDatabase.getDatabase();
    const { id, photoId } = await createProposal(database, input, photo);

    const approved = await decideProposal(database, id, "approve", "minsk");

    expect(approved.status).toBe("approved");
    expect(approved.decidedAt).toBeInstanceOf(Date);
    expect(approved.photoId).toBe(photoId);

    const site = await findSiteById(database, approved.siteId ?? "");
    expect(site).toMatchObject({
      externalId: null,
      source: "user",
      name: "Турники у школы",
      description: "Два турника и брусья.",
      address: "ул. Школьная, 21",
      location: input.location,
      equipment: ["pull_up_bar", "parallel_bars"],
      photoId,
    });
    expect(await findSitesInBoundingBox(database, bbox)).toHaveLength(1);
    expect((await listProposals(database, "pending"))).toEqual([]);
  });

  it("rejects: keeps the record and deletes the photo", async () => {
    const database = testDatabase.getDatabase();
    const { id, photoId } = await createProposal(database, input, photo);

    const rejected = await decideProposal(database, id, "reject", "minsk");

    expect(rejected).toMatchObject({ status: "rejected", photoId: null, siteId: null });
    expect(await getPhoto(database, photoId ?? "")).toBeNull();
    expect(await findSitesInBoundingBox(database, bbox)).toEqual([]);
    expect((await findProposalById(database, id))?.status).toBe("rejected");
  });

  it("refuses a second decision and leaves the data unchanged", async () => {
    const database = testDatabase.getDatabase();
    const { id } = await createProposal(database, input, null);
    const approved = await decideProposal(database, id, "approve", "minsk");

    await expect(decideProposal(database, id, "reject", "minsk")).rejects.toBeInstanceOf(
      ProposalAlreadyDecidedError,
    );

    expect(await findProposalById(database, id)).toMatchObject({
      status: "approved",
      siteId: approved.siteId,
    });
    expect(await findSitesInBoundingBox(database, bbox)).toHaveLength(1);
  });

  it("fails for an unknown proposal and for an identifier that is not a uuid", async () => {
    const database = testDatabase.getDatabase();

    await expect(
      decideProposal(database, "123e4567-e89b-42d3-a456-426614174000", "approve", "minsk"),
    ).rejects.toBeInstanceOf(ProposalNotFoundError);
    await expect(decideProposal(database, "1; DROP TABLE", "approve", "minsk")).rejects.toThrow();
  });

  it("deletes rejected proposals decided before the date and keeps the rest", async () => {
    const database = testDatabase.getDatabase();
    const old = await createProposal(database, { ...input, name: "Старая" }, null);
    const recent = await createProposal(database, { ...input, name: "Свежая" }, null);
    const kept = await createProposal(database, { ...input, name: "Принятая" }, null);
    // Непроверенная заявка не имеет решения — очистка её не касается вовсе.
    const pending = await createProposal(database, { ...input, name: "Ожидающая" }, null);
    await decideProposal(database, old.id, "reject", "minsk");
    await decideProposal(database, recent.id, "reject", "minsk");
    await decideProposal(database, kept.id, "approve", "minsk");
    await database.execute(sql`
      UPDATE site_proposals
      SET decided_at = now() - interval '100 days'
      WHERE site_proposals.id = ${old.id}
    `);
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

    expect(await deleteRejectedProposals(database, cutoff)).toBe(1);

    expect(await findProposalById(database, old.id)).toBeNull();
    expect(await findProposalById(database, recent.id)).not.toBeNull();
    expect(await findProposalById(database, kept.id)).not.toBeNull();
    expect(await findProposalById(database, pending.id)).not.toBeNull();
  });
});

/** Время из `execute` возвращается строкой Postgres — публичные схемы приводят его к дате сами. */
const timestamp = expect.stringMatching(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/);

/** Единственный результат запроса: пустой ответ здесь — ошибка теста, а не `undefined`. */
const only = <T>(items: readonly T[]): T => {
  const [item] = items;
  if (!item) {
    throw new Error("Expected exactly one row");
  }
  return item;
};

describePostgis("Site edits", () => {
  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  const rawSite = (id: string) =>
    rawRows(
      testDatabase.getDatabase(),
      sql`SELECT source, locked_fields AS "lockedFields", edited_at AS "editedAt",
            deleted_at AS "deletedAt"
          FROM sites WHERE sites.id = ${id}`,
    ).then((rows) => rows[0]);

  it("adds a site that is published at once, with its photo", async () => {
    const database = testDatabase.getDatabase();

    const site = await createOwnSite(database, input, { city: "minsk", photo });

    expect(site).toMatchObject({ externalId: null, source: "user", name: "Турники у школы" });
    expect(site.photoId).not.toBeNull();
    expect(await findSiteById(database, site.id)).toEqual(site);
    expect((await findSitesInBoundingBox(database, bbox)).map((item) => item.id)).toEqual([
      site.id,
    ]);
  });

  it("leaves no photo behind when the site cannot be saved", async () => {
    const database = testDatabase.getDatabase();

    // Фото вставляется первым, а затем запись площадки не проходит проверку —
    // транзакция откатывает и то и другое.
    await expect(
      createOwnSite(
        database,
        { ...input, name: "x".repeat(SITE_LIMITS.name + 1) },
        { city: "minsk", photo },
      ),
    ).rejects.toThrow();

    expect(await rawRows(database, sql`SELECT id FROM photos`)).toEqual([]);
    expect(await findSitesInBoundingBox(database, bbox)).toEqual([]);
  });

  it("changes only the given fields", async () => {
    const database = testDatabase.getDatabase();
    const site = await createOwnSite(database, input, { city: "minsk", photo });

    const updated = await updateSite(database, site.id, {
      name: "Новое название",
      address: "Новый адрес",
    });

    expect(updated).toMatchObject({
      name: "Новое название",
      address: "Новый адрес",
      description: "Два турника и брусья.",
      photoId: site.photoId,
      location: input.location,
    });
    expect(await rawSite(site.id)).toMatchObject({ editedAt: timestamp });
  });

  it("locks only the fields the admin actually changed on a site loaded from OSM", async () => {
    const database = testDatabase.getDatabase();
    await upsertOsmSites(database, [center]);
    const site = only(await findSitesInBoundingBox(database, bbox));

    await updateSite(database, site.id, { name: "Renamed" });
    expect((await rawSite(site.id))?.lockedFields).toEqual(["name"]);

    // Описание импорт не трогает — замок не нужен; то же название — не изменение.
    await updateSite(database, site.id, { description: "Описание", name: "Renamed" });
    expect((await rawSite(site.id))?.lockedFields).toEqual(["name"]);

    await updateSite(database, site.id, { location: { lon: 27.58, lat: 53.91 } });
    expect((await rawSite(site.id))?.lockedFields).toEqual(["name", "location"]);

    // Тот же набор снарядов в другом порядке — не изменение.
    await upsertOsmSites(database, [
      { ...center, equipment: ["pull_up_bar", "rings"] },
    ]);
    await updateSite(database, site.id, { equipment: ["rings", "pull_up_bar"] });
    expect((await rawSite(site.id))?.lockedFields).toEqual(["name", "location"]);

    await updateSite(database, site.id, { equipment: ["rings"] });
    expect((await rawSite(site.id))?.lockedFields).toEqual([
      "name",
      "location",
      "equipment",
    ]);
  });

  it("never locks fields of a site added in the app", async () => {
    const database = testDatabase.getDatabase();
    const site = await createOwnSite(database, input, { city: "minsk", photo: null });

    await updateSite(database, site.id, { name: "Renamed", equipment: [] });

    expect((await rawSite(site.id))?.lockedFields).toEqual([]);
  });

  it("replaces the photo and deletes the previous one", async () => {
    const database = testDatabase.getDatabase();
    const site = await createOwnSite(database, input, { city: "minsk", photo });

    const updated = await updateSite(database, site.id, { name: input.name }, {
      action: "replace",
      photo: anotherPhoto,
    });

    expect(updated?.photoId).not.toBe(site.photoId);
    expect(await getPhoto(database, site.photoId ?? "")).toBeNull();
    expect(
      (await getPhoto(database, updated?.photoId ?? ""))?.data.equals(anotherPhoto.data),
    ).toBe(true);

    const removed = await updateSite(database, site.id, { name: input.name }, {
      action: "remove",
    });

    expect(removed?.photoId).toBeNull();
    expect(await getPhoto(database, updated?.photoId ?? "")).toBeNull();
  });

  it("rejects an empty patch and malformed identifiers", async () => {
    const database = testDatabase.getDatabase();
    const site = await createOwnSite(database, input, { city: "minsk", photo: null });

    await expect(updateSite(database, site.id, {})).rejects.toThrow();
    await expect(updateSite(database, "not-a-uuid", { name: "x" })).rejects.toThrow();
  });

  it("deletes a site loaded from OSM with a mark and hides it from every public query", async () => {
    const database = testDatabase.getDatabase();
    await upsertOsmSites(database, [center]);
    const site = only(await findSitesInBoundingBox(database, bbox));

    expect(await deleteSite(database, site.id)).toBe(true);

    expect(await findSiteById(database, site.id)).toBeNull();
    expect(await findSitesInBoundingBox(database, bbox)).toEqual([]);
    expect(await rawSite(site.id)).toMatchObject({ deletedAt: timestamp });
    expect(await deleteSite(database, site.id)).toBe(false);
  });

  it("deletes a site added in the app together with its photo", async () => {
    const database = testDatabase.getDatabase();
    const site = await createOwnSite(database, input, { city: "minsk", photo });

    expect(await deleteSite(database, site.id)).toBe(true);

    expect(await findSiteById(database, site.id)).toBeNull();
    expect(await rawSite(site.id)).toBeUndefined();
    expect(await getPhoto(database, site.photoId ?? "")).toBeNull();
  });

  it("keeps the approved proposal when its site is deleted", async () => {
    const database = testDatabase.getDatabase();
    const { id } = await createProposal(database, input, null);
    const approved = await decideProposal(database, id, "approve", "minsk");

    expect(await deleteSite(database, approved.siteId ?? "")).toBe(true);

    expect(await findProposalById(database, id)).toMatchObject({
      status: "approved",
      siteId: null,
    });
  });
});

describePostgis("Published photos", () => {
  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
  });

  it("serves the photo of a site on the map and no other photo", async () => {
    const database = testDatabase.getDatabase();
    const site = await createOwnSite(database, input, { city: "minsk", photo });
    const proposal = await createProposal(
      database,
      { ...input, name: "Ещё не проверена" },
      anotherPhoto,
    );
    const removed = await createOwnSite(
      database,
      { ...input, name: "Удалена с карты" },
      { city: "minsk", photo: { data: Buffer.from("RIFF-third-webp"), width: 640, height: 480 } },
    );
    await deleteSite(database, removed.id);

    expect((await getPublishedPhoto(database, site.photoId ?? ""))?.data).toEqual(
      photo.data,
    );
    // Фото заявки ещё не прошло проверку, фото удалённой площадки с карты снято.
    expect(await getPublishedPhoto(database, proposal.photoId ?? "")).toBeNull();
    expect(await getPublishedPhoto(database, removed.photoId ?? "")).toBeNull();
    expect(
      await getPublishedPhoto(database, "123e4567-e89b-42d3-a456-426614174000"),
    ).toBeNull();
    await expect(getPublishedPhoto(database, "not-a-uuid")).rejects.toThrow();
  });
});

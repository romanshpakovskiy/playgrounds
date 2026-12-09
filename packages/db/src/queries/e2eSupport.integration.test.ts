import { type SiteInput } from "@playgrounds/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { closeDb } from "../connection";
import { getPhoto } from "./photos";
import { createProposal, decideProposal, findProposalById } from "./proposals";
import { findSiteById, findSitesInBoundingBox, upsertOsmSites } from "./sites";
import { createOwnSite, deleteSite } from "./siteEdits";
import {
  readProposalForCheck,
  removeApprovedProposalForCheck,
  removePendingProposalForCheck,
  removeRejectedProposalForCheck,
  removeSiteRowForCheck,
  createTestDatabase,
  rawRows,
} from "./testDatabase";
import { sql } from "drizzle-orm";

const testDatabase = createTestDatabase();
const describePostgis = process.env.CI
  ? describe
  : describe.runIf(Boolean(process.env.TEST_DATABASE_URL));

const input: SiteInput = {
  name: "Турники у школы",
  description: "",
  address: null,
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["pull_up_bar"],
};
const photo = { data: Buffer.from("RIFF-webp-bytes"), width: 1280, height: 960 };

describePostgis("support of end-to-end tests", () => {
  beforeAll(() => {
    // Функции работают с базой приложения; в тестах это та же тестовая база.
    vi.stubEnv("DATABASE_URL", process.env.TEST_DATABASE_URL);
  });

  beforeEach(async () => {
    await testDatabase.clear();
  });

  afterAll(async () => {
    await testDatabase.close();
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("reads a proposal and the size of its photo from the application database", async () => {
    const created = await createProposal(testDatabase.getDatabase(), input, photo);
    const withoutPhoto = await createProposal(testDatabase.getDatabase(), input, null);

    const read = await readProposalForCheck(created.id);
    expect(read.proposal).toMatchObject({ id: created.id, name: "Турники у школы", status: "pending" });
    expect(read.photoBytes).toBe(photo.data.length);

    const bare = await readProposalForCheck(withoutPhoto.id);
    expect(bare.proposal?.photoId).toBeNull();
    expect(bare.photoBytes).toBeNull();

    expect((await readProposalForCheck(created.id)).proposal).not.toBeNull();
    await removePendingProposalForCheck(created.id);
    expect((await readProposalForCheck(created.id)).proposal).toBeNull();
  });

  it("removes a pending proposal together with its photo and leaves decided ones alone", async () => {
    const database = testDatabase.getDatabase();
    const pending = await createProposal(database, input, photo);
    const approved = await createProposal(database, { ...input, name: "Другая площадка" }, photo);
    await decideProposal(database, approved.id, "approve", "minsk");

    expect(await removePendingProposalForCheck(approved.id)).toBe(false);
    expect((await findProposalById(database, approved.id))?.status).toBe("approved");

    expect(await removePendingProposalForCheck(pending.id)).toBe(true);
    expect(await findProposalById(database, pending.id)).toBeNull();
    expect(await getPhoto(database, pending.photoId ?? "")).toBeNull();
    // Повторный вызов не находит заявку — и не мешает.
    expect(await removePendingProposalForCheck(pending.id)).toBe(false);
  });

  it("refuses an identifier that is not a uuid", async () => {
    for (const id of ["node/1", "", "1; DROP TABLE site_proposals"]) {
      await expect(removePendingProposalForCheck(id)).rejects.toThrow();
      await expect(readProposalForCheck(id)).rejects.toThrow();
      await expect(removeApprovedProposalForCheck(id)).rejects.toThrow();
      await expect(removeRejectedProposalForCheck(id)).rejects.toThrow();
    }
  });

  it("removes an approved proposal together with its site and the transferred photo", async () => {
    const database = testDatabase.getDatabase();
    const approved = await createProposal(database, input, photo);
    await decideProposal(database, approved.id, "approve", "minsk");

    const decided = await findProposalById(database, approved.id);
    expect(decided).toMatchObject({ status: "approved", siteId: expect.any(String) });
    // Фото перешло площадке: заявка и площадка указывают на один его идентификатор.
    expect(decided?.photoId).toBe(approved.photoId);
    expect(await getPhoto(database, approved.photoId ?? "")).not.toBeNull();
    expect(await findSiteById(database, decided?.siteId ?? "")).not.toBeNull();

    expect(await removeApprovedProposalForCheck(approved.id)).toBe(true);

    expect(await findProposalById(database, approved.id)).toBeNull();
    expect(await findSiteById(database, decided?.siteId ?? "")).toBeNull();
    expect(await getPhoto(database, approved.photoId ?? "")).toBeNull();
    // Повторный вызов не находит заявку — и не мешает.
    expect(await removeApprovedProposalForCheck(approved.id)).toBe(false);
  });

  it("leaves proposals of other statuses to their own cleaners", async () => {
    const database = testDatabase.getDatabase();
    const pending = await createProposal(database, input, null);
    const rejected = await createProposal(database, { ...input, name: "Отклонённая" }, photo);
    await decideProposal(database, rejected.id, "reject", "minsk");

    expect(await removeApprovedProposalForCheck(pending.id)).toBe(false);
    expect(await removeApprovedProposalForCheck(rejected.id)).toBe(false);
    expect(await removeRejectedProposalForCheck(pending.id)).toBe(false);

    expect(await findProposalById(database, pending.id)).not.toBeNull();
    expect(await removePendingProposalForCheck(pending.id)).toBe(true);
    expect(await removeRejectedProposalForCheck(rejected.id)).toBe(true);
  });

  it("removes a rejected proposal and any photo that might have stayed", async () => {
    const database = testDatabase.getDatabase();
    const rejected = await createProposal(database, input, photo);
    await decideProposal(database, rejected.id, "reject", "minsk");

    // Отклонение уже удалило фото и убрало ссылку из заявки (спецификация 0004).
    const decided = await findProposalById(database, rejected.id);
    expect(decided).toMatchObject({ status: "rejected", photoId: null });
    expect(await getPhoto(database, rejected.photoId ?? "")).toBeNull();

    expect(await removeRejectedProposalForCheck(rejected.id)).toBe(true);
    expect(await findProposalById(database, rejected.id)).toBeNull();
    // Повторный вызов не находит заявку — и не мешает.
    expect(await removeRejectedProposalForCheck(rejected.id)).toBe(false);
  });

  it("removes any site row for a check: own sites and the soft-deleted OSM records", async () => {
    const database = testDatabase.getDatabase();
    const own = await createOwnSite(database, input, { city: "minsk", photo });

    // Площадка из OSM с уникальным объектом: после deleteSite она остаётся мягко
    // удалённой записью — именно её и приходится убирать после сквозного теста.
    const imported = await upsertOsmSites(database, [
      {
        externalId: "node/3001",
        city: "minsk",
        name: "Турники в парке",
        location: { lon: 27.5615, lat: 53.9045 },
        equipment: ["pull_up_bar"],
        sourceTags: {},
      },
    ]);
    expect(imported).toBe(1);
    const osm = (
      await findSitesInBoundingBox(database, { west: 27.5, south: 53.85, east: 27.7, north: 53.95, limit: 50 })
    ).find((site) => site.externalId === "node/3001");
    expect(osm).toBeDefined();
    expect(await deleteSite(database, osm?.id ?? "")).toBe(true);
    expect(await findSiteById(database, osm?.id ?? "")).toBeNull();

    expect(await removeSiteRowForCheck(own.id)).toBe(true);
    expect(await findSiteById(database, own.id)).toBeNull();
    expect(await getPhoto(database, own.photoId ?? "")).toBeNull();

    expect(await removeSiteRowForCheck(osm?.id ?? "")).toBe(true);
    // Запись ушла целиком — не просто скрыта отметкой удаления.
    const leftovers = await rawRows(
      database,
      sql`SELECT id FROM sites WHERE sites.id = ${osm?.id ?? ""}`,
    );
    expect(leftovers).toEqual([]);
    // Повторный вызов не находит строку — и не мешает.
    expect(await removeSiteRowForCheck(osm?.id ?? "")).toBe(false);

    for (const id of ["node/1", "", "1; DROP TABLE sites"]) {
      await expect(removeSiteRowForCheck(id), id).rejects.toThrow();
    }
  });
});

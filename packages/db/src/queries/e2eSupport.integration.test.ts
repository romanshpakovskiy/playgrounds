import { type SiteInput } from "@playgrounds/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { closeDb } from "../connection";
import { getPhoto } from "./photos";
import { createProposal, decideProposal, findProposalById } from "./proposals";
import {
  readProposalForCheck,
  removePendingProposalForCheck,
  createTestDatabase,
} from "./testDatabase";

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
    }
  });
});

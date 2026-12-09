import type { Proposal } from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { z } from "zod";

import { getDb } from "../connection";
import * as schema from "../schema";
import { getPhoto } from "./photos";
import { findProposalById } from "./proposals";

/**
 * Подключение интеграционных тестов к тестовой базе. База одна на все файлы
 * (`TEST_DATABASE_URL`), поэтому в `vitest.config.ts` файлы выполняются по очереди,
 * а `clear` очищает таблицы в порядке внешних ключей.
 */
export const createTestDatabase = () => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  let client: Sql | undefined;
  let database: PostgresJsDatabase<typeof schema> | undefined;

  const getDatabase = (): PostgresJsDatabase<typeof schema> => {
    if (database) {
      return database;
    }
    if (!databaseUrl) {
      throw new Error(
        "TEST_DATABASE_URL is required: PostGIS integration tests are mandatory in CI.",
      );
    }
    client = postgres(databaseUrl, { max: 1 });
    database = drizzle(client, { schema });
    return database;
  };

  // Подключается при необходимости: перед первым тестом файла база может быть не пуста —
  // например, после `pnpm db:seed` в той же базе.
  const clear = async (): Promise<void> => {
    const db = getDatabase();
    await db.execute(sql`DELETE FROM site_proposals`);
    await db.execute(sql`DELETE FROM sites`);
    await db.execute(sql`DELETE FROM photos`);
    // Счётчики лимита не связаны ключами с заявками — чистим своей командой.
    await db.execute(sql`DELETE FROM proposal_rate_limits`);
  };

  const close = async (): Promise<void> => {
    if (database) {
      await clear();
    }
    await client?.end({ timeout: 5 });
    client = undefined;
    database = undefined;
  };

  return { getDatabase, clear, close };
};

/** Строка таблицы как есть — для проверки служебных колонок, которых нет в публичной форме. */
export const rawRows = async (
  database: PostgresJsDatabase<typeof schema>,
  query: ReturnType<typeof sql>,
): Promise<Record<string, unknown>[]> =>
  database.execute(query) as unknown as Promise<Record<string, unknown>[]>;

/** Заявка для сверки сквозным тестом: сама запись и размер сохранённого фото. */
export type ProposalForCheck = Readonly<{
  proposal: Proposal | null;
  photoBytes: number | null;
}>;

/**
 * Для сквозных тестов (Playwright): читает заявку и размер её фото из той базы, на которой
 * работает проверяемое приложение (`DATABASE_URL`). Непроверенная заявка публично недоступна
 * — иначе и не проверить, что она не попала на карту.
 */
export const readProposalForCheck = async (id: string): Promise<ProposalForCheck> => {
  const database = getDb();
  const proposal = await findProposalById(database, z.uuid().parse(id));
  if (!proposal?.photoId) {
    return { proposal, photoBytes: null };
  }
  return { proposal, photoBytes: (await getPhoto(database, proposal.photoId))?.data.length ?? null };
};

const removedPhotoSchema = z.array(z.object({ photo_id: z.uuid().nullable() }).strict());

/**
 * Для сквозных тестов: убирает непроверенную заявку вместе с её фото — тест оставляет базу
 * как было. Заявку, по которой уже принято решение, не трогает и возвращает false.
 */
export const removePendingProposalForCheck = async (id: string): Promise<boolean> => {
  const proposalId = z.uuid().parse(id);
  return getDb().transaction(async (tx) => {
    const rows = removedPhotoSchema.parse(
      (await tx.execute(sql`
        DELETE FROM site_proposals
        WHERE site_proposals.id = ${proposalId} AND site_proposals.status = 'pending'
        RETURNING site_proposals.photo_id AS photo_id
      `)) as unknown,
    );
    const photoId = rows[0]?.photo_id;
    if (photoId) {
      await tx.execute(sql`DELETE FROM photos WHERE photos.id = ${photoId}`);
    }
    return rows.length === 1;
  });
};

/** Строка удалённой решённой заявки: площадка, созданная при одобрении, и фото. */
const removedDecidedSchema = z
  .array(
    z
      .object({
        photo_id: z.uuid().nullable(),
        site_id: z.uuid().nullable(),
      })
      .strict(),
  )
  .refine((rows) => rows.length <= 1, "at most one proposal is removed");

/**
 * Для сквозных тестов: убирает заявку после одобрения — площадку, которую она создала,
 * её фото и саму заявку. Заявка удаляется первой: её `photo_id` указывает на то же фото,
 * что и у площадки, поэтому раньше неё фото убрать нельзя (внешний ключ).
 * Заявку другого статуса не трогает и возвращает false.
 */
export const removeApprovedProposalForCheck = async (id: string): Promise<boolean> => {
  const proposalId = z.uuid().parse(id);
  return getDb().transaction(async (tx) => {
    const rows = removedDecidedSchema.parse(
      (await tx.execute(sql`
        DELETE FROM site_proposals
        WHERE site_proposals.id = ${proposalId} AND site_proposals.status = 'approved'
        RETURNING site_proposals.photo_id AS photo_id, site_proposals.site_id AS site_id
      `)) as unknown,
    );
    const row = rows[0];
    if (!row) {
      return false;
    }
    if (row.site_id) {
      await tx.execute(sql`DELETE FROM sites WHERE sites.id = ${row.site_id}`);
    }
    if (row.photo_id) {
      await tx.execute(sql`DELETE FROM photos WHERE photos.id = ${row.photo_id}`);
    }
    return true;
  });
};

/**
 * Для сквозных тестов: убирает заявку после отклонения — саму запись и фото, если
 * оно по какой-то причине осталось (отклонение удаляет фото само). Заявку другого
 * статуса не трогает и возвращает false.
 */
export const removeRejectedProposalForCheck = async (id: string): Promise<boolean> => {
  const proposalId = z.uuid().parse(id);
  return getDb().transaction(async (tx) => {
    const rows = removedPhotoSchema.parse(
      (await tx.execute(sql`
        DELETE FROM site_proposals
        WHERE site_proposals.id = ${proposalId} AND site_proposals.status = 'rejected'
        RETURNING site_proposals.photo_id AS photo_id
      `)) as unknown,
    );
    const photoId = rows[0]?.photo_id;
    if (photoId) {
      await tx.execute(sql`DELETE FROM photos WHERE photos.id = ${photoId}`);
    }
    return rows.length === 1;
  });
};

/**
 * Для сквозных тестов: убирает строку площадки целиком — с фото и связями заявок —
 * какой бы она ни была. deleteSite после теста оставляет мягко удалённую запись
 * площадки из OSM (ADR 0005 §3): она невидима, но занимает `external_id`, и убрать
 * её можно только так. Возвращает false, если строки уже нет.
 */
export const removeSiteRowForCheck = async (id: string): Promise<boolean> => {
  const siteId = z.uuid().parse(id);
  return getDb().transaction(async (tx) => {
    // Заявки отвязываются первыми: их site_id ссылается на строку площадки.
    await tx.execute(sql`UPDATE site_proposals SET site_id = NULL WHERE site_id = ${siteId}`);
    const rows = removedPhotoSchema.parse(
      (await tx.execute(sql`
        DELETE FROM sites WHERE sites.id = ${siteId}
        RETURNING sites.photo_id AS photo_id
      `)) as unknown,
    );
    const photoId = rows[0]?.photo_id;
    if (photoId) {
      await tx.execute(sql`DELETE FROM photos WHERE photos.id = ${photoId}`);
    }
    return rows.length === 1;
  });
};

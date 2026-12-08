import {
  equipmentSchema,
  lockableSiteFieldSchema,
  siteInputSchema,
  sitePatchSchema,
  siteSourceSchema,
  type Coordinate,
  type Equipment,
  type LockableSiteField,
  type SiteSource,
  type SiteSummary,
} from "@playgrounds/shared";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import type { Database, QueryExecutor } from "../connection";
import { deletePhoto, insertPhoto, type PhotoContent } from "./photos";
import { parseBboxSiteRows, siteColumns } from "./sites";

/**
 * Поля площадки, которые заполняют в форме; описание и адрес могут отсутствовать.
 * Принимает и проверенную форму (`SiteInputData`), и присланную (`SiteInput`).
 */
export type SiteFields = Readonly<{
  name: string;
  description?: string | null | undefined;
  address?: string | null | undefined;
  location: Coordinate;
  equipment?: readonly Equipment[] | undefined;
}>;

/** Что администратор меняет у площадки; каждое поле необязательно. */
export type SitePatch = z.infer<typeof sitePatchSchema>;

export type SitePhotoChange = Readonly<
  { action: "keep" } | { action: "remove" } | { action: "replace"; photo: PhotoContent }
>;

const LOCKABLE_FIELDS = lockableSiteFieldSchema.options;

const firstSite = (rows: unknown): SiteSummary =>
  parseBboxSiteRows(rows)[0] ??
  (() => {
    throw new Error("The site was not returned after the write");
  })();

/**
 * Записывает площадку и возвращает её в публичной форме. У собственных площадок
 * нет объекта в OpenStreetMap: `external_id` пуст (ADR 0005).
 */
export const insertSite = async (
  executor: QueryExecutor,
  fields: SiteFields,
  options: Readonly<{
    source: SiteSource;
    photoId: string | null;
    city: string;
  }>,
): Promise<SiteSummary> => {
  const data = siteInputSchema.parse({
    name: fields.name,
    description: fields.description ?? "",
    address: fields.address ?? null,
    location: fields.location,
    equipment: fields.equipment ? [...fields.equipment] : [],
  });
  const source = siteSourceSchema.parse(options.source);
  const city = z.string().min(1).parse(options.city);

  const rows = await executor.execute(sql`
    INSERT INTO sites (
      external_id, city, source, name, location, equipment, description, address, photo_id
    )
    VALUES (
      NULL,
      ${city},
      ${source},
      ${data.name},
      ST_SetSRID(ST_MakePoint(${data.location.lon}, ${data.location.lat}), 4326)::geography,
      ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(data.equipment)}::jsonb)),
      ${data.description || null},
      ${data.address},
      ${options.photoId}
    )
    RETURNING ${siteColumns()}
  `);
  return firstSite(rows);
};

/** Площадка, добавленная администратором: сразу публикуется, без модерации. */
export const createOwnSite = async (
  database: Database,
  fields: SiteFields,
  options: Readonly<{ city: string; photo: PhotoContent | null }>,
): Promise<SiteSummary> =>
  database.transaction(async (tx) => {
    const photoId = options.photo ? (await insertPhoto(tx, options.photo)).id : null;
    return insertSite(tx, fields, { source: "user", photoId, city: options.city });
  });

const editableSiteRowSchema = z
  .object({
    source: siteSourceSchema,
    name: z.string().nullable(),
    lon: z.coerce.number(),
    lat: z.coerce.number(),
    equipment: z.array(equipmentSchema),
    photoId: z.uuid().nullable(),
    lockedFields: z.array(lockableSiteFieldSchema),
  })
  .strict();

const sameEquipment = (left: readonly Equipment[], right: readonly Equipment[]) =>
  left.length === right.length && left.every((item) => right.includes(item));

/**
 * Правка площадки администратором. У площадки из OSM каждое действительно
 * изменённое поле из `name`, `location`, `equipment` закрывается замком —
 * повторный импорт его не затрёт (ADR 0005). Описание, адрес и фото импорт
 * не затрагивает в любом случае.
 *
 * Возвращает `null`, если площадки нет или она удалена.
 */
export const updateSite = async (
  database: Database,
  id: string,
  patch: SitePatch,
  photo: SitePhotoChange = { action: "keep" },
): Promise<SiteSummary | null> => {
  const changes = sitePatchSchema.parse(patch);
  const siteId = z.uuid().parse(id);

  return database.transaction(async (tx) => {
    const currentRows = await tx.execute(sql`
      SELECT
        sites.source AS source,
        sites.name AS name,
        ST_X(sites.location::geometry) AS lon,
        ST_Y(sites.location::geometry) AS lat,
        sites.equipment AS equipment,
        sites.photo_id AS "photoId",
        sites.locked_fields AS "lockedFields"
      FROM sites
      WHERE sites.id = ${siteId}
        AND sites.deleted_at IS NULL
      FOR UPDATE
    `);
    const current = z.array(editableSiteRowSchema).parse(currentRows)[0];
    if (!current) {
      return null;
    }

    const locked = new Set<LockableSiteField>();
    if (current.source === "osm") {
      for (const field of current.lockedFields) locked.add(field);
      if (changes.name !== undefined && changes.name !== current.name) {
        locked.add("name");
      }
      if (
        changes.location &&
        (changes.location.lon !== current.lon || changes.location.lat !== current.lat)
      ) {
        locked.add("location");
      }
      if (changes.equipment && !sameEquipment(changes.equipment, current.equipment)) {
        locked.add("equipment");
      }
    }

    const newPhotoId =
      photo.action === "replace"
        ? (await insertPhoto(tx, photo.photo)).id
        : photo.action === "remove"
          ? null
          : current.photoId;

    const sets: SQL[] = [
      sql`edited_at = now()`,
      sql`locked_fields = ARRAY(
        SELECT jsonb_array_elements_text(
          ${JSON.stringify(LOCKABLE_FIELDS.filter((field) => locked.has(field)))}::jsonb
        )
      )`,
      sql`photo_id = ${newPhotoId}`,
    ];
    if (changes.name !== undefined) sets.push(sql`name = ${changes.name}`);
    if (changes.description !== undefined) {
      sets.push(sql`description = ${changes.description || null}`);
    }
    if (changes.address !== undefined) sets.push(sql`address = ${changes.address || null}`);
    if (changes.location) {
      sets.push(
        sql`location = ST_SetSRID(
          ST_MakePoint(${changes.location.lon}, ${changes.location.lat}), 4326
        )::geography`,
      );
    }
    if (changes.equipment) {
      sets.push(
        sql`equipment = ARRAY(
          SELECT jsonb_array_elements_text(${JSON.stringify(changes.equipment)}::jsonb)
        )`,
      );
    }

    const rows = await tx.execute(sql`
      UPDATE sites
      SET ${sql.join(sets, sql`, `)}
      WHERE sites.id = ${siteId}
      RETURNING ${siteColumns()}
    `);

    // Прежнее фото удаляется, только когда площадка уже не ссылается на него.
    if (photo.action !== "keep" && current.photoId && current.photoId !== newPhotoId) {
      await deletePhoto(tx, current.photoId);
    }

    return firstSite(rows);
  });
};

/**
 * Удаляет площадку с карты. Площадка из OSM получает отметку удаления — объект в
 * OSM остаётся, и импорт не вернёт запись, пока объект существует. Собственная
 * площадка удаляется целиком, вместе с фото.
 *
 * Возвращает `false`, если площадки нет или она уже удалена.
 */
export const deleteSite = async (
  database: Database,
  id: string,
): Promise<boolean> => {
  const siteId = z.uuid().parse(id);

  return database.transaction(async (tx) => {
    const currentRows = await tx.execute(sql`
      SELECT sites.source AS source, sites.photo_id AS "photoId"
      FROM sites
      WHERE sites.id = ${siteId}
        AND sites.deleted_at IS NULL
      FOR UPDATE
    `);
    const current = z
      .array(
        z
          .object({ source: siteSourceSchema, photoId: z.uuid().nullable() })
          .strict(),
      )
      .parse(currentRows)[0];
    if (!current) {
      return false;
    }

    if (current.source === "osm") {
      await tx.execute(sql`
        UPDATE sites
        SET deleted_at = now(), edited_at = now()
        WHERE sites.id = ${siteId}
      `);
      return true;
    }

    await tx.execute(sql`UPDATE site_proposals SET site_id = NULL WHERE site_id = ${siteId}`);
    await tx.execute(sql`DELETE FROM sites WHERE sites.id = ${siteId}`);
    if (current.photoId) {
      await deletePhoto(tx, current.photoId);
    }
    return true;
  });
};

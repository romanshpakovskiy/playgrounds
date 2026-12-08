import { photoIdSchema, photoSchema, type Photo } from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { QueryExecutor } from "../connection";

/** Содержимое фото до сохранения: уже обработанный WebP (ADR 0006). */
export type PhotoContent = Readonly<{
  data: Buffer;
  width: number;
  height: number;
}>;

export type StoredPhoto = Readonly<{
  id: string;
  data: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
}>;

const photoContentSchema = z
  .object({
    data: z.instanceof(Buffer).refine((data) => data.length > 0, "photo is empty"),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  })
  .strict();

const idRowSchema = z.object({ id: z.uuid() }).strict();

const storedPhotoRowSchema = z
  .object({
    id: z.uuid(),
    data: z.instanceof(Buffer),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    sizeBytes: z.number().int().positive(),
  })
  .strict();

const firstPhoto = (rows: unknown): Photo =>
  z.array(photoSchema).parse(rows)[0] ??
  (() => {
    throw new Error("The photo was not returned after the insert");
  })();

/** Сохраняет фото и возвращает его идентификатор; размер считается по байтам. */
export const insertPhoto = async (
  executor: QueryExecutor,
  content: PhotoContent,
): Promise<Photo> => {
  const photo = photoContentSchema.parse(content);
  const rows = await executor.execute(sql`
    INSERT INTO photos (data, width, height, size_bytes)
    VALUES (${photo.data}, ${photo.width}, ${photo.height}, ${photo.data.length})
    RETURNING id, width, height, size_bytes AS "sizeBytes"
  `);
  return firstPhoto(rows);
};

/** Фото целиком — для отдачи браузеру; `null`, если фото нет. */
export const getPhoto = async (
  executor: QueryExecutor,
  id: string,
): Promise<StoredPhoto | null> => {
  const rows = await executor.execute(sql`
    SELECT id, data, width, height, size_bytes AS "sizeBytes"
    FROM photos
    WHERE photos.id = ${z.uuid().parse(id)}
  `);
  return storedPhotoRowSchema.array().parse(rows)[0] ?? null;
};

/**
 * Фото, которое можно показать всем: оно прикреплено к площадке, видимой на карте.
 * Фото непроверенной заявки и удалённой площадки публично не отдаётся (правило 11
 * AGENTS.md: снимки публикуются только после модерации).
 */
export const getPublishedPhoto = async (
  executor: QueryExecutor,
  id: string,
): Promise<StoredPhoto | null> => {
  const rows = await executor.execute(sql`
    SELECT photos.id, photos.data, photos.width, photos.height,
      photos.size_bytes AS "sizeBytes"
    FROM photos
    JOIN sites ON sites.photo_id = photos.id
    WHERE photos.id = ${photoIdSchema.parse(id)}
      AND sites.deleted_at IS NULL
  `);
  return storedPhotoRowSchema.array().parse(rows)[0] ?? null;
};

/** Удаляет фото; `false` — его уже не было. */
export const deletePhoto = async (
  executor: QueryExecutor,
  id: string,
): Promise<boolean> => {
  const rows = await executor.execute(sql`
    DELETE FROM photos
    WHERE photos.id = ${z.uuid().parse(id)}
    RETURNING id
  `);
  return idRowSchema.array().parse(rows).length > 0;
};

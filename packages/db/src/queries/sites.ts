import {
  bboxQuerySchema,
  cityKeySchema,
  coordinateSchema,
  equipmentSchema,
  nearbyQuerySchema,
  osmExternalIdSchema,
  osmSiteInputSchema,
  siteSchema,
  siteSourceSchema,
  siteSummarySchema,
  type BboxQuery,
  type NearbyQuery,
  type OsmSiteInput,
  type Site,
  type SiteSummary,
} from "@playgrounds/shared";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import type { QueryExecutor } from "../connection";

/** PostGIS отдаёт долготу и широту отдельными столбцами; публичная форма — объект `location`. */
const toLocation = <Row extends { lon: number; lat: number }>({
  lon,
  lat,
  ...row
}: Row) => ({
  ...row,
  location: coordinateSchema.parse({ lon, lat }),
});

/**
 * Столбцы площадки в публичной форме (спецификация 0004). Ими пользуются и чтение
 * гостя, и админка — `RETURNING` после записи возвращает ту же форму.
 * `alias` — имя таблицы в запросе; подставляется только из кода.
 */
export const siteColumns = (alias = "sites"): SQL => sql`
  ${sql.raw(alias)}.id AS id,
  ${sql.raw(alias)}.external_id AS "externalId",
  ${sql.raw(alias)}.city AS city,
  ${sql.raw(alias)}.name AS name,
  ST_X(${sql.raw(alias)}.location::geometry) AS lon,
  ST_Y(${sql.raw(alias)}.location::geometry) AS lat,
  ${sql.raw(alias)}.equipment AS equipment,
  ${sql.raw(alias)}.description AS description,
  ${sql.raw(alias)}.address AS address,
  ${sql.raw(alias)}.photo_id AS "photoId",
  ${sql.raw(alias)}.source AS source
`;

const siteRowSchema = z
  .object({
    id: z.uuid(),
    externalId: osmExternalIdSchema.nullable(),
    city: z.string().min(1),
    name: z.string().nullable(),
    lon: z.coerce.number(),
    lat: z.coerce.number(),
    equipment: z.array(equipmentSchema),
    description: z.string().nullable(),
    address: z.string().nullable(),
    photoId: z.uuid().nullable(),
    source: siteSourceSchema,
  })
  .strict();

const bboxSiteRowSchema = siteRowSchema
  .transform(toLocation)
  .pipe(siteSummarySchema);

const nearbySiteRowSchema = siteRowSchema
  .extend({ distanceMeters: z.coerce.number() })
  .transform(toLocation)
  .pipe(siteSchema);

/** Удалённые площадки публично невидимы (ADR 0005) — условие каждого читающего запроса. */
const visibleSite = sql`sites.deleted_at IS NULL`;

export const buildNearbySitesQuery = (input: NearbyQuery): SQL => {
  const { lon, lat, radius, limit } = nearbyQuerySchema.parse(input);

  return sql`
    WITH target AS (
      SELECT ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography AS location
    )
    SELECT
      ${siteColumns()},
      ST_Distance(sites.location, target.location) AS "distanceMeters"
    FROM sites
    CROSS JOIN target
    WHERE ST_DWithin(sites.location, target.location, ${radius})
      AND ${visibleSite}
    ORDER BY sites.location <-> target.location
    LIMIT ${limit}
  `;
};

export const parseNearbySiteRows = (rows: unknown): Site[] =>
  z.array(nearbySiteRowSchema).parse(rows);

export const findNearbySites = async (
  executor: QueryExecutor,
  input: NearbyQuery,
): Promise<Site[]> => {
  const rows = await executor.execute(buildNearbySitesQuery(input));
  return parseNearbySiteRows(rows);
};

export const buildOsmSitesUpsertQuery = (
  input: readonly OsmSiteInput[],
): SQL => {
  const batch = z.array(osmSiteInputSchema).min(1).parse(input);
  const values = sql.join(
    batch.map((site) => {
      const location = coordinateSchema.parse(site.location);
      return sql`(
        ${site.externalId},
        ${site.city},
        ${site.name},
        ST_SetSRID(ST_MakePoint(${location.lon}, ${location.lat}), 4326)::geography,
        ARRAY(
          SELECT jsonb_array_elements_text(${JSON.stringify(site.equipment)}::jsonb)
        ),
        ${JSON.stringify(site.sourceTags)}::jsonb
      )`;
    }),
    sql`, `,
  );

  return sql`
    INSERT INTO sites (
      external_id, city, name, location, equipment, source_tags
    )
    VALUES ${values}
    ON CONFLICT (external_id) WHERE external_id IS NOT NULL DO UPDATE SET
      city = EXCLUDED.city,
      name = EXCLUDED.name,
      location = EXCLUDED.location,
      equipment = EXCLUDED.equipment,
      source_tags = EXCLUDED.source_tags,
      updated_at = now()
  `;
};

export const upsertOsmSites = async (
  executor: QueryExecutor,
  input: readonly OsmSiteInput[],
): Promise<number> => {
  const batch = z.array(osmSiteInputSchema).parse(input);
  const chunkSize = 200;

  for (let offset = 0; offset < batch.length; offset += chunkSize) {
    await executor.execute(
      buildOsmSitesUpsertQuery(batch.slice(offset, offset + chunkSize)),
    );
  }

  return batch.length;
};

/**
 * Удаляет записи города, которых нет в снимке OSM: площадка исчезла из OSM или перестала
 * проходить фильтр. Пустой снимок отклоняется — иначе удалился бы весь город.
 */
export const buildDeleteSitesMissingQuery = (
  city: string,
  externalIds: readonly string[],
): SQL => {
  const cityKey = cityKeySchema.parse(city);
  const snapshot = z.array(osmExternalIdSchema).min(1).parse([...externalIds]);

  return sql`
    DELETE FROM sites
    WHERE city = ${cityKey}
      AND external_id != ALL(ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(snapshot)}::jsonb)))
    RETURNING id
  `;
};

/** Сколько записей удалил `buildDeleteSitesMissingQuery`. */
export const deleteSitesMissingFromSnapshot = async (
  executor: QueryExecutor,
  city: string,
  externalIds: readonly string[],
): Promise<number> => {
  const rows = await executor.execute(
    buildDeleteSitesMissingQuery(city, externalIds),
  );
  return z.array(z.object({ id: z.uuid() })).parse(rows).length;
};

export const buildSitesInBoundingBoxQuery = (input: BboxQuery): SQL => {
  const { west, south, east, north, equipment, limit } =
    bboxQuerySchema.parse(input);
  const equipmentFilter = equipment && equipment.length > 0 ? equipment : undefined;

  const conditions = [
    sql`sites.location && ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326)::geography`,
    visibleSite,
  ];

  if (equipmentFilter) {
    conditions.push(
      sql`sites.equipment && ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(equipmentFilter)}::jsonb))`,
    );
  }

  return sql`
    SELECT ${siteColumns()}
    FROM sites
    WHERE ${sql.join(conditions, sql` AND `)}
    LIMIT ${limit}
  `;
};

export const parseBboxSiteRows = (rows: unknown): SiteSummary[] =>
  z.array(bboxSiteRowSchema).parse(rows);

export const findSitesInBoundingBox = async (
  executor: QueryExecutor,
  input: BboxQuery,
): Promise<SiteSummary[]> => {
  const rows = await executor.execute(buildSitesInBoundingBoxQuery(input));
  return parseBboxSiteRows(rows);
};

/** Карточка одной площадки по идентификатору; удалённая и неизвестная не находятся. */
export const buildSiteByIdQuery = (id: string): SQL => {
  const siteId = z.uuid().parse(id);

  return sql`
    SELECT ${siteColumns()}
    FROM sites
    WHERE sites.id = ${siteId}
      AND ${visibleSite}
  `;
};

export const findSiteById = async (
  executor: QueryExecutor,
  id: string,
): Promise<SiteSummary | null> => {
  const rows = await executor.execute(buildSiteByIdQuery(id));
  return parseBboxSiteRows(rows)[0] ?? null;
};

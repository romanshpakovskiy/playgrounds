import {
  bboxQuerySchema,
  cityKeySchema,
  coordinateSchema,
  equipmentSchema,
  nearbyQuerySchema,
  osmExternalIdSchema,
  osmSiteInputSchema,
  siteSchema,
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

const nearbySiteRowSchema = z
  .object({
    id: z.uuid(),
    externalId: osmExternalIdSchema,
    city: z.string().min(1),
    name: z.string().nullable(),
    lon: z.coerce.number(),
    lat: z.coerce.number(),
    equipment: z.array(equipmentSchema),
    distanceMeters: z.coerce.number(),
  })
  .strict()
  .transform(({ lon, lat, ...row }) => ({
    ...row,
    location: coordinateSchema.parse({ lon, lat }),
  }))
  .pipe(siteSchema);

export const buildNearbySitesQuery = (input: NearbyQuery): SQL => {
  const { lon, lat, radius, limit } = nearbyQuerySchema.parse(input);

  return sql`
    WITH target AS (
      SELECT ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography AS location
    )
    SELECT
      sites.id AS id,
      sites.external_id AS "externalId",
      sites.city AS city,
      sites.name AS name,
      ST_X(sites.location::geometry) AS lon,
      ST_Y(sites.location::geometry) AS lat,
      sites.equipment AS equipment,
      ST_Distance(sites.location, target.location) AS "distanceMeters"
    FROM sites
    CROSS JOIN target
    WHERE ST_DWithin(sites.location, target.location, ${radius})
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
    ON CONFLICT (external_id) DO UPDATE SET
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

const bboxSiteRowSchema = z
  .object({
    id: z.uuid(),
    externalId: osmExternalIdSchema,
    city: z.string().min(1),
    name: z.string().nullable(),
    lon: z.coerce.number(),
    lat: z.coerce.number(),
    equipment: z.array(equipmentSchema),
  })
  .strict()
  .transform(({ lon, lat, ...row }) => ({
    ...row,
    location: coordinateSchema.parse({ lon, lat }),
  }))
  .pipe(siteSummarySchema);

export const buildSitesInBoundingBoxQuery = (input: BboxQuery): SQL => {
  const { west, south, east, north, equipment, limit } =
    bboxQuerySchema.parse(input);
  const equipmentFilter = equipment && equipment.length > 0 ? equipment : undefined;

  const conditions = [
    sql`sites.location && ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326)::geography`,
  ];

  if (equipmentFilter) {
    conditions.push(
      sql`sites.equipment && ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(equipmentFilter)}::jsonb))`,
    );
  }

  return sql`
    SELECT
      sites.id AS id,
      sites.external_id AS "externalId",
      sites.city AS city,
      sites.name AS name,
      ST_X(sites.location::geometry) AS lon,
      ST_Y(sites.location::geometry) AS lat,
      sites.equipment AS equipment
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

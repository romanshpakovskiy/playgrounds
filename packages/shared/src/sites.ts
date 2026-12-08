import { z } from "zod";

import { equipmentSchema } from "./equipment";
import { coordinateSchema } from "./geo";
import { photoIdSchema, siteSourceSchema } from "./proposals";

/** Объект в OpenStreetMap: `node/123`. У собственных площадок его нет. */
export const osmExternalIdSchema = z
  .string()
  .regex(/^(node|way|relation)\/\d+$/);

/** Идентификатор площадки в адресах API: uuid, другой формат до базы не доходит. */
export const siteIdSchema = z.uuid();

/** Площадка, как её видит карта и карточка (спецификация 0004). */
export const siteSummarySchema = z
  .object({
    id: siteIdSchema,
    externalId: osmExternalIdSchema.nullable(),
    city: z.string().min(1),
    name: z.string().nullable(),
    location: coordinateSchema,
    equipment: z.array(equipmentSchema),
    description: z.string().nullable(),
    address: z.string().nullable(),
    photoId: photoIdSchema.nullable(),
    source: siteSourceSchema,
  })
  .strict();

export const siteSchema = siteSummarySchema
  .extend({
    distanceMeters: z.number().finite().nonnegative(),
  })
  .strict();

export const osmSiteInputSchema = z
  .object({
    externalId: osmExternalIdSchema,
    city: z.string().min(1),
    name: z.string().nullable(),
    location: coordinateSchema,
    equipment: z.array(equipmentSchema),
    sourceTags: z.record(z.string(), z.string()),
  })
  .strict();

export const equipmentFilterSchema = z.array(equipmentSchema);

/** Ответ `GET /api/sites`: площадки рядом с точкой, каждая — со своим расстоянием. */
export const sitesResponseSchema = z
  .object({ sites: z.array(siteSchema) })
  .strict();
export type SitesResponse = z.infer<typeof sitesResponseSchema>;

export type Site = z.infer<typeof siteSchema>;
export type OsmSiteInput = z.infer<typeof osmSiteInputSchema>;
export type SiteSummary = z.infer<typeof siteSummarySchema>;

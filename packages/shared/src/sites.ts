import { z } from "zod";

import { equipmentSchema } from "./equipment";
import { coordinateSchema } from "./geo";

export const osmExternalIdSchema = z
  .string()
  .regex(/^(node|way|relation)\/\d+$/);

export const siteSchema = z
  .object({
    id: z.uuid(),
    externalId: osmExternalIdSchema,
    city: z.string().min(1),
    name: z.string().nullable(),
    location: coordinateSchema,
    equipment: z.array(equipmentSchema),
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

export const siteSummarySchema = z
  .object({
    id: z.uuid(),
    externalId: osmExternalIdSchema,
    city: z.string().min(1),
    name: z.string().nullable(),
    location: coordinateSchema,
    equipment: z.array(equipmentSchema),
  })
  .strict();

export const equipmentFilterSchema = z.array(equipmentSchema);

export type Site = z.infer<typeof siteSchema>;
export type OsmSiteInput = z.infer<typeof osmSiteInputSchema>;
export type SiteSummary = z.infer<typeof siteSummarySchema>;

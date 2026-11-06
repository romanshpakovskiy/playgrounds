import { z } from "zod";

import { coordinateSchema } from "./geo";

const tagsSchema = z.record(z.string(), z.string()).default({});
const idSchema = z.number().int().positive();

const overpassNodeSchema = z
  .object({
    type: z.literal("node"),
    id: idSchema,
    lon: z.number().finite().min(-180).max(180),
    lat: z.number().finite().min(-90).max(90),
    tags: tagsSchema,
  })
  .passthrough();

const overpassCenteredSchema = (type: "way" | "relation") =>
  z
    .object({
      type: z.literal(type),
      id: idSchema,
      center: coordinateSchema,
      tags: tagsSchema,
    })
    .passthrough();

export const overpassElementSchema = z.discriminatedUnion("type", [
  overpassNodeSchema,
  overpassCenteredSchema("way"),
  overpassCenteredSchema("relation"),
]);

export const overpassResponseSchema = z
  .object({
    elements: z.array(overpassElementSchema),
  })
  .passthrough();

export type OverpassElement = z.infer<typeof overpassElementSchema>;
export type OverpassResponse = z.infer<typeof overpassResponseSchema>;

import { z } from "zod";

import { equipmentSchema } from "./equipment";

export const longitudeSchema = z.number().finite().min(-180).max(180);
export const latitudeSchema = z.number().finite().min(-90).max(90);

export const coordinateSchema = z
  .object({
    lon: longitudeSchema,
    lat: latitudeSchema,
  })
  .strict();

export type Coordinate = z.infer<typeof coordinateSchema>;

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const nearbyQuerySchema = z
  .object({
    lon: z.preprocess(emptyToUndefined, z.coerce.number().pipe(longitudeSchema)),
    lat: z.preprocess(emptyToUndefined, z.coerce.number().pipe(latitudeSchema)),
    radius: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().max(10_000).default(3_000),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(100).default(50),
    ),
  })
  .strict();

export type NearbyQuery = z.infer<typeof nearbyQuerySchema>;

const bboxFields = z.object({
  west: z.preprocess(emptyToUndefined, z.coerce.number().pipe(longitudeSchema)),
  south: z.preprocess(emptyToUndefined, z.coerce.number().pipe(latitudeSchema)),
  east: z.preprocess(emptyToUndefined, z.coerce.number().pipe(longitudeSchema)),
  north: z.preprocess(emptyToUndefined, z.coerce.number().pipe(latitudeSchema)),
});

const bboxRefine = {
  message: "west must be less than east and south less than north",
  path: ["west"] as [string],
};

export const bboxSchema = bboxFields
  .strict()
  .refine((bbox) => bbox.west < bbox.east && bbox.south < bbox.north, bboxRefine);

export type Bbox = z.infer<typeof bboxSchema>;

const equipmentParam = z.preprocess(
  (value) => {
    if (value === undefined || value === "") {
      return undefined;
    }
    return typeof value === "string" ? value.split(",") : value;
  },
  z.array(equipmentSchema).optional(),
);

export const bboxQuerySchema = bboxFields
  .extend({
    equipment: equipmentParam,
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(500).default(200),
    ),
  })
  .strict()
  .refine((bbox) => bbox.west < bbox.east && bbox.south < bbox.north, bboxRefine);

export type BboxQuery = z.infer<typeof bboxQuerySchema>;

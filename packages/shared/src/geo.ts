import { z } from "zod";

const longitudeSchema = z.number().finite().min(-180).max(180);
const latitudeSchema = z.number().finite().min(-90).max(90);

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

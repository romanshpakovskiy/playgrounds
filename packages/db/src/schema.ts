import type { Equipment } from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { geographyPoint } from "./geography";

export const sites = pgTable(
  "sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id").notNull().unique(),
    city: text("city").notNull(),
    name: text("name"),
    location: geographyPoint("location").notNull(),
    equipment: text("equipment")
      .array()
      .$type<Equipment[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    sourceTags: jsonb("source_tags")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sites_city_idx").on(table.city),
    index("sites_location_gist_idx").using("gist", table.location),
  ],
);

export type SiteRecord = typeof sites.$inferSelect;
export type NewSiteRecord = typeof sites.$inferInsert;

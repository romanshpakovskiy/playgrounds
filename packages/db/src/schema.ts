import {
  type Equipment,
  type LockableSiteField,
  type ProposalStatus,
  type SiteSource,
} from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { bytea } from "./binary";
import { geographyPoint } from "./geography";

/** Фото площадки или заявки: обработанный WebP без метаданных (ADR 0006). */
export const photos = pgTable("photos", {
  id: uuid("id").primaryKey().defaultRandom(),
  data: bytea("data").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Площадки двух источников (ADR 0005): `osm` — загружены из OpenStreetMap,
 * `user` — добавлены в приложении после проверки или администратором.
 * У собственных площадок нет `external_id`; удалённые помечаются `deleted_at`.
 */
export const sites = pgTable(
  "sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id"),
    city: text("city").notNull(),
    source: text("source").$type<SiteSource>().notNull().default("osm"),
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
    description: text("description"),
    address: text("address"),
    photoId: uuid("photo_id").references(() => photos.id),
    /** Поля, изменённые администратором у площадки из OSM: импорт их не трогает. */
    lockedFields: text("locked_fields")
      .array()
      .$type<LockableSiteField[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("sites_city_idx").on(table.city),
    index("sites_location_gist_idx").using("gist", table.location),
    // Уникальность — только у площадок из OSM; у собственных external_id пуст.
    uniqueIndex("sites_external_id_unique")
      .on(table.externalId)
      .where(sql`${table.externalId} IS NOT NULL`),
    check("sites_source_check", sql`${table.source} IN ('osm', 'user')`),
  ],
);

/**
 * Счётчик заявок с одного адреса за часовое окно (ADR 0008). `key` — HMAC от IP с
 * отдельным секретом: сам адрес посетителя в базе не хранится и не логируется.
 * In-memory лимитер не годится: на serverless у инстансов нет общей памяти.
 */
export const proposalRateLimits = pgTable(
  "proposal_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (table) => [index("proposal_rate_limits_window_idx").on(table.windowStartedAt)],
);

/** Заявка посетителя на новую площадку. Публично не отдаётся (спецификация 0004). */
export const siteProposals = pgTable(
  "site_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description"),
    address: text("address"),
    location: geographyPoint("location").notNull(),
    equipment: text("equipment")
      .array()
      .$type<Equipment[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    photoId: uuid("photo_id").references(() => photos.id),
    status: text("status")
      .$type<ProposalStatus>()
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** Площадка, созданная при одобрении. */
    siteId: uuid("site_id").references(() => sites.id),
  },
  (table) => [
    index("site_proposals_status_idx").on(table.status, table.createdAt),
    check(
      "site_proposals_status_check",
      sql`${table.status} IN ('pending', 'approved', 'rejected')`,
    ),
  ],
);

export type SiteRecord = typeof sites.$inferSelect;
export type NewSiteRecord = typeof sites.$inferInsert;
export type SiteProposalRecord = typeof siteProposals.$inferSelect;
export type NewSiteProposalRecord = typeof siteProposals.$inferInsert;
export type PhotoRecord = typeof photos.$inferSelect;
export type NewPhotoRecord = typeof photos.$inferInsert;

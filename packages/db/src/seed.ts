import { cityKeySchema, type OsmSiteInput } from "@playgrounds/shared";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { parseArgs } from "node:util";
import { z } from "zod";

import { closeDb, getDb } from "./connection";
import { deleteSitesMissingFromSnapshot, upsertOsmSites } from "./queries/sites";

// Локально те же настройки, что у миграций и dev-сервера; в CI переменные задаёт workflow.
config({ path: ".env", quiet: true });

/**
 * Детерминированные площадки для e2e и ручной проверки: окрестности центра Минска,
 * все типы снарядов и одна площадка без снарядов. Идентификаторы — заведомо вне
 * диапазона реальных объектов OSM. Координаты показывают на существующие места города,
 * но снаряды выдуманы: это тестовые данные, а не описание карты.
 */
export const SEED_SITES: readonly OsmSiteInput[] = [
  {
    externalId: "node/9000000001",
    city: "minsk",
    name: "Площадка в парке Горького",
    location: { lon: 27.552, lat: 53.9045 },
    equipment: ["pull_up_bar", "parallel_bars"],
    sourceTags: { leisure: "fitness_station", fitness_station: "horizontal_bar;parallel_bars", sport: "fitness" },
  },
  {
    externalId: "node/9000000002",
    city: "minsk",
    name: "Площадка в парке Челюскинцев",
    location: { lon: 27.5775, lat: 53.915 },
    equipment: ["pull_up_bar", "monkey_bars"],
    sourceTags: { leisure: "fitness_station", fitness_station: "horizontal_bar;horizontal_ladder", sport: "fitness" },
  },
  {
    externalId: "node/9000000003",
    city: "minsk",
    name: "Кольца у площади Якуба Коласа",
    location: { lon: 27.572, lat: 53.914 },
    equipment: ["rings"],
    sourceTags: { leisure: "fitness_station", fitness_station: "rings", sport: "fitness" },
  },
  {
    externalId: "node/9000000004",
    city: "minsk",
    name: "Шведская стенка у стелы «Минск — город-герой»",
    location: { lon: 27.558, lat: 53.9095 },
    equipment: ["wall_bars", "pull_up_bar"],
    sourceTags: { leisure: "fitness_station", fitness_station: "stall_bars;horizontal_bar", sport: "fitness" },
  },
  {
    externalId: "node/9000000005",
    city: "minsk",
    name: "Площадка в парке Победы",
    location: { lon: 27.548, lat: 53.9085 },
    equipment: ["dip_bars", "sit_up_bench"],
    sourceTags: { leisure: "fitness_station", fitness_station: "push_up_bars;sit-up_bench", sport: "fitness" },
  },
  {
    externalId: "node/9000000006",
    city: "minsk",
    name: "Площадка без описания снарядов",
    location: { lon: 27.5405, lat: 53.906 },
    equipment: [],
    sourceTags: { leisure: "fitness_station" },
  },
  {
    externalId: "way/9000000007",
    city: "minsk",
    name: "Площадка в Лошицком парке",
    location: { lon: 27.528, lat: 53.877 },
    equipment: ["pull_up_bar", "parallel_bars", "monkey_bars", "wall_bars"],
    sourceTags: { leisure: "outdoor_gym", sport: "fitness" },
  },
];

const seed = async (): Promise<void> => {
  const { values } = parseArgs({
    options: { force: { type: "boolean", default: false } },
    strict: true,
  });
  const city = cityKeySchema.parse("minsk");
  const database = getDb();

  try {
    const rows = await database.execute(sql`SELECT count(*)::int AS count FROM sites`);
    const existing = z.array(z.object({ count: z.coerce.number() })).parse(rows)[0]?.count ?? 0;

    // Seed предназначен для одноразовой базы: на рабочей он заменил бы настоящие площадки.
    if (existing > 0 && !values.force) {
      throw new Error(
        `The database already holds ${existing} sites. Seeding is meant for a throwaway database; pass --force to replace them.`,
      );
    }

    const imported = await database.transaction(async (tx) => {
      const count = await upsertOsmSites(tx, SEED_SITES);
      await deleteSitesMissingFromSnapshot(
        tx,
        city,
        SEED_SITES.map((site) => site.externalId),
      );
      return count;
    });
    console.log(`Seeded ${imported} sites for ${city}.`);
  } finally {
    await closeDb();
  }
};

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

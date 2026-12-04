import { closeDb } from "@playgrounds/db";
import { config } from "dotenv";
import { parseArgs } from "node:util";

import { runOsmEtl } from "./etl";

config({ path: ".env", quiet: true });

const overpassUrl = process.env.OVERPASS_URL;
const databaseUrl = process.env.DATABASE_URL;

if (!overpassUrl) {
  throw new Error("OVERPASS_URL is required. Copy .env.example to .env first.");
}
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required. Copy .env.example to .env first.");
}

const { values } = parseArgs({
  options: {
    city: { type: "string", default: "minsk" },
  },
  strict: true,
});

const city = values.city ?? "minsk";

try {
  const result = await runOsmEtl({ city, overpassUrl });
  console.log(
    `Imported ${result.imported} sites (removed ${result.removed} stale) ` +
      `from ${result.fetched} OSM elements for ${city}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  // Без этого процесс висит на открытых соединениях пула.
  await closeDb();
}

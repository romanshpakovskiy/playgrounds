import {
  cityKeySchema,
  overpassResponseSchema,
  type CityKey,
  type OsmSiteInput,
} from "@playgrounds/shared";
import { getDb, upsertOsmSites } from "@playgrounds/db";

import { fetchOverpass } from "./fetch";
import { normalizeOverpassElement } from "./normalize";
import { buildOverpassQuery } from "./overpass";

export type OsmEtlOptions = {
  city: string;
  overpassUrl: string;
  fetchImpl?: typeof fetch;
  upsert?: (inputs: readonly OsmSiteInput[]) => Promise<number>;
};

const defaultUpsert = async (
  inputs: readonly OsmSiteInput[],
): Promise<number> => {
  const database = getDb();
  return database.transaction(async (tx) => upsertOsmSites(tx, inputs));
};

export const runOsmEtl = async ({
  city,
  overpassUrl,
  fetchImpl = fetch,
  upsert = defaultUpsert,
}: OsmEtlOptions): Promise<{ fetched: number; imported: number }> => {
  const cityKey: CityKey = cityKeySchema.parse(city);
  const query = buildOverpassQuery(cityKey);
  const raw = await fetchOverpass(overpassUrl, query, fetchImpl);
  const response = overpassResponseSchema.parse(raw);
  const inputs = response.elements.map((element) =>
    normalizeOverpassElement(element, cityKey),
  );

  return {
    fetched: response.elements.length,
    imported: await upsert(inputs),
  };
};

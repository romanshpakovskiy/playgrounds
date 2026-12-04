import {
  cityKeySchema,
  overpassResponseSchema,
  type CityKey,
  type OsmSiteInput,
} from "@playgrounds/shared";
import { deleteSitesMissingFromSnapshot, getDb, upsertOsmSites } from "@playgrounds/db";

import { fetchOverpass } from "./fetch";
import { isOutdoorTrainingSite, normalizeOverpassElement } from "./normalize";
import { buildOverpassQuery } from "./overpass";

export type OsmSaveResult = Readonly<{
  /** Загружено записей: добавлено и обновлено. */
  imported: number;
  /** Удалено записей города, которых нет в снимке. */
  removed: number;
}>;

export type OsmEtlOptions = {
  city: string;
  overpassUrl: string;
  fetchImpl?: typeof fetch;
  /** Сохраняет снимок: загрузка и удаление пропавших записей — в одной транзакции. */
  save?: (
    inputs: readonly OsmSiteInput[],
    city: CityKey,
  ) => Promise<OsmSaveResult>;
};

const defaultSave = async (
  inputs: readonly OsmSiteInput[],
  city: CityKey,
): Promise<OsmSaveResult> => {
  const database = getDb();
  return database.transaction(async (tx) => {
    const imported = await upsertOsmSites(tx, inputs);
    const removed = await deleteSitesMissingFromSnapshot(
      tx,
      city,
      inputs.map((site) => site.externalId),
    );
    return { imported, removed };
  });
};

export const runOsmEtl = async ({
  city,
  overpassUrl,
  fetchImpl = fetch,
  save = defaultSave,
}: OsmEtlOptions): Promise<OsmSaveResult & { fetched: number }> => {
  const cityKey: CityKey = cityKeySchema.parse(city);
  const query = buildOverpassQuery(cityKey);
  const raw = await fetchOverpass(overpassUrl, query, fetchImpl);
  const response = overpassResponseSchema.parse(raw);
  const inputs = response.elements
    .filter((element) => isOutdoorTrainingSite(element.tags))
    .map((element) => normalizeOverpassElement(element, cityKey));

  // Пустой снимок — почти всегда сбой, а не исчезновение всех площадок: базу не трогаем,
  // иначе удаление пропавших записей очистило бы город.
  if (inputs.length === 0) {
    throw new Error(
      `Overpass returned no outdoor training sites for ${cityKey}; the database was left unchanged.`,
    );
  }

  return { fetched: response.elements.length, ...(await save(inputs, cityKey)) };
};

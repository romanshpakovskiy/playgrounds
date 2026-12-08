import {
  cityKeySchema,
  overpassResponseSchema,
  type CityKey,
  type OsmSiteInput,
} from "@playgrounds/shared";
import { getDb, type OsmSyncResult, syncOsmSnapshot } from "@playgrounds/db";

import { fetchOverpass } from "./fetch";
import { isOutdoorTrainingSite, normalizeOverpassElement } from "./normalize";
import { buildOverpassQuery } from "./overpass";

/** Что осталось в базе после сохранения снимка — числа `syncOsmSnapshot`. */
export type OsmSaveResult = OsmSyncResult;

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

const defaultSave: NonNullable<OsmEtlOptions["save"]> = (inputs, city) =>
  syncOsmSnapshot(getDb(), inputs, city);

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

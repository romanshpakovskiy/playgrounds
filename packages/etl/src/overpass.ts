import { CITIES, cityKeySchema } from "@playgrounds/shared";

export const buildOverpassQuery = (city: string): string => {
  const cityKey = cityKeySchema.parse(city);
  const { south, west, north, east } = CITIES[cityKey].bbox;
  const bbox = `(${south},${west},${north},${east})`;

  // Крытые leisure-значения отсеиваются уже в запросе. Клуб без leisure всё равно
  // приходит — его отсекает isOutdoorTrainingSite в нормализации.
  return `[out:json][timeout:60];
(
  nwr["leisure"="fitness_station"]${bbox};
  nwr["leisure"="outdoor_gym"]${bbox};
  nwr["sport"~"^(fitness|working_out)$"]["leisure"!~"^(fitness_centre|sports_centre|sports_hall|stadium)$"]${bbox};
);
out center tags;`;
};

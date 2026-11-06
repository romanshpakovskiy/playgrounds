import { CITIES, cityKeySchema } from "@playgrounds/shared";

export const buildOverpassQuery = (city: string): string => {
  const cityKey = cityKeySchema.parse(city);
  const { south, west, north, east } = CITIES[cityKey].bbox;
  const bbox = `(${south},${west},${north},${east})`;

  return `[out:json][timeout:60];
(
  nwr["leisure"="fitness_station"]${bbox};
  nwr["leisure"="outdoor_gym"]${bbox};
  nwr["sport"="fitness"]["leisure"!="fitness_centre"]${bbox};
);
out center tags;`;
};

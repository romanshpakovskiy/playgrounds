import {
  BOOLEAN_EQUIPMENT_TAGS,
  FITNESS_STATION_EQUIPMENT,
  type CityKey,
  type Equipment,
  type OsmSiteInput,
  type OverpassElement,
} from "@playgrounds/shared";

/** Значения тега: список через «;», без пробелов по краям и в нижнем регистре. */
const tagValues = (value: string | undefined): string[] =>
  (value ?? "")
    .split(";")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const deriveEquipment = (tags: Record<string, string>): Equipment[] => {
  const equipment: Equipment[] = [];
  const add = (value: Equipment) => {
    if (!equipment.includes(value)) {
      equipment.push(value);
    }
  };

  for (const value of tagValues(tags["fitness_station"])) {
    if (value in FITNESS_STATION_EQUIPMENT) {
      add(
        FITNESS_STATION_EQUIPMENT[
          value as keyof typeof FITNESS_STATION_EQUIPMENT
        ],
      );
    }
  }

  for (const [tag, value] of Object.entries(BOOLEAN_EQUIPMENT_TAGS)) {
    if (tags[tag] === "yes") {
      add(value);
    }
  }

  return equipment;
};

/** Снаряды на улице — в OSM это leisure=fitness_station или outdoor_gym. */
const OUTDOOR_LEISURE = new Set(["fitness_station", "outdoor_gym"]);

/** Крытые объекты спорта: клубы, залы, стадионы. */
const INDOOR_LEISURE = new Set([
  "fitness_centre",
  "sports_centre",
  "sports_hall",
  "stadium",
]);

/** Значения тега sport, под которым встречаются уличные городки. */
const TRAINING_SPORTS = new Set(["fitness", "working_out"]);

/**
 * Уличная площадка для тренировок или крытый объект, попавший в выборку по тегу sport.
 *
 * Площадка (fitness_station, outdoor_gym) уличная всегда. Объект с sport=fitness или
 * working_out — только если он не клуб, не зал и не здание: под этими тегами встречаются
 * и уличные городки (leisure=pitch), и фитнес-клубы.
 */
export const isOutdoorTrainingSite = (tags: Record<string, string>): boolean => {
  const leisure = tagValues(tags["leisure"]);
  if (leisure.some((value) => OUTDOOR_LEISURE.has(value))) {
    return true;
  }
  if (!tagValues(tags["sport"]).some((value) => TRAINING_SPORTS.has(value))) {
    return false;
  }

  const building = tags["building"]?.trim().toLowerCase();
  const hasBuilding = building !== undefined && building !== "no";
  const isIndoor = tags["indoor"]?.trim().toLowerCase() === "yes";
  return (
    !hasBuilding &&
    !isIndoor &&
    !leisure.some((value) => INDOOR_LEISURE.has(value))
  );
};

export const normalizeOverpassElement = (
  element: OverpassElement,
  city: CityKey,
): OsmSiteInput => {
  const location =
    element.type === "node"
      ? { lon: element.lon, lat: element.lat }
      : element.center;
  const tags = element.tags;

  return {
    externalId: `${element.type}/${element.id}`,
    city,
    name: tags["name"] ?? tags["name:ru"] ?? null,
    location,
    equipment: deriveEquipment(tags),
    sourceTags: tags,
  };
};

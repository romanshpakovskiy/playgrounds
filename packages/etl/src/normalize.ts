import {
  BOOLEAN_EQUIPMENT_TAGS,
  FITNESS_STATION_EQUIPMENT,
  type CityKey,
  type Equipment,
  type OsmSiteInput,
  type OverpassElement,
} from "@playgrounds/shared";

const deriveEquipment = (tags: Record<string, string>): Equipment[] => {
  const equipment: Equipment[] = [];
  const add = (value: Equipment) => {
    if (!equipment.includes(value)) {
      equipment.push(value);
    }
  };

  const fitnessStation = tags["fitness_station"];
  if (fitnessStation && fitnessStation in FITNESS_STATION_EQUIPMENT) {
    add(
      FITNESS_STATION_EQUIPMENT[
        fitnessStation as keyof typeof FITNESS_STATION_EQUIPMENT
      ],
    );
  }

  for (const [tag, value] of Object.entries(BOOLEAN_EQUIPMENT_TAGS)) {
    if (tags[tag] === "yes") {
      add(value);
    }
  }

  return equipment;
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

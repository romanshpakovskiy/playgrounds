import { z } from "zod";

export const EQUIPMENT_VALUES = [
  "pull_up_bar",
  "parallel_bars",
  "monkey_bars",
  "rings",
  "wall_bars",
  "dip_bars",
  "sit_up_bench",
] as const;

export const equipmentSchema = z.enum(EQUIPMENT_VALUES);
export type Equipment = z.infer<typeof equipmentSchema>;

/**
 * Значения тега `fitness_station` и его частей в списке через «;»: английские теги OSM
 * и названия на русском. Ключи — в нижнем регистре без пробелов по краям.
 */
export const FITNESS_STATION_EQUIPMENT = {
  horizontal_bar: "pull_up_bar",
  pull_up_bar: "pull_up_bar",
  турник: "pull_up_bar",
  parallel_bars: "parallel_bars",
  брусья: "parallel_bars",
  monkey_bars: "monkey_bars",
  horizontal_ladder: "monkey_bars",
  рукоход: "monkey_bars",
  лесенка: "monkey_bars",
  rings: "rings",
  кольца: "rings",
  wall_bars: "wall_bars",
  stall_bars: "wall_bars",
  vertical_ladder: "wall_bars",
  "шведская стенка": "wall_bars",
  dip_bars: "dip_bars",
  push_up_bars: "dip_bars",
  "push-up_bars": "dip_bars",
  "push-up": "dip_bars",
  push_up: "dip_bars",
  sit_up_bench: "sit_up_bench",
  "sit-up_bench": "sit_up_bench",
  "sit-up": "sit_up_bench",
  "sit-ups": "sit_up_bench",
  sit_up: "sit_up_bench",
  situps: "sit_up_bench",
  "скамья для пресса": "sit_up_bench",
} as const satisfies Record<string, Equipment>;

export const BOOLEAN_EQUIPMENT_TAGS = {
  pull_up_bar: "pull_up_bar",
  horizontal_bar: "pull_up_bar",
  parallel_bars: "parallel_bars",
  monkey_bars: "monkey_bars",
  rings: "rings",
  wall_bars: "wall_bars",
  dip_bars: "dip_bars",
} as const satisfies Record<string, Equipment>;

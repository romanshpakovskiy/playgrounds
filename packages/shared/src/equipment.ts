import { z } from "zod";

export const EQUIPMENT_VALUES = [
  "pull_up_bar",
  "parallel_bars",
  "monkey_bars",
  "rings",
  "wall_bars",
  "dip_bars",
] as const;

export const equipmentSchema = z.enum(EQUIPMENT_VALUES);
export type Equipment = z.infer<typeof equipmentSchema>;

export const FITNESS_STATION_EQUIPMENT = {
  horizontal_bar: "pull_up_bar",
  pull_up_bar: "pull_up_bar",
  parallel_bars: "parallel_bars",
  monkey_bars: "monkey_bars",
  rings: "rings",
  wall_bars: "wall_bars",
  dip_bars: "dip_bars",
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

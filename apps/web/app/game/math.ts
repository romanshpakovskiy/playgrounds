/** Ограничивает число отрезком 0…1; нечисловое значение считается нулём. */
export const clamp01 = (value: number): number =>
  Number.isNaN(value) ? 0 : value < 0 ? 0 : value > 1 ? 1 : value;

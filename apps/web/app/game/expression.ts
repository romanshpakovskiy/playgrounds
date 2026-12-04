/**
 * Как выглядит персонаж: чистые функции состояния игры и времени.
 *
 * Механика ничего не знает о внешнем виде, а внешний вид ничего не решает за игру:
 * здесь только читается состояние и выбираются мина, усталость и моргание.
 */
import { type GameState, pullUpProgress } from "./engine";
import { clamp01 } from "./math";

/** Мина персонажа — по состоянию игры. */
export type Expression =
  | "idle"
  | "effort"
  | "top"
  | "stumble"
  | "falling"
  | "fallen"
  | "record";

/** Выше этого подъёма персонаж уже ликует. */
export const TRIUMPH_PROGRESS = 0.8;

/** Усталость доходит до предела после стольких подтягиваний. */
export const EXHAUSTION_FULL_AT_REPS = 12;

/** Пороги усталости: начинает дышать ртом, высовывает язык, у него дрожат руки. */
export const FATIGUE = { breath: 0.35, tongue: 0.75, tremble: 0.85 } as const;

/** Моргание в висе: раз в период и ненадолго; первое — не сразу после загрузки. */
export const BLINK = { periodMs: 3400, durationMs: 130, firstAtMs: 1700 } as const;

/**
 * Мина по состоянию игры в момент `now`.
 *
 * На земле она зависит от результата: поставил рекорд — персонаж доволен, нет — у него
 * глазки крестиком.
 */
export function expressionFor(game: GameState, now: number, isRecord: boolean): Expression {
  switch (game.phase) {
    case "fallen":
      return isRecord ? "record" : "fallen";
    case "falling":
      return "falling";
    case "pulling":
      if (game.stumbledThisRep) {
        return "stumble";
      }
      return pullUpProgress(game, now) >= TRIUMPH_PROGRESS ? "top" : "effort";
    default:
      return "idle";
  }
}

/** Усталость 0…1: 0 в начале раунда, 1 — после `EXHAUSTION_FULL_AT_REPS` подтягиваний. */
export function exhaustionFor(game: GameState): number {
  return clamp01(game.reps / EXHAUSTION_FULL_AT_REPS);
}

/** Моргает ли персонаж в момент `now`. */
export function isBlinking(now: number): boolean {
  if (!Number.isFinite(now) || now < 0) {
    return false;
  }
  return (now + BLINK.periodMs - BLINK.firstAtMs) % BLINK.periodMs < BLINK.durationMs;
}

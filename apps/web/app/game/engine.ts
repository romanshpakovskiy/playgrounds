/**
 * Правила игры «Подтягивания»: чистые функции состояния и времени.
 *
 * Здесь нет таймеров и чтения часов: время (`now`) всегда приходит аргументом,
 * поэтому поведение полностью детерминировано и покрыто unit-тестами.
 */
import { clamp01 } from "./math";

export type GamePhase = "hanging" | "pulling" | "falling" | "fallen";

/** Все временные параметры раунда — в одном месте. Числа можно тюнить, поведение — нет. */
export const TIMING = {
  /** Длительность первого цикла подтягивания, мс. */
  startCycleMs: 900,
  /** Насколько короче становится каждый следующий цикл, мс. */
  cycleStepMs: 25,
  /** Нижняя граница длительности цикла, мс. */
  minCycleMs: 350,
  /** Длительность падения, мс. */
  fallDurationMs: 700,
} as const;

/** Сколько сбоев выдерживает игрок до срыва. */
export const STARTING_GRIP = 3;

export type GameState = Readonly<{
  phase: GamePhase;
  /** Завершённые подтягивания. */
  reps: number;
  /** Остаток хвата. */
  grip: number;
  /** Когда начался текущий цикл; null вне подтягивания. */
  repStartedAt: number | null;
  /** Длительность текущего (или следующего) цикла, мс. */
  repDuration: number;
  /** Сбой уже был в этом цикле — второй за цикл не считается. */
  stumbledThisRep: boolean;
  /** Когда началось падение; null, пока игрок не сорвался. */
  fallenAt: number | null;
}>;

/** Длительность цикла после `reps` завершённых подтягиваний: убывает до минимума. */
export function cycleDuration(reps: number): number {
  return Math.max(TIMING.minCycleMs, TIMING.startCycleMs - TIMING.cycleStepMs * reps);
}

/** Начальное состояние. Оно же — рестарт: каждый вызов возвращает независимый объект. */
export function createGame(): GameState {
  return {
    phase: "hanging",
    reps: 0,
    grip: STARTING_GRIP,
    repStartedAt: null,
    repDuration: cycleDuration(0),
    stumbledThisRep: false,
    fallenAt: null,
  };
}

/**
 * Продвигает состояние до момента `now`: завершает подтягивание (счёт +1, возврат в вис)
 * и переводит падение в «раунд окончен». Если ничего не изменилось — возвращает тот же объект.
 */
export function advance(state: GameState, now: number): GameState {
  switch (state.phase) {
    case "pulling": {
      if (state.repStartedAt === null || now < state.repStartedAt + state.repDuration) {
        return state;
      }
      const reps = state.reps + 1;
      return {
        ...state,
        phase: "hanging",
        reps,
        repStartedAt: null,
        repDuration: cycleDuration(reps),
        stumbledThisRep: false,
      };
    }
    case "falling": {
      if (state.fallenAt === null || now < state.fallenAt + TIMING.fallDurationMs) {
        return state;
      }
      return { ...state, phase: "fallen" };
    }
    default:
      return state;
  }
}

/**
 * Клик, касание или пробел в момент `now`.
 *
 * Сначала продвигает состояние до `now` — клик сразу после конца цикла начинает новое
 * подтягивание, даже если между ними не было кадра. В висе — начинает подтягивание;
 * до конца цикла — сбой (−1 хват, не более одного за цикл); при нуле хвата — падение.
 * В `falling` и `fallen` игнорируется.
 */
export function press(state: GameState, now: number): GameState {
  const current = advance(state, now);

  switch (current.phase) {
    case "hanging":
      return {
        ...current,
        phase: "pulling",
        repStartedAt: now,
        repDuration: cycleDuration(current.reps),
        stumbledThisRep: false,
      };
    case "pulling": {
      if (current.stumbledThisRep) {
        return current;
      }
      const grip = current.grip - 1;
      return {
        ...current,
        grip,
        stumbledThisRep: true,
        phase: grip <= 0 ? "falling" : "pulling",
        fallenAt: grip <= 0 ? now : null,
      };
    }
    default:
      return current;
  }
}

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Форма одного цикла: 0 → 1 (вершина) → 0 с плавным разгоном и торможением.
 * `t` — доля цикла, 0…1.
 */
export function pullUpCurve(t: number): number {
  const clamped = clamp01(t);
  return clamped < 0.5 ? easeInOut(clamped * 2) : easeInOut((1 - clamped) * 2);
}

/** Момент, до которого идёт подтягивание: сейчас или момент срыва. */
const progressTime = (state: GameState, now: number): number | null => {
  if (state.repStartedAt === null || state.repDuration <= 0) {
    return null;
  }
  const falling = state.phase === "falling" || state.phase === "fallen";
  return falling && state.fallenAt !== null ? state.fallenAt : now;
};

/**
 * Доля текущего цикла по линейному времени, 0…1. В вису — 0; в падении замирает
 * на моменте срыва.
 */
export function cycleProgress(state: GameState, now: number): number {
  const startedAt = state.repStartedAt;
  const time = progressTime(state, now);
  if (startedAt === null || time === null) {
    return 0;
  }
  return clamp01((time - startedAt) / state.repDuration);
}

/**
 * Положение человечка для отрисовки: 0 — вис на прямых руках, 1 — подбородок над перекладиной.
 * Поднимается в первой половине цикла и опускается во второй. В падении замирает
 * на той высоте, на которой игрок сорвался.
 */
export function pullUpProgress(state: GameState, now: number): number {
  return pullUpCurve(cycleProgress(state, now));
}

/** Доля падения 0…1: 0, пока игрок не сорвался, 1, когда раунд окончен. */
export function fallProgress(state: GameState, now: number): number {
  if (state.fallenAt === null || state.phase === "hanging" || state.phase === "pulling") {
    return 0;
  }
  return clamp01((now - state.fallenAt) / TIMING.fallDurationMs);
}

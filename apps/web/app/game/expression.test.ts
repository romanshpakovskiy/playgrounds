import { describe, expect, it } from "vitest";

import { TIMING, advance, createGame, press, type GameState } from "./engine";
import {
  BLINK,
  EXHAUSTION_FULL_AT_REPS,
  FATIGUE,
  expressionFor,
  exhaustionFor,
  isBlinking,
} from "./expression";

const START = 1_000;
const CYCLE = TIMING.startCycleMs;

/** Чистое подтягивание: нажал и дождался конца цикла. */
const pullUp = (game: GameState, now: number): GameState =>
  advance(press(game, now), now + CYCLE + 1);

/** Сбой в начале цикла: нажал и нажал снова слишком рано. */
const stumble = (game: GameState, now: number): GameState =>
  press(press(game, now), now + CYCLE / 4);

/** Два чистых подтягивания, затем сбои в трёх циклах подряд — третий обрывается срывом. */
const playToFalling = (): Readonly<{ falling: GameState; now: number }> => {
  let now = START;
  let game = pullUp(pullUp(createGame(), now), now + CYCLE + 2);
  now += 2 * (CYCLE + 2);
  // Два сбоя персонаж переносит на ногах.
  for (let count = 0; count < 2; count += 1) {
    game = advance(stumble(game, now), now + CYCLE + 2);
    now += CYCLE + 4;
  }
  return { falling: stumble(game, now), now };
};

/** Когда персонаж касается земли: срыв — на четверти цикла, дальше идёт падение. */
const landedAt = (now: number): number => now + CYCLE / 4 + TIMING.fallDurationMs;

describe("expressionFor", () => {
  it("is idle in the hang", () => {
    expect(expressionFor(createGame(), START, false)).toBe("idle");
    expect(expressionFor(createGame(), START + 60_000, true)).toBe("idle");
  });

  it("strains on the way up and exults above the triumph point", () => {
    const pulling = press(createGame(), START);

    expect(expressionFor(pulling, START, false)).toBe("effort");
    expect(expressionFor(pulling, START + CYCLE * 0.3, false)).toBe("effort");
    expect(expressionFor(pulling, START + CYCLE / 2, false)).toBe("top");
    // На спуске снова усилие: до виса ещё надо доехать.
    expect(expressionFor(pulling, START + CYCLE * 0.9, false)).toBe("effort");
  });

  it("panics from a stumble until the cycle is over, then calms down", () => {
    const stumbled = stumble(createGame(), START);

    expect(expressionFor(stumbled, START + CYCLE / 4, false)).toBe("stumble");
    // Даже на вершине сбой не забывается.
    expect(expressionFor(stumbled, START + CYCLE / 2, false)).toBe("stumble");
    expect(expressionFor(advance(stumbled, START + CYCLE + 1), START + CYCLE + 1, false)).toBe(
      "idle",
    );
  });

  it("screams while falling and lies dizzy after the fall", () => {
    const { falling, now } = playToFalling();

    expect(falling.phase).toBe("falling");
    expect(expressionFor(falling, now, false)).toBe("falling");
    expect(expressionFor(falling, now, true)).toBe("falling");

    const fallen = advance(falling, landedAt(now));
    expect(fallen.phase).toBe("fallen");
    expect(expressionFor(fallen, now, false)).toBe("fallen");
  });

  it("is proud of a record and dizzy without one", () => {
    const { falling, now } = playToFalling();
    const fallen = advance(falling, landedAt(now));

    expect(fallen.phase).toBe("fallen");
    expect(expressionFor(fallen, now, true)).toBe("record");
    expect(expressionFor(fallen, now, false)).toBe("fallen");
  });
});

describe("exhaustionFor", () => {
  it("starts fresh and grows with every pull-up", () => {
    let game = createGame();
    let now = START;
    expect(exhaustionFor(game)).toBe(0);

    let previous = 0;
    for (let rep = 1; rep <= EXHAUSTION_FULL_AT_REPS; rep += 1) {
      game = pullUp(game, now);
      now += CYCLE + 2;
      const exhaustion = exhaustionFor(game);
      expect(exhaustion).toBeGreaterThan(previous);
      previous = exhaustion;
    }
    expect(previous).toBe(1);
  });

  it("reaches each fatigue threshold at a sensible rep", () => {
    const repsUntil = (threshold: number): number =>
      Math.ceil(threshold * EXHAUSTION_FULL_AT_REPS);

    // Дышит ртом после пяти подтягиваний, язык на плече — после девяти.
    expect(repsUntil(FATIGUE.breath)).toBe(5);
    expect(repsUntil(FATIGUE.tongue)).toBe(9);
    expect(repsUntil(FATIGUE.tremble)).toBe(11);
  });

  it("never leaves 0…1", () => {
    const many = pullUp(createGame(), START);
    expect(exhaustionFor({ ...many, reps: 30 })).toBe(1);
    expect(exhaustionFor({ ...many, reps: -5 })).toBe(0);
    expect(exhaustionFor({ ...many, reps: Number.NaN })).toBe(0);
  });
});

describe("isBlinking", () => {
  it("blinks briefly once per period, starting some time after load", () => {
    expect(isBlinking(0)).toBe(false);
    expect(isBlinking(BLINK.firstAtMs)).toBe(true);
    expect(isBlinking(BLINK.firstAtMs + BLINK.durationMs - 1)).toBe(true);
    expect(isBlinking(BLINK.firstAtMs + BLINK.durationMs)).toBe(false);
    expect(isBlinking(BLINK.firstAtMs + BLINK.periodMs)).toBe(true);
  });

  it("is open-eyed for invalid time", () => {
    expect(isBlinking(-1)).toBe(false);
    expect(isBlinking(Number.NaN)).toBe(false);
    expect(isBlinking(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

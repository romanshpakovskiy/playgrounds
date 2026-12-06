import { describe, expect, it } from "vitest";

import {
  STARTING_GRIP,
  TIMING,
  advance,
  createGame,
  cycleDuration,
  cycleProgress,
  fallProgress,
  press,
  pullUpCurve,
  pullUpProgress,
  type GameState,
} from "./engine";

/** Шаг кадров requestAnimationFrame в тестах. */
const FRAME = 16;

const START = 1_000;
const CYCLE = TIMING.startCycleMs;

/**
 * Прокручивает состояние до `to` так, как это делал бы rAF-цикл приложения:
 * по кадру каждые 16 мс и ещё один кадр ровно в момент `to`.
 */
const runUntil = (state: GameState, from: number, to: number): GameState => {
  let current = state;
  for (let now = from + FRAME; now < to; now += FRAME) {
    current = advance(current, now);
  }
  return advance(current, to);
};

/** Клик в висе и прокрутка до конца цикла: одно завершённое подтягивание. */
const completeRep = (state: GameState, startedAt: number): GameState =>
  runUntil(press(state, startedAt), startedAt, startedAt + state.repDuration);

describe("cycleDuration", () => {
  it("starts the first cycle at the configured duration", () => {
    expect(cycleDuration(0)).toBe(TIMING.startCycleMs);
    expect(createGame().repDuration).toBe(TIMING.startCycleMs);
  });

  it("shortens every cycle by the configured step and never goes below the minimum", () => {
    expect(cycleDuration(1)).toBe(TIMING.startCycleMs - TIMING.cycleStepMs);
    expect(cycleDuration(2)).toBe(TIMING.startCycleMs - 2 * TIMING.cycleStepMs);

    let previous = Number.POSITIVE_INFINITY;
    for (let reps = 0; reps < 200; reps += 1) {
      const duration = cycleDuration(reps);
      expect(duration).toBeLessThanOrEqual(previous);
      expect(duration).toBeGreaterThanOrEqual(TIMING.minCycleMs);
      previous = duration;
    }
  });

  it("reaches the minimum and stays there", () => {
    const repsAtMin = Math.ceil(
      (TIMING.startCycleMs - TIMING.minCycleMs) / TIMING.cycleStepMs,
    );

    expect(cycleDuration(repsAtMin)).toBe(TIMING.minCycleMs);
    expect(cycleDuration(repsAtMin)).toBeLessThan(cycleDuration(repsAtMin - 1));
    expect(cycleDuration(repsAtMin + 40)).toBe(TIMING.minCycleMs);
  });
});

describe("createGame", () => {
  it("starts hanging with no reps, full grip and no rep in progress", () => {
    const state = createGame();

    expect(state).toEqual({
      phase: "hanging",
      reps: 0,
      grip: STARTING_GRIP,
      repStartedAt: null,
      repDuration: TIMING.startCycleMs,
      stumbledThisRep: false,
      fallenAt: null,
    });
  });

  it("returns a fresh state every time, so it also serves as a restart", () => {
    const first = createGame();

    const restarted = createGame();
    expect(restarted).not.toBe(first);
    expect(restarted).toEqual(first);

    expect(completeRep(press(first, START), START)).toMatchObject({ reps: 1 });
    expect(createGame()).toEqual(first);
  });
});

describe("press in hanging", () => {
  it("starts a pull-up without counting it yet", () => {
    const state = press(createGame(), START);

    expect(state.phase).toBe("pulling");
    expect(state.reps).toBe(0);
    expect(state.grip).toBe(STARTING_GRIP);
    expect(state.repStartedAt).toBe(START);
    expect(state.repDuration).toBe(CYCLE);
    expect(state.stumbledThisRep).toBe(false);
  });

  it("is ignored while falling and after the fall", () => {
    const falling: GameState = {
      ...createGame(),
      phase: "falling",
      grip: 0,
      stumbledThisRep: true,
      repStartedAt: START,
      fallenAt: START + 100,
    };

    expect(press(falling, START + 300)).toBe(falling);
    expect(press(advance(falling, START + 100 + TIMING.fallDurationMs), START + 900)).toMatchObject({
      phase: "fallen",
      reps: 0,
    });
  });
});

describe("completing a pull-up", () => {
  it("counts the rep only when the cycle is over", () => {
    const pulling = press(createGame(), START);

    const beforeEnd = runUntil(pulling, START, START + CYCLE - 1);
    expect(beforeEnd.phase).toBe("pulling");
    expect(beforeEnd.reps).toBe(0);

    const done = advance(beforeEnd, START + CYCLE);
    expect(done.phase).toBe("hanging");
    expect(done.reps).toBe(1);
    expect(done.repStartedAt).toBeNull();
    expect(done.repDuration).toBe(CYCLE - TIMING.cycleStepMs);
    expect(done.stumbledThisRep).toBe(false);
  });

  it("counts exactly one rep no matter how long the loop is silent", () => {
    const pulling = press(createGame(), START);
    const later = advance(pulling, START + CYCLE * 5);

    expect(later).toMatchObject({ phase: "hanging", reps: 1 });
    expect(advance(later, START + CYCLE * 50)).toBe(later);
  });

  it("counts no more than one rep per cycle", () => {
    const pulling = press(createGame(), START);
    const frames = runUntil(pulling, START, START + CYCLE);

    expect(frames.reps).toBe(1);
    expect(advance(frames, START + CYCLE + 1).reps).toBe(1);
  });

  it("uses the shortened cycle for the next rep", () => {
    const first = completeRep(createGame(), START);
    const second = press(first, START + 5_000);
    const expected = CYCLE - TIMING.cycleStepMs;

    expect(second.repDuration).toBe(expected);
    expect(runUntil(second, START + 5_000, START + 5_000 + expected - 1).reps).toBe(1);
    expect(runUntil(second, START + 5_000, START + 5_000 + expected).reps).toBe(2);
  });

  it("runs at the minimum tempo once the cycle cannot shrink further", () => {
    let state = createGame();
    let now = START;

    while (state.repDuration > TIMING.minCycleMs) {
      state = completeRep(state, now);
      now += 5_000;
    }

    expect(state.reps).toBeGreaterThan(10);
    expect(runUntil(press(state, now), now, now + TIMING.minCycleMs - 1).reps).toBe(state.reps);
    expect(runUntil(press(state, now), now, now + TIMING.minCycleMs).reps).toBe(state.reps + 1);
  });
});

describe("press during a pull-up", () => {
  it("is a stumble: removes one grip unit and lets the rep finish", () => {
    const stumbled = press(press(createGame(), START), START + 200);

    expect(stumbled.phase).toBe("pulling");
    expect(stumbled.grip).toBe(STARTING_GRIP - 1);
    expect(stumbled.stumbledThisRep).toBe(true);
    expect(stumbled.reps).toBe(0);

    const done = runUntil(stumbled, START + 200, START + CYCLE);
    expect(done).toMatchObject({ phase: "hanging", reps: 1, grip: STARTING_GRIP - 1 });
    expect(done.stumbledThisRep).toBe(false);
  });

  it("counts no more than one stumble per cycle", () => {
    const once = press(press(createGame(), START), START + 100);
    const twice = press(once, START + 150);
    const thrice = press(twice, START + CYCLE - 1);

    expect(twice).toBe(once);
    expect(thrice).toBe(once);
    expect(once.grip).toBe(STARTING_GRIP - 1);
  });

  it("is a stumble one millisecond before the cycle ends and a new rep one millisecond later", () => {
    const pulling = press(createGame(), START);

    expect(press(pulling, START + CYCLE - 1).grip).toBe(STARTING_GRIP - 1);
    expect(press(pulling, START + CYCLE)).toMatchObject({
      phase: "pulling",
      reps: 1,
      grip: STARTING_GRIP,
      repStartedAt: START + CYCLE,
    });
  });
});

describe("falling", () => {
  /** Одно подтягивание со сбоем в начале цикла. */
  const repWithStumble = (state: GameState, startedAt: number): GameState =>
    runUntil(
      press(press(state, startedAt), startedAt + 100),
      startedAt,
      startedAt + state.repDuration,
    );

  /** Доигрывает до срыва: по одному сбою в каждом цикле. */
  const playUntilFall = (): { state: GameState; now: number } => {
    let state = createGame();
    let now = START;
    while (true) {
      state = press(press(state, now), now + 100);
      if (state.phase === "falling") {
        return { state, now };
      }
      state = runUntil(state, now, now + state.repDuration);
      now += state.repDuration + 500;
    }
  };

  it("removes exactly one grip unit per cycle with a stumble", () => {
    const first = repWithStumble(createGame(), START);
    expect(first).toMatchObject({ phase: "hanging", reps: 1, grip: STARTING_GRIP - 1 });

    const second = repWithStumble(first, START + 5_000);
    expect(second).toMatchObject({ phase: "hanging", reps: 2, grip: STARTING_GRIP - 2 });
  });

  it("starts on the third stumble in three different cycles", () => {
    const { state, now } = playUntilFall();

    expect(state.phase).toBe("falling");
    expect(state.grip).toBe(0);
    expect(state.fallenAt).toBe(now + 100);
    expect(state.reps).toBe(STARTING_GRIP - 1);
    expect(state.stumbledThisRep).toBe(true);
  });

  it("keeps falling until the fall duration is over", () => {
    const { state } = playUntilFall();
    const landedAt = (state.fallenAt ?? 0) + TIMING.fallDurationMs;

    expect(advance(state, landedAt - 1)).toBe(state);
    expect(advance(state, landedAt)).toMatchObject({ phase: "fallen", grip: 0 });
    expect(advance(state, landedAt + 60_000)).toMatchObject({ phase: "fallen" });
  });

  it("ignores presses while falling and after the fall", () => {
    const { state, now } = playUntilFall();
    expect(press(state, now + 300)).toBe(state);

    const landed = advance(state, now + 100 + TIMING.fallDurationMs);
    expect(landed.phase).toBe("fallen");

    expect(press(landed, now + 5_000)).toBe(landed);
    expect(advance(landed, now + 60_000)).toBe(landed);
  });
});

describe("advance", () => {
  it("returns the same object when nothing changes", () => {
    const hanging = createGame();
    expect(advance(hanging, START)).toBe(hanging);

    const pulling = press(hanging, START);
    expect(advance(pulling, START)).toBe(pulling);
    expect(advance(pulling, START + CYCLE - 1)).toBe(pulling);
  });

  it("completes a single pull-up when a press arrives long after the cycle", () => {
    // Вкладка была скрыта: между концом цикла и следующим нажатием не было ни одного кадра.
    const pulling = press(createGame(), START);
    const next = press(pulling, START + 10_000);

    expect(next).toMatchObject({ phase: "pulling", reps: 1, grip: STARTING_GRIP });
    expect(next.repStartedAt).toBe(START + 10_000);
  });
});

describe("pullUpProgress", () => {
  it("is 0 while hanging and at the very start and end of the cycle", () => {
    expect(pullUpProgress(createGame(), START)).toBe(0);

    const pulling = press(createGame(), START);
    expect(pullUpProgress(pulling, START)).toBe(0);
    expect(pullUpProgress(pulling, START + CYCLE)).toBe(0);
    expect(pullUpProgress(advance(pulling, START + CYCLE), START + CYCLE + 900)).toBe(0);
  });

  it("reaches 1 exactly at the top in the middle of the cycle", () => {
    const pulling = press(createGame(), START);

    expect(pullUpProgress(pulling, START + CYCLE / 2)).toBe(1);
    expect(pullUpProgress(pulling, START + CYCLE / 4)).toBeCloseTo(0.5, 5);
    expect(pullUpProgress(pulling, START + (CYCLE * 3) / 4)).toBeCloseTo(0.5, 5);
  });

  it("stays within 0…1 and is symmetric for any moment of the cycle", () => {
    const pulling = press(createGame(), START);

    for (let offset = 0; offset <= CYCLE; offset += 5) {
      const up = pullUpProgress(pulling, START + offset);
      const down = pullUpProgress(pulling, START + CYCLE - offset);
      expect(up).toBeGreaterThanOrEqual(0);
      expect(up).toBeLessThanOrEqual(1);
      expect(down).toBeCloseTo(up, 10);
    }
  });

  it("is frozen at the height of the fall", () => {
    const pulling = press(createGame(), START);
    const falling: GameState = {
      ...press(pulling, START + 100),
      phase: "falling",
      grip: 0,
      fallenAt: START + 100,
    };
    const atFall = pullUpProgress(pulling, START + 100);
    expect(atFall).toBeGreaterThan(0);
    expect(atFall).toBeLessThan(1);

    expect(pullUpProgress(falling, START + 100)).toBeCloseTo(atFall, 10);
    expect(pullUpProgress(falling, START + 900)).toBeCloseTo(atFall, 10);
    expect(pullUpProgress(advance(falling, START + 5_000), START + 5_000)).toBeCloseTo(atFall, 10);
  });

  it("is 0 outside of a rep even for odd clock values", () => {
    expect(pullUpProgress({ ...createGame(), repStartedAt: null, repDuration: 0 }, Number.NaN)).toBe(0);
    expect(pullUpProgress(press(createGame(), START), START - 50)).toBe(0);
  });
});

describe("pullUpCurve", () => {
  it("starts and ends at the hang with the top in the middle", () => {
    expect(pullUpCurve(0)).toBe(0);
    expect(pullUpCurve(1)).toBe(0);
    expect(pullUpCurve(0.5)).toBe(1);
    expect(pullUpCurve(0.25)).toBeCloseTo(0.5, 10);
    expect(pullUpCurve(0.75)).toBeCloseTo(0.5, 10);
  });

  it("rises monotonically to the top and falls monotonically back, inside 0…1", () => {
    for (let i = 0; i < 50; i += 1) {
      const t = i / 100;
      const up = pullUpCurve(t);
      const nextUp = pullUpCurve(t + 0.01);
      const down = pullUpCurve(0.5 + t);
      const nextDown = pullUpCurve(0.5 + t + 0.01);

      expect(up).toBeGreaterThanOrEqual(0);
      expect(up).toBeLessThanOrEqual(1);

      // Подъём: растёт. Спуск: убывает и зеркален подъёму относительно вершины.
      expect(nextUp).toBeGreaterThanOrEqual(up);
      expect(nextDown).toBeLessThanOrEqual(down);
      expect(down).toBeCloseTo(pullUpCurve(0.5 - t), 10);
    }
  });

  it("moves slowly at the hang and at the top, and fastest in between", () => {
    const speed = (t: number) => Math.abs(pullUpCurve(t + 0.01) - pullUpCurve(t - 0.01));
    const rising = speed(0.25);

    expect(speed(0.01)).toBeLessThan(rising);
    expect(speed(0.49)).toBeLessThan(rising);
    expect(speed(0.51)).toBeLessThan(rising);
    expect(speed(0.75)).toBeCloseTo(rising, 10);
    expect(speed(0.99)).toBeLessThan(rising);
  });

  it("clamps values outside the cycle", () => {
    expect(pullUpCurve(-0.5)).toBe(0);
    expect(pullUpCurve(1.5)).toBe(0);
    expect(Number.isNaN(pullUpCurve(Number.NaN))).toBe(false);
  });
});

describe("cycleProgress", () => {
  it("is the linear share of the cycle that has passed", () => {
    const pulling = press(createGame(), START);

    expect(cycleProgress(createGame(), START)).toBe(0);
    expect(cycleProgress(pulling, START)).toBe(0);
    expect(cycleProgress(pulling, START + CYCLE / 4)).toBeCloseTo(0.25, 10);
    expect(cycleProgress(pulling, START + CYCLE / 2)).toBeCloseTo(0.5, 10);
    expect(cycleProgress(pulling, START + CYCLE)).toBe(1);
  });

  it("drives the eased height of the pull-up", () => {
    const pulling = press(createGame(), START);

    for (let offset = 0; offset <= CYCLE; offset += 25) {
      expect(pullUpProgress(pulling, START + offset)).toBeCloseTo(
        pullUpCurve(cycleProgress(pulling, START + offset)),
        10,
      );
    }
  });

  it("freezes at the moment of the fall", () => {
    const falling: GameState = {
      ...press(createGame(), START),
      phase: "falling",
      grip: 0,
      fallenAt: START + CYCLE / 4,
    };

    expect(cycleProgress(falling, START + 5_000)).toBeCloseTo(0.25, 10);
  });
});

describe("fallProgress", () => {
  const falling: GameState = {
    ...createGame(),
    phase: "falling",
    grip: 0,
    stumbledThisRep: true,
    repStartedAt: START,
    fallenAt: START + 100,
  };

  it("is 0 until the player falls and reaches 1 with the fall duration", () => {
    expect(fallProgress(createGame(), START + 9_999)).toBe(0);
    expect(fallProgress(press(createGame(), START), START + 400)).toBe(0);

    expect(fallProgress(falling, START + 100)).toBe(0);
    expect(fallProgress(falling, START + 100 + TIMING.fallDurationMs / 2)).toBeCloseTo(0.5, 10);
    expect(fallProgress(falling, START + 100 + TIMING.fallDurationMs)).toBe(1);
    expect(fallProgress(falling, START + 100 + TIMING.fallDurationMs * 9)).toBe(1);
  });

  it("stays 1 after the fall", () => {
    const landed = advance(falling, START + 100 + TIMING.fallDurationMs);

    expect(landed.phase).toBe("fallen");
    expect(fallProgress(landed, START + 100 + TIMING.fallDurationMs + 5_000)).toBe(1);
  });
});

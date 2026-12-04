import { describe, expect, it } from "vitest";

import { STARTING_GRIP, TIMING } from "./engine";
import {
  createSession,
  sessionReducer,
  type Session,
  type SessionAction,
  type SessionEvent,
} from "./session";

const START = 1_000;
const CYCLE = TIMING.startCycleMs;
const FRAME = 16;

/** Применяет цепочку действий к состоянию. */
const apply = (session: Session, actions: readonly SessionAction[]): Session =>
  actions.reduce(sessionReducer, session);

/** Сдвигает все действия по времени. */
const shift = (actions: readonly SessionAction[], offset: number): SessionAction[] =>
  actions.map((action) =>
    action.type === "press" || action.type === "advance"
      ? { ...action, now: action.now + offset }
      : action,
  );

/** Прокручивает время кадрами, как rAF-цикл приложения, до момента `to` включительно. */
const frames = (to: number, from = to - CYCLE): SessionAction[] => {
  const actions: SessionAction[] = [];
  for (let now = from + FRAME; now < to; now += FRAME) {
    actions.push({ type: "advance", now });
  }
  actions.push({ type: "advance", now: to });
  return actions;
};

/** Одно чистое подтягивание: нажатие в `startedAt`, цикл, возврат в вис. */
const cleanRep = (startedAt: number): SessionAction[] => [
  { type: "press", now: startedAt },
  ...frames(startedAt + CYCLE, startedAt),
];

/** Подтягивание со сбоем в начале цикла: минус единица хвата, подтягивание засчитывается. */
const stumbledRep = (startedAt: number): SessionAction[] => [
  { type: "press", now: startedAt },
  { type: "press", now: startedAt + 100 },
  ...frames(startedAt + CYCLE, startedAt + 100),
];

const FIRST_FALL_AT = START + 10_100;

/** Два подтягивания со сбоем и третий сбой, который срывает игрока. */
const playUntilFall = (): SessionAction[] => [
  ...stumbledRep(START),
  ...stumbledRep(START + 5_000),
  { type: "press", now: START + 10_000 },
  { type: "press", now: FIRST_FALL_AT },
];

/** Полный раунд до экрана итогов. */
const playRound = (): SessionAction[] => [
  ...playUntilFall(),
  ...frames(FIRST_FALL_AT + TIMING.fallDurationMs, FIRST_FALL_AT),
];

const withStoredBest = (best: number): Session =>
  sessionReducer(createSession(), { type: "bestLoaded", best });

/** События по мере их появления: повтор одного и того же события не считается. */
const eventsOf = (session: Session, actions: readonly SessionAction[]): SessionEvent[] => {
  const seen: SessionEvent[] = [];
  let current = session;
  for (const action of actions) {
    const next = sessionReducer(current, action);
    if (next.event !== null && next.event !== current.event) {
      seen.push(next.event);
    }
    current = next;
  }
  return seen;
};

describe("createSession", () => {
  it("starts a fresh round without a result", () => {
    expect(createSession()).toEqual({
      game: {
        phase: "hanging",
        reps: 0,
        grip: STARTING_GRIP,
        repStartedAt: null,
        repDuration: CYCLE,
        stumbledThisRep: false,
        fallenAt: null,
      },
      now: 0,
      best: 0,
      roundOver: null,
      event: null,
    });
  });
});

describe("sessionReducer: pull-ups", () => {
  it("starts a pull-up on a press without announcing anything", () => {
    const next = sessionReducer(createSession(), { type: "press", now: START });

    expect(next.game.phase).toBe("pulling");
    expect(next.event).toBeNull();
    expect(next.now).toBe(START);
  });

  it("counts the rep and reports it only when the cycle is over", () => {
    const pulling = sessionReducer(createSession(), { type: "press", now: START });
    const beforeEnd = apply(pulling, frames(START + CYCLE - FRAME, START));
    const done = apply(pulling, frames(START + CYCLE, START));

    expect(beforeEnd.game.reps).toBe(0);
    expect(beforeEnd.event).toBeNull();
    expect(done.game.reps).toBe(1);
    expect(done.event).toEqual({ type: "rep", reps: 1 });
  });

  it("re-renders on every frame while the figure moves and stays put when it hangs", () => {
    const hanging = createSession();
    expect(sessionReducer(hanging, { type: "advance", now: START + 10 })).toBe(hanging);

    const pulling = sessionReducer(hanging, { type: "press", now: START });
    const frame = sessionReducer(pulling, { type: "advance", now: START + FRAME });

    expect(frame).not.toBe(pulling);
    expect(frame.game).toBe(pulling.game);
    expect(frame.now).toBe(START + FRAME);

    const done = apply(frame, frames(START + CYCLE, START + FRAME));
    expect(done.now).toBe(START + CYCLE);
    expect(sessionReducer(done, { type: "advance", now: START + CYCLE + 500 })).toBe(done);
  });

  it("reports one rep per cycle however long the loop was silent", () => {
    const pulling = sessionReducer(createSession(), { type: "press", now: START });
    const later = sessionReducer(pulling, { type: "advance", now: START + 60_000 });

    expect(later.game.reps).toBe(1);
    expect(later.event).toEqual({ type: "rep", reps: 1 });
  });
});

describe("sessionReducer: stumbles and the fall", () => {
  it("reports a stumble with the grip left", () => {
    const stumbled = apply(createSession(), [
      { type: "press", now: START },
      { type: "press", now: START + 100 },
    ]);

    expect(stumbled.game.grip).toBe(STARTING_GRIP - 1);
    expect(stumbled.event).toEqual({ type: "stumble", grip: STARTING_GRIP - 1 });
  });

  it("does not report a second stumble in the same cycle", () => {
    const once = apply(createSession(), [
      { type: "press", now: START },
      { type: "press", now: START + 100 },
    ]);

    expect(sessionReducer(once, { type: "press", now: START + 150 })).toBe(once);
  });

  it("keeps the round open while falling and closes it on landing", () => {
    const falling = apply(createSession(), playUntilFall());

    expect(falling.game.phase).toBe("falling");
    expect(falling.event).toEqual({ type: "stumble", grip: 0 });
    expect(falling.roundOver).toBeNull();

    const landing = FIRST_FALL_AT + TIMING.fallDurationMs;
    const midAir = apply(falling, frames(landing - FRAME, FIRST_FALL_AT));
    expect(midAir.game.phase).toBe("falling");
    expect(midAir.roundOver).toBeNull();

    const landed = apply(midAir, frames(landing, landing - FRAME));
    expect(landed.game.phase).toBe("fallen");
    expect(landed.roundOver).toEqual({ reps: 2, isNewBest: true });
    expect(landed.event).toEqual({ type: "roundOver", reps: 2, isNewBest: true });
  });

  it("ignores presses and frames after the round is over", () => {
    const landed = apply(createSession(), playRound());

    expect(landed.game.phase).toBe("fallen");
    expect(sessionReducer(landed, { type: "press", now: START + 40_000 })).toBe(landed);
    expect(sessionReducer(landed, { type: "advance", now: START + 50_000 })).toBe(landed);
  });

  it("reports the whole round in order", () => {
    const events = eventsOf(createSession(), [
      ...cleanRep(START),
      ...shift(playUntilFall(), 5_000),
      ...shift(frames(FIRST_FALL_AT + TIMING.fallDurationMs, FIRST_FALL_AT), 5_000),
    ]);

    expect(events).toEqual([
      { type: "rep", reps: 1 },
      { type: "stumble", grip: 2 },
      { type: "rep", reps: 2 },
      { type: "stumble", grip: 1 },
      { type: "rep", reps: 3 },
      { type: "stumble", grip: 0 },
      { type: "roundOver", reps: 3, isNewBest: true },
    ]);
  });
});

describe("sessionReducer: best score", () => {
  it("takes the stored best score without touching the round", () => {
    expect(withStoredBest(7).best).toBe(7);
    expect(withStoredBest(7).game).toEqual(createSession().game);
  });

  it("ignores stored values that are not non-negative safe integers", () => {
    for (const value of [-5, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(withStoredBest(value).best).toBe(0);
    }
  });

  it("never lowers the best score it already knows", () => {
    expect(sessionReducer(withStoredBest(7), { type: "bestLoaded", best: 3 }).best).toBe(7);
  });

  it("marks a beaten record and keeps it as the new best", () => {
    const landed = apply(withStoredBest(2), [
      ...cleanRep(START),
      ...shift(playRound(), 5_000),
    ]);

    expect(landed.game.reps).toBe(3);
    expect(landed.roundOver).toEqual({ reps: 3, isNewBest: true });
    expect(landed.event).toEqual({ type: "roundOver", reps: 3, isNewBest: true });
    expect(landed.best).toBe(3);
  });

  it("does not mark a tie as a record", () => {
    const landed = apply(withStoredBest(2), playRound());

    expect(landed.game.reps).toBe(2);
    expect(landed.roundOver).toEqual({ reps: 2, isNewBest: false });
    expect(landed.best).toBe(2);
  });

  it("does not mark a lower score as a record", () => {
    const landed = apply(withStoredBest(9), playRound());

    expect(landed.roundOver).toEqual({ reps: 2, isNewBest: false });
    expect(landed.best).toBe(9);
  });

  it("carries the best score over restarts", () => {
    const landed = apply(createSession(), playRound());
    expect(landed.best).toBe(2);

    const second = apply(sessionReducer(landed, { type: "restart" }), shift(playRound(), 60_000));
    expect(second.roundOver).toEqual({ reps: 2, isNewBest: false });
    expect(second.best).toBe(2);
  });
});

describe("sessionReducer: restart", () => {
  it("resets the score, the grip and the tempo but keeps the best score", () => {
    const landed = apply(withStoredBest(5), playRound());
    expect(landed.game.phase).toBe("fallen");

    const restarted = sessionReducer(landed, { type: "restart" });

    expect(restarted.game).toEqual(createSession().game);
    expect(restarted.roundOver).toBeNull();
    expect(restarted.event).toBeNull();
    expect(restarted.best).toBe(5);

    // Темп снова стартовый: после двух подтягиваний нового раунда цикл короче ровно на два шага.
    const again = apply(restarted, shift(playUntilFall(), 60_000));
    expect(again.game.repDuration).toBe(CYCLE - 2 * TIMING.cycleStepMs);
    expect(again.game.grip).toBe(0);
    expect(again.game.reps).toBe(2);
  });

  it("also restarts a round that is still in progress", () => {
    const pulling = sessionReducer(createSession(), { type: "press", now: START });
    const restarted = sessionReducer(pulling, { type: "restart" });

    expect(restarted.game.phase).toBe("hanging");
    expect(restarted.game.repStartedAt).toBeNull();
  });
});

describe("sessionReducer: purity", () => {
  it("does not mutate the previous state", () => {
    const initial = withStoredBest(4);
    const snapshot = structuredClone(initial);

    apply(initial, playRound());

    expect(initial).toEqual(snapshot);
  });

  it("keeps the same event object while nothing new happens", () => {
    const stumbled = apply(createSession(), playUntilFall());
    const later = apply(
      stumbled,
      frames(FIRST_FALL_AT + TIMING.fallDurationMs - FRAME, FIRST_FALL_AT),
    );

    expect(later.event).toBe(stumbled.event);
    expect(later.game).toBe(stumbled.game);
  });
});

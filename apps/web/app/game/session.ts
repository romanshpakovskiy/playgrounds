/**
 * Состояние игрового экрана: чистый редьюсер для useReducer.
 *
 * Кроме собственно игры (engine.ts) держит рекорд, итог раунда и последнее событие —
 * по нему экран объявляет счёт и решает, когда показать итог. Редьюсер ничего не читает
 * и не пишет вовне: localStorage и часы остаются на краях (PullUpGame.tsx, storage.ts).
 */
import { advance, createGame, press, type GameState } from "./engine";

/** Что только что произошло в игре. */
export type SessionEvent =
  | Readonly<{ type: "rep"; reps: number }>
  | Readonly<{ type: "stumble"; grip: number }>
  | Readonly<{ type: "roundOver"; reps: number; isNewBest: boolean }>;

export type Session = Readonly<{
  game: GameState;
  /** Время последнего обработанного кадра, performance.now(). */
  now: number;
  /** Рекорд: лучший результат прошлых раундов. */
  best: number;
  /** Итог завершённого раунда; null, пока раунд идёт. */
  roundOver: Readonly<{ reps: number; isNewBest: boolean }> | null;
  /** Последнее событие; null, пока ничего не происходило. */
  event: SessionEvent | null;
}>;

export type SessionAction =
  | Readonly<{ type: "press"; now: number }>
  | Readonly<{ type: "advance"; now: number }>
  | Readonly<{ type: "restart" }>
  | Readonly<{ type: "bestLoaded"; best: number }>;

export function createSession(): Session {
  return { game: createGame(), now: 0, best: 0, roundOver: null, event: null };
}

/** Рекордом может быть только целое неотрицательное число. */
const sanitizeBest = (value: number): number =>
  Number.isSafeInteger(value) && value >= 0 ? value : 0;

const isMoving = (game: GameState): boolean =>
  game.phase === "pulling" || game.phase === "falling";

/** Применяет новое игровое состояние: находит событие перехода и закрывает раунд. */
function withGame(session: Session, game: GameState, now: number): Session {
  const previous = session.game;

  if (game.reps > previous.reps) {
    return { ...session, game, now, event: { type: "rep", reps: game.reps } };
  }

  if (game.grip < previous.grip) {
    return { ...session, game, now, event: { type: "stumble", grip: game.grip } };
  }

  if (game.phase === "fallen" && previous.phase !== "fallen") {
    const isNewBest = game.reps > session.best;
    const roundOver = { reps: game.reps, isNewBest };
    return {
      ...session,
      game,
      now,
      best: isNewBest ? game.reps : session.best,
      roundOver,
      event: { type: "roundOver", ...roundOver },
    };
  }

  return { ...session, game, now };
}

export function sessionReducer(session: Session, action: SessionAction): Session {
  switch (action.type) {
    case "press": {
      const game = press(session.game, action.now);
      return game === session.game ? session : withGame(session, game, action.now);
    }
    case "advance": {
      const game = advance(session.game, action.now);
      // Пока фигурка движется, состояние обновляется каждый кадр — от этого зависит отрисовка.
      if (game === session.game && !isMoving(game)) {
        return session;
      }
      return withGame(session, game, action.now);
    }
    case "restart":
      return { ...createSession(), best: session.best };
    case "bestLoaded":
      return { ...session, best: Math.max(session.best, sanitizeBest(action.best)) };
  }
}

"use client";

import {
  useCallback,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { formatMessage, messages } from "@playgrounds/shared";

import { BarScene } from "./BarScene";
import { STARTING_GRIP } from "./engine";
import { isBlinking } from "./expression";
import styles from "./game.module.css";
import { createSession, sessionReducer, type SessionEvent } from "./session";
import { getStorage, readBestScore, writeBestScore } from "./storage";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const subscribeToReducedMotion = (onChange: () => void): (() => void) => {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const getReducedMotion = (): boolean => window.matchMedia(REDUCED_MOTION_QUERY).matches;

/** Следит за prefers-reduced-motion; на сервере и до гидратации — false. */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotion,
    () => false,
  );
}

/** Элементы, которые сами обрабатывают Space и Enter: игру они не запускают. */
const OTHER_CONTROLS =
  "a, button, input, select, textarea, [contenteditable]:not([contenteditable='false']), [role='button'], [role='link']";

const gripText = (grip: number): string =>
  formatMessage("game.grip.value", { grip, total: STARTING_GRIP });

/** Что объявить экранным дикторам после события. */
function announcementFor(event: SessionEvent | null): string {
  switch (event?.type) {
    case "rep":
      return formatMessage("game.score.value", { count: event.reps });
    case "stumble":
      return formatMessage("game.stumble.announcement", { grip: gripText(event.grip) });
    case "roundOver":
      return formatMessage(
        event.isNewBest
          ? "game.roundOver.announcementNewBest"
          : "game.roundOver.announcement",
        { score: formatMessage("game.score.value", { count: event.reps }) },
      );
    default:
      return "";
  }
}

/**
 * Игровой экран: счётчики, сцена и итог раунда.
 *
 * Всё состояние — чистый редьюсер (session.ts). Контейнер только подаёт в него события:
 * кадры requestAnimationFrame с performance.now(), нажатия и рекорд из localStorage.
 * Состояние зависит от времени, а не от числа кадров, поэтому после возврата из
 * скрытой вкладки игра просто продвигается до «сейчас».
 */
export function PullUpGame() {
  const [session, dispatch] = useReducer(sessionReducer, undefined, createSession);
  const [blinking, setBlinking] = useState(false);
  const sceneRef = useRef<HTMLButtonElement>(null);
  const restartRef = useRef<HTMLButtonElement>(null);
  const focusSceneRef = useRef(false);
  const resultTitleId = useId();
  const reducedMotion = usePrefersReducedMotion();

  const { game, roundOver, event } = session;
  const announcement = announcementFor(event);

  // Игровое время: каждый кадр продвигает состояние до текущего момента.
  useEffect(() => {
    let frameId = requestAnimationFrame(function tick() {
      const now = performance.now();
      dispatch({ type: "advance", now });
      // В висе состояние не меняется, и сессия хранит время последнего изменения — моргание
      // считает сам контейнер. Повторная установка того же значения рендер не запускает.
      setBlinking(isBlinking(now));
      frameId = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frameId);
  }, []);

  // Рекорд читается после монтирования: на сервере и до гидратации его нет.
  useEffect(() => {
    dispatch({ type: "bestLoaded", best: readBestScore(getStorage()) ?? 0 });
  }, []);

  // Новый рекорд сохраняется, когда раунд закрыт. Ошибки хранилища глотает storage.ts.
  useEffect(() => {
    if (event?.type === "roundOver" && event.isNewBest) {
      writeBestScore(getStorage(), event.reps);
    }
  }, [event]);

  // Клавиатура: фокус уходит на «Ещё раз», когда раунд окончен, и возвращается на сцену после рестарта.
  useEffect(() => {
    if (roundOver !== null) {
      restartRef.current?.focus({ preventScroll: true });
    } else if (focusSceneRef.current) {
      focusSceneRef.current = false;
      sceneRef.current?.focus({ preventScroll: true });
    }
  }, [roundOver]);

  // Пробел и Enter работают и на сцене, и когда фокус ни на чём. Событие click не
  // обрабатываем: браузер сам генерирует его после клавиши, и счёт задвоился бы.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isGameKey = event.key === " " || event.key === "Enter";
      // Автоповтор удерживаемой клавиши — не нажатие.
      if (!isGameKey || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      const scene = sceneRef.current;
      const insideScene = scene !== null && target instanceof Node && scene.contains(target);
      const insideOtherControl =
        target instanceof Element && target.closest(OTHER_CONTROLS) !== null;
      if (!insideScene && insideOtherControl) {
        return;
      }
      event.preventDefault();
      dispatch({ type: "press", now: performance.now() });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    // Основная кнопка мыши, касание и перо дают button === 0; прочие клики не считаются.
    if (event.button !== 0) {
      return;
    }
    // Фокус на сцене — чтобы сразу после клика или касания работал пробел.
    event.currentTarget.focus({ preventScroll: true });
    dispatch({ type: "press", now: performance.now() });
  }, []);

  const handleRestart = useCallback(() => {
    dispatch({ type: "restart" });
    focusSceneRef.current = true;
  }, []);

  return (
    <div className={styles.game}>
      <div className={styles.hud}>
        <div className={styles.stat} data-testid="game-score">
          <span className={styles.statLabel}>{messages["game.score.label"]}</span>
          <span className={styles.statValue} data-testid="game-score-value">
            {game.reps}
          </span>
        </div>
        <div
          className={styles.stat}
          data-testid="game-grip"
          role="img"
          aria-label={gripText(game.grip)}
        >
          <span className={styles.statLabel}>{messages["game.grip.label"]}</span>
          <span className={styles.grip} aria-hidden="true">
            {Array.from({ length: STARTING_GRIP }, (_, index) => (
              <span
                key={index}
                className={
                  index < game.grip
                    ? styles.gripUnit
                    : `${styles.gripUnit} ${styles.gripUnitLost}`
                }
                data-testid="game-grip-unit"
                data-full={index < game.grip}
              />
            ))}
          </span>
        </div>
        <div className={styles.stat} data-testid="game-best">
          <span className={styles.statLabel}>{messages["game.best.label"]}</span>
          <span className={styles.statValue} data-testid="game-best-value">
            {session.best}
          </span>
        </div>
      </div>

      <div className={styles.stage}>
        <BarScene
          ref={sceneRef}
          game={game}
          now={session.now}
          reducedMotion={reducedMotion}
          roundOver={session.roundOver}
          blinking={blinking}
          onPointerDown={handlePointerDown}
        />

        {roundOver && (
          <div className={styles.resultOverlay} data-testid="game-result">
            <div className={styles.resultCard} role="group" aria-labelledby={resultTitleId}>
              <h2 id={resultTitleId} className={styles.resultTitle}>
                {messages["game.roundOver.title"]}
              </h2>
              <p className={styles.resultLine} data-testid="game-result-score">
                {formatMessage("game.score.value", { count: roundOver.reps })}
              </p>
              <p className={styles.resultLine} data-testid="game-result-best">
                {formatMessage("game.best.value", { count: session.best })}
              </p>
              {roundOver.isNewBest && (
                <p className={styles.newBest} data-testid="game-result-new-best">
                  {messages["game.roundOver.newBest"]}
                </p>
              )}
              <button
                ref={restartRef}
                type="button"
                className={styles.restart}
                onClick={handleRestart}
                data-testid="game-restart"
              >
                {messages["game.roundOver.restart"]}
              </button>
            </div>
          </div>
        )}
      </div>

      <div
        className={styles.srOnly}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="game-announcer"
      >
        {announcement}
      </div>
    </div>
  );
}

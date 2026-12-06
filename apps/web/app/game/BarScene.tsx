"use client";

import {
  useEffect,
  useId,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { messages } from "@playgrounds/shared";

import { CharacterFigure } from "./CharacterFigure";
import { STARTING_GRIP, fallProgress, type GameState } from "./engine";
import { FATIGUE, exhaustionFor, expressionFor } from "./expression";
import { FIGURE, type Point } from "./figure";
import { INK, LOOK } from "./look";
import {
  DEFAULT_SCENE_SIZE,
  fallTransform,
  fallingPose,
  figureLift,
  sceneLayout,
  type FallTransform,
} from "./scene";
import styles from "./game.module.css";

/** Округление координат до сотой: разметка остаётся компактной, точности хватает. */
const px = (value: number): number => Math.round(value * 100) / 100;

/** Пятиконечная звезда. */
const starPath = (cx: number, cy: number, r: number): string => {
  const vertices = Array.from({ length: 10 }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 === 0 ? r : r * 0.46;
    return `${px(cx + Math.cos(angle) * radius)} ${px(cy + Math.sin(angle) * radius)}`;
  });
  return `M${vertices.join("L")}Z`;
};

/** Звёзды над головой лежащего персонажа: сдвиг вбок, высота над головой и радиус, в юнитах. */
const STARS: readonly (readonly [dx: number, above: number, radius: number])[] = [
  [-6, 14, 4.2],
  [9, 25, 3.4],
  [-22, 27, 3],
];

/** Где окажется точка скелета, когда персонаж ляжет: поворот вокруг таза, затем сдвиг. */
const landedPoint = (point: Point, fall: FallTransform, scale: number): Point => {
  const angle = (fall.rotation * Math.PI) / 180;
  const turnedY = point.y - fall.pivotY;
  return {
    x: point.x * Math.cos(angle) - turnedY * Math.sin(angle) + fall.dx / scale,
    y: point.x * Math.sin(angle) + turnedY * Math.cos(angle) + fall.pivotY + fall.dy / scale,
  };
};

type BarSceneProps = {
  /** Кнопка-сцена: контейнер держит на ней фокус и узнаёт её в обработчике клавиш. */
  ref: RefObject<HTMLButtonElement | null>;
  game: GameState;
  /** Время последнего кадра, performance.now(). */
  now: number;
  reducedMotion: boolean;
  /** Итог закрытого раунда; null, пока раунд идёт. От него зависит мина на земле. */
  roundOver: Readonly<{ isNewBest: boolean }> | null;
  /** Моргает ли персонаж в этот кадр: в висе сессия не обновляет время, его считает контейнер. */
  blinking: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
};

/** Размер элемента по ResizeObserver; до первого замера — размер по умолчанию. */
function useElementSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState(DEFAULT_SCENE_SIZE);

  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    // observe сам присылает первый замер — отдельного синхронного замера не нужно.
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

/**
 * Сцена: турник на стойках и персонаж. Это кнопка с доступным именем — по ней можно
 * кликать и тапать, а пробел обрабатывает контейнер.
 *
 * Механику сцена только показывает: поза считается из состояния игры (figure.ts, scene.ts),
 * мина и усталость — из состояния и темпа (expression.ts). `data-expression`,
 * `data-exhaustion` и `data-blink` открывают то же самое тестам.
 */
export function BarScene({
  ref,
  game,
  now,
  reducedMotion,
  roundOver,
  blinking,
  onPointerDown,
}: BarSceneProps) {
  const size = useElementSize(ref);
  const layout = sceneLayout(size.width, size.height);
  /** Префикс идентификаторов clipPath: уникален на странице, даже если сцен несколько. */
  const clipPrefix = `game-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const lift = figureLift(game, now, reducedMotion);
  const fall = fallProgress(game, now);
  const pose = fallingPose(lift, fall);
  const transform = fallTransform(layout, pose, fall);

  const expression = expressionFor(game, now, roundOver?.isNewBest === true);
  const exhaustion = exhaustionFor(game);
  const blink = blinking && expression === "idle";
  const tremble = !reducedMotion && game.phase === "hanging" && exhaustion >= FATIGUE.tremble;
  const starsAt =
    game.phase === "fallen" ? landedPoint(pose.head, transform, layout.scale) : null;

  const showHint = game.phase === "hanging" && game.reps === 0 && game.grip === STARTING_GRIP;
  const stumbling = game.stumbledThisRep && game.phase !== "hanging" && game.phase !== "fallen";

  return (
    <button
      ref={ref}
      type="button"
      className={styles.scene}
      data-testid="game-scene"
      data-phase={game.phase}
      data-expression={expression}
      data-exhaustion={exhaustion.toFixed(2)}
      data-blink={blink ? "true" : "false"}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      aria-label={messages["game.scene.label"]}
      aria-disabled={roundOver !== null}
      onPointerDown={onPointerDown}
    >
      <svg
        className={styles.svg}
        viewBox={`0 0 ${px(layout.width)} ${px(layout.height)}`}
        aria-hidden="true"
        focusable="false"
        data-testid="game-canvas"
      >
        <rect
          className={styles.groundFill}
          x={0}
          y={px(layout.groundY)}
          width={px(layout.width)}
          height={px(layout.height - layout.groundY)}
        />
        <line
          className={styles.ground}
          x1={0}
          y1={px(layout.groundY)}
          x2={px(layout.width)}
          y2={px(layout.groundY)}
        />
        <line
          className={styles.post}
          x1={px(layout.postLeftX)}
          y1={px(layout.groundY)}
          x2={px(layout.postLeftX)}
          y2={px(layout.barY)}
        />
        <line
          className={styles.post}
          x1={px(layout.postRightX)}
          y1={px(layout.groundY)}
          x2={px(layout.postRightX)}
          y2={px(layout.barY)}
        />
        <line
          className={styles.bar}
          data-testid="game-bar"
          x1={px(layout.postLeftX)}
          y1={px(layout.barY)}
          x2={px(layout.postRightX)}
          y2={px(layout.barY)}
        />

        <g transform={`translate(${px(layout.centerX)} ${px(layout.barY)}) scale(${px(layout.scale)})`}>
          {/* key меняется на каждом сбое — так анимация встряски запускается заново. */}
          <g
            key={stumbling ? STARTING_GRIP - game.grip : "steady"}
            className={stumbling ? styles.figureShake : undefined}
          >
            <g
              data-testid="game-figure"
              data-lift={px(lift.body)}
              transform={`translate(${px(transform.dx / layout.scale)} ${px(transform.dy / layout.scale)}) rotate(${px(transform.rotation)} 0 ${px(transform.pivotY)})`}
            >
              <CharacterFigure
                pose={pose}
                expression={expression}
                exhaustion={exhaustion}
                blink={blink}
                tremble={tremble}
                look={LOOK}
                clipPrefix={clipPrefix}
              />
            </g>
          </g>

          {starsAt !== null && (
            <g transform={`translate(${px(starsAt.x)} ${px(starsAt.y)})`}>
              <g className={styles.stars} data-testid="game-stars">
                {STARS.map(([dx, above, radius], index) => (
                  <path
                    key={index}
                    d={starPath(dx, -FIGURE.headRx - above, radius)}
                    fill={INK.star}
                    stroke={INK.outline}
                    strokeWidth={1.4}
                    strokeLinejoin="round"
                  />
                ))}
              </g>
            </g>
          )}
        </g>
      </svg>

      {showHint && (
        <span className={styles.hint} data-testid="game-hint">
          {messages["game.hint.start"]}
        </span>
      )}
      {stumbling && (
        <span className={styles.stumble} data-testid="game-stumble" aria-hidden="true">
          {messages["game.stumble.text"]}
        </span>
      )}
    </button>
  );
}

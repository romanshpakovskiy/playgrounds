/**
 * Раскладка сцены в пикселях: где стоят стойки, перекладина и земля и как падает фигурка.
 *
 * Как и figure.ts, это чистые функции: сцена измеряет свой контейнер и передаёт
 * размер сюда, поэтому один и тот же код рисует и серверный HTML, и экран любого размера.
 */
import { cycleProgress, pullUpCurve, type GameState } from "./engine";
import { FIGURE, FIGURE_EXTENT, figurePose, type FigurePose } from "./figure";
import { clamp01 } from "./math";

export type SceneLayout = Readonly<{
  width: number;
  height: number;
  /** Центр по горизонтали: под ним висит фигурка. */
  centerX: number;
  /** Уровень земли. */
  groundY: number;
  /** Уровень перекладины. */
  barY: number;
  postLeftX: number;
  postRightX: number;
  /** Пикселей на юнит фигурки. */
  scale: number;
}>;

export type FallTransform = Readonly<{
  /** Горизонтальный сдвиг фигурки, px. */
  dx: number;
  /** Падение вниз, px. */
  dy: number;
  /** Поворот вокруг таза, градусы по часовой. */
  rotation: number;
  /** Таз в юнитах фигурки: вокруг него идёт поворот. */
  pivotY: number;
}>;

/** Размер сцены до первого замера: им рисуется серверный HTML. */
export const DEFAULT_SCENE_SIZE: Readonly<{ width: number; height: number }> = {
  width: 480,
  height: 360,
};

/** Поворот фигурки за время падения: четверть оборота. */
export const FALL_ROTATION = 90;

/**
 * Толщина лежащего персонажа — его голова, самая широкая часть вдоль оси тела.
 * Отпустив перекладину, он сводит руки к оси тела (grip у figurePose), поэтому кисти
 * остаются в кадре, а стопы лежат по земле.
 */
export const LYING_THICKNESS = FIGURE.headRx + FIGURE.outline / 2;

/** На какую долю цикла ноги отстают от корпуса в середине движения. */
const LEG_LAG = 0.12;

/**
 * Запас по краям лежащего персонажа, в юнитах сверх обводки. В конце падения, пока
 * тело идёт по диагонали, носок кроссовка и кисть расходятся шире, чем в висе и лёжа.
 */
const LYING_MARGIN = 6;

/** Что рисуется выше головы на вершине — вихор и капли пота, в юнитах. */
const HEADROOM = 24;

/** Отступы сцены по краям, px. */
const SIDE_PADDING = 12;
/** Отступ над вихором и каплями пота, px. */
const TOP_PADDING = 8;
const MIN_POST_PADDING = 8;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const size = (value: number): number => (Number.isFinite(value) ? Math.max(value, 0) : 0);
/**
 * Полоса земли под линией земли, px: 10% высоты. В середине падения носок кроссовка
 * уходит ниже неё дальше, чем лежащий персонаж, и должен остаться в кадре.
 */
const groundBand = (sceneHeight: number): number => clamp(sceneHeight * 0.1, 14, sceneHeight * 0.2);

/**
 * Раскладка по размеру контейнера.
 *
 * Фигурка масштабируется под высоту (вис не касается земли, вершина и пот над головой
 * не уходят за верх), а на узких сценах — ещё и под ширину, чтобы упавший персонаж
 * поместился лёжа. Стойки расставляются по ширине, но не ближе локтей.
 */
export function sceneLayout(width: number, height: number): SceneLayout {
  const sceneWidth = size(width);
  const sceneHeight = size(height);
  const centerX = sceneWidth / 2;

  const groundY = sceneHeight - groundBand(sceneHeight);
  const topPadding = Math.min(TOP_PADDING, sceneHeight * 0.2);
  const footClearance = Math.min(clamp(sceneHeight * 0.05, 14, 32), sceneHeight * 0.1);

  const standing = FIGURE_EXTENT.aboveBar + HEADROOM + FIGURE_EXTENT.belowBar;
  const lying = FIGURE_EXTENT.lyingLength / 2 + FIGURE.outline / 2 + LYING_MARGIN;
  const byHeight = (groundY - footClearance - topPadding) / standing;
  const byWidth = (sceneWidth - 2 * SIDE_PADDING) / (2 * lying);
  const scale = Math.max(0.1, Math.min(byHeight, byWidth));

  const barY = groundY - footClearance - FIGURE_EXTENT.belowBar * scale;

  const figureHalfWidth = FIGURE_EXTENT.halfWidth * scale;
  const postOffset = clamp(
    Math.min(centerX * 0.8, 260),
    figureHalfWidth + 4,
    Math.max(centerX - MIN_POST_PADDING, 0),
  );

  return {
    width: sceneWidth,
    height: sceneHeight,
    centerX,
    groundY,
    barY,
    postLeftX: centerX - postOffset,
    postRightX: centerX + postOffset,
    scale,
  };
}

/**
 * Сдвиг и поворот фигурки во время падения.
 *
 * Персонаж падает с ускорением и делает четверть оборота вокруг таза, так что ложится
 * на бок: таз опускается на высоту половины толщины корпуса (LYING_THICKNESS). Таз чуть
 * смещается к ногам, потому что голова с вытянутыми руками от него дальше, чем стопы.
 *
 * Смещение идёт равномерно, а спуск и поворот — с ускорением: диагональная фигура шире
 * лежачей, и к концу падения таз уже должен отвести её от края сцены.
 */
export function fallTransform(
  layout: SceneLayout,
  pose: FigurePose,
  progress: number,
): FallTransform {
  const fall = clamp01(progress) ** 2;
  const slide = clamp01(progress);

  const pivotY = pose.hip[0].y;
  const landingY = layout.groundY - LYING_THICKNESS * layout.scale;
  const restY = layout.barY + pivotY * layout.scale;
  const recentre =
    ((FIGURE_EXTENT.lyingToFeet - FIGURE_EXTENT.lyingToHead) / 2) * layout.scale;

  return {
    // `|| 0` убирает отрицательный ноль, чтобы начало падения было честным нулём.
    dx: recentre * slide || 0,
    dy: (landingY - restY) * fall || 0,
    rotation: FALL_ROTATION * fall || 0,
    pivotY,
  };
}

export type FigureLift = Readonly<{
  /** Корпус: 0 — вис, 1 — подбородок над перекладиной. */
  body: number;
  /** Ноги: та же шкала, но с вторичным отставанием. */
  legs: number;
}>;

/**
 * Высота корпуса и ног в момент `now`.
 *
 * Ноги — вторичное движение: отстают от корпуса, когда он рвётся вверх, и остаются
 * поджатыми, когда он уже идёт вниз. Отставание нарастает к середине цикла и сходит
 * к нулю на его краях, поэтому в висе нет скачка. При prefers-reduced-motion
 * вторичного движения нет: ноги движутся вместе с корпусом.
 */
export function figureLift(state: GameState, now: number, reducedMotion: boolean): FigureLift {
  const cycle = cycleProgress(state, now);
  const body = pullUpCurve(cycle);
  const lag = reducedMotion ? 0 : LEG_LAG * Math.sin(Math.PI * cycle);
  return { body, legs: pullUpCurve(cycle - lag) };
}

/**
 * Поза в падении. Потеряв хват, персонаж повисает на прямых руках и сводит их к оси
 * тела — так он ложится на землю, и кисти остаются в кадре.
 *
 * @param lift Высота, на которой его застал срыв.
 * @param fall Доля падения 0…1.
 */
export function fallingPose(lift: FigureLift, fall: number): FigurePose {
  const share = clamp01(fall);
  return figurePose(
    lift.body * (1 - share),
    lift.legs * (1 - share),
    FIGURE.handX + (FIGURE.shoulderX - FIGURE.handX) * share,
  );
}

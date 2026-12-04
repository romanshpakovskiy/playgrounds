/**
 * Скелет мальчика: чистая функция высоты → координаты.
 *
 * Система координат: перекладина — ось x (y = 0), y растёт вниз, единицы — «юниты
 * фигурки». Сцена масштабирует и сдвигает результат (см. scene.ts).
 */
import { clamp01 } from "./math";

export type Point = Readonly<{ x: number; y: number }>;

/** Пара точек: [левая, правая]. */
export type Limb = readonly [Point, Point];

export type FigurePose = Readonly<{
  /** Центр головы. */
  head: Point;
  shoulder: Limb;
  elbow: Limb;
  hand: Limb;
  hip: Limb;
  knee: Limb;
  foot: Limb;
}>;

/**
 * Пропорции мальчика в его юнитах: большая голова на тонком теле. Руки длинные — иначе
 * голова в висе не помещается под перекладиной.
 */
export const FIGURE = {
  /** Кисти на перекладине: половина ширины хвата. Чуть шире головы, чтобы не закрывать уши. */
  handX: 26,
  /** Половина ширины плеч. */
  shoulderX: 11,
  /** Половина ширины таза. */
  hipX: 9,
  upperArm: 21.5,
  forearm: 21.5,
  torso: 24,
  thigh: 15,
  shin: 14,
  /** Видимая шея от подбородка до линии плеч. */
  neck: 2,
  headRx: 21,
  headRy: 20,
  /** Насколько подбородок выше перекладины на вершине. */
  chinClearance: 4,
  /** Толщина руки без обводки. */
  arm: 6.6,
  /** Толщина штанины без обводки. */
  leg: 8,
  /** Толщина обводки контура. */
  outline: 2,
  /** Радиус кисти. */
  handR: 4.6,
  /** Насколько волосы поднимаются над черепом. */
  hair: 14,
} as const;

const DEG = Math.PI / 180;

const ARM_LENGTH = FIGURE.upperArm + FIGURE.forearm;
const HANG_SHOULDER_Y = Math.sqrt(
  ARM_LENGTH ** 2 - (FIGURE.handX - FIGURE.shoulderX) ** 2,
);
const TOP_SHOULDER_Y = FIGURE.neck - FIGURE.chinClearance;

/** Ноги в висе чуть разведены; при подъёме колени уходят наружу «лягушкой», а стопы — под тело. */
const LEG_ANGLE = 3 * DEG;
const TUCK_THIGH = 34 * DEG;
const TUCK_SHIN = 56 * DEG;
const LEG_DROP = (FIGURE.thigh + FIGURE.shin) * Math.cos(LEG_ANGLE);

/** Смещение таза в сторону на единицу отставания ног. */
const LEG_SWAY = 3;

/**
 * На единицу отставания ног от корпуса torso длиннее или короче: на подъёме, когда ноги
 * отстают, тело растягивается; на спуске, когда ноги перегоняют корпус, — сплющивается.
 */
const SPINE_STRETCH = 7;

/** Кроссовок вокруг стопы, в юнитах: носок наружу от неё, подошва ниже. */
export const SNEAKER = { heel: 6.2, toe: 12.2, sole: 4.5 } as const;

/** Лёжа, в сторону головы: до кончиков волос. */
const LYING_TO_HEAD = FIGURE.torso + FIGURE.neck + 2 * FIGURE.headRy + FIGURE.hair;
/** Лёжа, в сторону ног: до подошвы кроссовок. */
const LYING_TO_FEET = LEG_DROP + SNEAKER.sole;

/** Габариты фигурки относительно перекладины, в юнитах. */
export const FIGURE_EXTENT = {
  /** Верх головы на вершине подтягивания. */
  aboveBar: FIGURE.neck + 2 * FIGURE.headRy - TOP_SHOULDER_Y,
  /** Стопы в висе на прямых руках. */
  belowBar: HANG_SHOULDER_Y + FIGURE.torso + LEG_DROP,
  /** Самая широкая точка — локоть в середине движения — вместе с толщиной руки и обводкой. */
  halfWidth: 38,
  lyingToHead: LYING_TO_HEAD,
  lyingToFeet: LYING_TO_FEET,
  /** Длина лежащего персонажа: от подошв до кончиков волос. */
  lyingLength: LYING_TO_HEAD + LYING_TO_FEET,
} as const;

/** Все точки скелета. */
export const posePoints = (pose: FigurePose): readonly Point[] =>
  [pose.head, ...pose.shoulder, ...pose.elbow, ...pose.hand, ...pose.hip, ...pose.knee, ...pose.foot];

/**
 * Двухкостная геометрия руки: локоть на заданном расстоянии от плеча и кисти,
 * согнутый наружу и вниз — выше перекладины локти не поднимаются.
 */
function solveElbow(shoulder: Point, hand: Point, side: 1 | -1): Point {
  const dx = hand.x - shoulder.x;
  const dy = hand.y - shoulder.y;
  const span = Math.hypot(dx, dy) || 1e-9;
  // Плечо и кисть не могут быть дальше суммы костей и ближе разности.
  const reach = Math.min(Math.max(span, Math.abs(FIGURE.upperArm - FIGURE.forearm)), ARM_LENGTH);
  const along = (reach ** 2 + FIGURE.upperArm ** 2 - FIGURE.forearm ** 2) / (2 * reach);
  const bend = Math.sqrt(Math.max(0, FIGURE.upperArm ** 2 - along ** 2));

  const unitX = dx / span;
  const unitY = dy / span;
  // Два перпендикуляра к линии «плечо–кисть»; берём тот, что направлен наружу и вниз.
  let normalX = unitY;
  let normalY = -unitX;
  if (normalX * side + normalY < 0) {
    normalX = -normalX;
    normalY = -normalY;
  }

  return {
    x: shoulder.x + unitX * along + normalX * bend,
    y: shoulder.y + unitY * along + normalY * bend,
  };
}

function solveLeg(hip: Point, tuck: number, side: 1 | -1): { knee: Point; foot: Point } {
  const thighAngle = LEG_ANGLE + TUCK_THIGH * tuck;
  const shinAngle = LEG_ANGLE - TUCK_SHIN * tuck;
  const knee: Point = {
    x: hip.x + side * FIGURE.thigh * Math.sin(thighAngle),
    y: hip.y + FIGURE.thigh * Math.cos(thighAngle),
  };
  return {
    knee,
    foot: {
      x: knee.x + side * FIGURE.shin * Math.sin(shinAngle),
      y: knee.y + FIGURE.shin * Math.cos(shinAngle),
    },
  };
}

/**
 * Поза мальчика.
 *
 * @param lift Высота корпуса: 0 — вис на прямых руках, 1 — подбородок над перекладиной.
 * @param legsLift Высота, до которой «доехали» ноги. Если меньше `lift`, ноги отстают
 *   от корпуса (вторичное движение): чуть распрямлены, таз смещён в сторону, а тело
 *   растянуто; если больше — тело сплющено.
 * @param grip Половина ширины хвата — где стоят кисти. По умолчанию они на перекладине;
 *   уже — когда персонаж её отпустил и сводит руки к оси тела.
 */
export function figurePose(
  lift: number,
  legsLift: number = lift,
  grip: number = FIGURE.handX,
): FigurePose {
  const body = clamp01(lift);
  const legs = clamp01(legsLift);
  const reach = Number.isFinite(grip) ? Math.max(0, grip) : FIGURE.handX;
  const shoulderY = HANG_SHOULDER_Y + (TOP_SHOULDER_Y - HANG_SHOULDER_Y) * body;

  const shoulder: Limb = [
    { x: -FIGURE.shoulderX, y: shoulderY },
    { x: FIGURE.shoulderX, y: shoulderY },
  ];
  const hand: Limb = [
    { x: -reach, y: 0 },
    { x: reach, y: 0 },
  ];

  const hipY = shoulderY + FIGURE.torso + (body - legs) * SPINE_STRETCH;
  const sway = (legs - body) * LEG_SWAY;
  const hip: Limb = [
    { x: sway - FIGURE.hipX, y: hipY },
    { x: sway + FIGURE.hipX, y: hipY },
  ];
  const left = solveLeg(hip[0], legs, -1);
  const right = solveLeg(hip[1], legs, 1);

  return {
    head: { x: 0, y: shoulderY - FIGURE.neck - FIGURE.headRy },
    shoulder,
    elbow: [solveElbow(shoulder[0], hand[0], -1), solveElbow(shoulder[1], hand[1], 1)],
    hand,
    hip,
    knee: [left.knee, right.knee],
    foot: [left.foot, right.foot],
  };
}

/** Длина корпуса в этой позе — от плеч до таза. */
export const torsoLength = (pose: FigurePose): number => pose.hip[0].y - pose.shoulder[0].y;

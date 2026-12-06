/**
 * Эскиз персонажа «Кругляш» для игры «Подтягивания» (TASK-26).
 *
 * Рисует лист персонажа — статичный SVG со всеми состояниями — и сохраняет его картинками
 * в светлой и тёмной теме. Запуск из корня проекта:
 *
 *   pnpm exec tsx docs/design/character/sketch.mts
 *
 * Это эскиз на утверждение, а не код игры. Геометрия повторяет скелет фигурки из
 * apps/web/app/game/figure.ts (кисти на перекладине, локти и колени через двухкостную
 * геометрию), но с пропорциями «Кругляша». Система координат та же: перекладина — ось x
 * (y = 0), y растёт вниз, единицы — «юниты фигурки».
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type Point = Readonly<{ x: number; y: number }>;
/** Пара точек: [левая, правая]. */
type Pair = readonly [Point, Point];
type Side = 0 | 1;

/** Выражение лица — по состоянию игры. */
export type Expression =
  | "idle"
  | "effort"
  | "top"
  | "stumble"
  | "falling"
  | "fallen"
  | "record";

/**
 * Пропорции «Кругляша» в юнитах фигурки: большая голова, короткое тело и ноги.
 * Руки длинные — иначе голова в висе не помещается под перекладину.
 */
export const P = {
  headR: 20,
  /** От подбородка до линии плеч. */
  neck: 4,
  /** Половина ширины хвата: кисти не должны закрывать голову в висе. */
  handX: 29,
  /** Половина ширины плеч. */
  shoulderX: 14,
  /** Половина ширины таза. */
  hipX: 8.5,
  upperArm: 26,
  forearm: 28,
  torso: 25,
  thigh: 13,
  shin: 12,
  /** Насколько подбородок выше перекладины на вершине. */
  chinClearance: 6,
  /** Толщина рук и ног. */
  limb: 8.6,
} as const;

/** Цвета персонажа одинаковы в обеих темах: он должен оставаться узнаваемым. */
const C = {
  outline: "#3B2B23",
  skin: "#F8C9A0",
  shirt: "#FF8A3D",
  shirtShade: "#EE6A1E",
  shorts: "#3D6FD6",
  shoe: "#FFFFFF",
  accent: "#E8474F",
  hair: "#5B3A29",
  eyeWhite: "#FFFFFF",
  pupil: "#2A1C16",
  mouth: "#7A2E2E",
  tongue: "#F27A8C",
  cheek: "#FF7B7B",
  sweat: "#9BDCFF",
  sweatLine: "#3FA9E8",
  star: "#FFD84D",
} as const;

const THEMES = {
  light: {
    bg: "#F3F5F8",
    panelTop: "#D9ECFF",
    panelBottom: "#F5FAFF",
    ground: "#D3D8DF",
    frame: "#8A9099",
    ink: "#1E2430",
    muted: "#5A6473",
  },
  dark: {
    bg: "#12171F",
    panelTop: "#22324A",
    panelBottom: "#161E2B",
    ground: "#26303F",
    frame: "#93A0B3",
    ink: "#EDF1F7",
    muted: "#9AA7B8",
  },
} as const;
type Theme = keyof typeof THEMES;

const DEG = Math.PI / 180;
const ARM = P.upperArm + P.forearm;
/** Кисти шире плеч, поэтому в висе плечи стоят строго под ними. */
const HANG_SHOULDER_Y = Math.sqrt(ARM ** 2 - (P.handX - P.shoulderX) ** 2);
const TOP_SHOULDER_Y = P.neck - P.chinClearance;
const HANG_HIP_Y = HANG_SHOULDER_Y + P.torso;

/** Ноги в висе чуть разведены; при подъёме колени уходят наружу, а стопы — под тело. */
const LEG_ANGLE = 4 * DEG;
const TUCK_THIGH = 34 * DEG;
const TUCK_SHIN = 34 * DEG;

/** Сцена: земля и стойки. */
const GROUND_Y = 122;
const POST_X = 62;
/** Область сцены в юнитах: над перекладиной хватает места голове на вершине. */
const VIEW = "-80 -58 160 190";

const SIDES = [0, 1] as const;

const f = (value: number): string => String(Math.round(value * 100) / 100);
const point = (p: Point): string => `${f(p.x)} ${f(p.y)}`;

type Pose = Readonly<{
  head: Point;
  shoulder: Pair;
  elbow: Pair;
  hand: Pair;
  hip: Pair;
  knee: Pair;
  foot: Pair;
}>;

/** Двухкостная геометрия руки: локоть на заданном расстоянии от плеча и кисти, согнут наружу. */
function solveElbow(shoulder: Point, hand: Point, side: 1 | -1): Point {
  const dx = hand.x - shoulder.x;
  const dy = hand.y - shoulder.y;
  const span = Math.hypot(dx, dy) || 1e-9;
  const reach = Math.min(Math.max(span, Math.abs(P.upperArm - P.forearm)), ARM);
  const along = (reach ** 2 + P.upperArm ** 2 - P.forearm ** 2) / (2 * reach);
  const bend = Math.sqrt(Math.max(0, P.upperArm ** 2 - along ** 2));
  const unitX = dx / span;
  const unitY = dy / span;
  let normalX = unitY;
  let normalY = -unitX;
  if (normalX * side < 0) {
    normalX = -normalX;
    normalY = -normalY;
  }
  return {
    x: shoulder.x + unitX * along + normalX * bend,
    y: shoulder.y + unitY * along + normalY * bend,
  };
}

function solveLeg(hip: Point, tuck: number, side: 1 | -1): { knee: Point; foot: Point } {
  const knee: Point = {
    x: hip.x + side * P.thigh * Math.sin(LEG_ANGLE + TUCK_THIGH * tuck),
    y: hip.y + P.thigh * Math.cos(LEG_ANGLE + TUCK_THIGH * tuck),
  };
  return {
    knee,
    foot: {
      x: knee.x + side * P.shin * Math.sin(LEG_ANGLE - TUCK_SHIN * tuck),
      y: knee.y + P.shin * Math.cos(LEG_ANGLE - TUCK_SHIN * tuck),
    },
  };
}

/**
 * Поза персонажа.
 *
 * @param lift Высота корпуса: 0 — вис на прямых руках, 1 — подбородок над перекладиной.
 * @param legsLift Высота, до которой «доехали» ноги; меньше `lift` — ноги отстают от корпуса.
 */
function pose(lift: number, legsLift = lift): Pose {
  const clamp = (value: number): number => Math.min(Math.max(value, 0), 1);
  const body = clamp(lift);
  const legs = clamp(legsLift);
  const shoulderY = HANG_SHOULDER_Y + (TOP_SHOULDER_Y - HANG_SHOULDER_Y) * body;
  const shoulder: Pair = [
    { x: -P.shoulderX, y: shoulderY },
    { x: P.shoulderX, y: shoulderY },
  ];
  const hand: Pair = [
    { x: -P.handX, y: 0 },
    { x: P.handX, y: 0 },
  ];
  // Когда ноги отстают, таз чуть уходит в сторону — так движение читается живее.
  const sway = (legs - body) * 6;
  const hip: Pair = [
    { x: sway - P.hipX, y: shoulderY + P.torso },
    { x: sway + P.hipX, y: shoulderY + P.torso },
  ];
  const left = solveLeg(hip[0], legs, -1);
  const right = solveLeg(hip[1], legs, 1);
  return {
    head: { x: sway / 2, y: shoulderY - P.neck - P.headR },
    shoulder,
    elbow: [solveElbow(shoulder[0], hand[0], -1), solveElbow(shoulder[1], hand[1], 1)],
    hand,
    hip,
    knee: [left.knee, right.knee],
    foot: [left.foot, right.foot],
  };
}

/* ---------- Примитивы ---------- */

const stroke = (d: string, width: number, color: string = C.outline): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(width)}" stroke-linecap="round" stroke-linejoin="round"/>`;

const pathD = (...points: readonly Point[]): string =>
  points.map((p, index) => `${index === 0 ? "M" : "L"}${point(p)}`).join("");

/** Толстая конечность: тёмный контур пошире, поверх — цвет. */
function limb(points: readonly Point[], color: string): string {
  const d = pathD(...points);
  return stroke(d, P.limb + 4.4) + stroke(d, P.limb, color);
}

const dot = (center: Point, r: number, fill: string): string =>
  `<circle cx="${f(center.x)}" cy="${f(center.y)}" r="${f(r)}" fill="${fill}" stroke="${C.outline}" stroke-width="2.2"/>`;

const star = (cx: number, cy: number, r: number): string => {
  const vertices = Array.from({ length: 10 }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 === 0 ? r : r * 0.46;
    return `${f(cx + Math.cos(angle) * radius)} ${f(cy + Math.sin(angle) * radius)}`;
  });
  return `<path d="M${vertices.join("L")}Z" fill="${C.star}" stroke="${C.outline}" stroke-width="1.4" stroke-linejoin="round"/>`;
};

const drop = (x: number, y: number, scale = 1, tilt = 0): string =>
  `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(tilt)}) scale(${f(scale)})" d="M0 -4.2C2.3 -1.3 3.2 0.5 3.2 2.2A3.2 3.2 0 1 1 -3.2 2.2C-3.2 0.5 -2.3 -1.3 0 -4.2Z" fill="${C.sweat}" stroke="${C.sweatLine}" stroke-width="1.3" stroke-linejoin="round"/>`;

/* ---------- Мордочка ---------- */

type EyeOptions = Readonly<{
  rx: number;
  ry: number;
  pupil: number;
  lookX: number;
  lookY: number;
  sparkle?: boolean;
}>;

/** Открытый глаз: белок, зрачок и один-два блика. */
function eye(side: 1 | -1, options: EyeOptions): string {
  const cx = side * 8;
  const cy = 2;
  const px = cx + options.lookX;
  const py = cy + options.lookY;
  return (
    `<ellipse cx="${f(cx)}" cy="${cy}" rx="${f(options.rx)}" ry="${f(options.ry)}" fill="${C.eyeWhite}" stroke="${C.outline}" stroke-width="1.6"/>` +
    `<circle cx="${f(px)}" cy="${f(py)}" r="${f(options.pupil)}" fill="${C.pupil}"/>` +
    `<circle cx="${f(px - options.pupil * 0.35)}" cy="${f(py - options.pupil * 0.4)}" r="${f(options.pupil * 0.36)}" fill="${C.eyeWhite}"/>` +
    (options.sparkle
      ? `<circle cx="${f(px + options.pupil * 0.5)}" cy="${f(py + options.pupil * 0.45)}" r="${f(options.pupil * 0.2)}" fill="${C.eyeWhite}"/>`
      : "")
  );
}

/** Зеркалит путь относительно вертикальной оси лица: меняет знак только у координат x. */
function mirrorX(d: string): string {
  return d.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (_match, x: string, y: string) => `${f(-Number(x))} ${y}`);
}

/** Пара зеркальных линий: брови, закрытые глаза. `d` задаёт левую. */
function pair(d: string, width: number): string {
  return stroke(d, width) + stroke(mirrorX(d), width);
}

/** Брови: наружный и внутренний концы левой брови (x — со знаком минус); правая — зеркальна. */
function brows(outerX: number, outerY: number, innerX: number, innerY: number): string {
  return pair(`M${f(outerX)} ${f(outerY)}L${f(-Math.abs(innerX))} ${f(innerY)}`, 2.5);
}

/** Улыбка. */
const smile = (width = 2.4, depth = 4.6, y = 13): string =>
  stroke(`M-5 ${y}Q0 ${f(y + depth)} 5 ${y}`, width);

/** Мордочка в координатах головы (центр головы — начало отсчёта). */
function face(expression: Expression, exhaustion: number): string {
  const parts: string[] = [];

  switch (expression) {
    case "idle":
      parts.push(eye(-1, { rx: 5.1, ry: 5.9, pupil: 2.8, lookX: 0, lookY: -0.9 }));
      parts.push(eye(1, { rx: 5.1, ry: 5.9, pupil: 2.8, lookX: 0, lookY: -0.9 }));
      parts.push(brows(-13, -6.2, 4.2, -6.8));
      if (exhaustion >= 0.75) {
        // Запыхался: улыбка и высунутый язык.
        parts.push(smile());
        parts.push(`<ellipse cx="0" cy="17.6" rx="3.1" ry="3.3" fill="${C.tongue}" stroke="${C.outline}" stroke-width="1.5"/>`);
      } else if (exhaustion >= 0.35) {
        // Дышит ртом.
        parts.push(`<ellipse cx="0" cy="14.6" rx="2.7" ry="2.2" fill="${C.mouth}" stroke="${C.outline}" stroke-width="1.5"/>`);
      } else {
        parts.push(smile());
      }
      break;
    case "effort":
      // Зажмуренные глаза «>_<» и стиснутые зубы.
      parts.push(pair("M-12 -1L-4.2 2.4L-12 5.8", 2.5));
      parts.push(brows(-13, -8, 3.8, -4.2));
      parts.push(`<rect x="-6" y="10.6" width="12" height="5.6" rx="2.1" fill="${C.eyeWhite}" stroke="${C.outline}" stroke-width="1.7"/>`);
      parts.push(stroke("M-2 11L-2 15.8", 1.1), stroke("M2 11L2 15.8", 1.1));
      break;
    case "top":
      parts.push(eye(-1, { rx: 5.6, ry: 6.6, pupil: 3.3, lookX: 0, lookY: -1, sparkle: true }));
      parts.push(eye(1, { rx: 5.6, ry: 6.6, pupil: 3.3, lookX: 0, lookY: -1, sparkle: true }));
      parts.push(brows(-13, -9.2, 4.4, -9.8));
      parts.push(
        `<path d="M-7.5 9.6Q0 11.6 7.5 9.6Q7 19 0 19Q-7 19 -7.5 9.6Z" fill="${C.mouth}" stroke="${C.outline}" stroke-width="1.7" stroke-linejoin="round"/>`,
        `<path d="M-6 10.5Q0 12.2 6 10.5L4.9 13.4Q0 14.4 -4.9 13.4Z" fill="${C.eyeWhite}"/>`,
      );
      if (exhaustion >= 0.4) {
        parts.push(`<ellipse cx="0" cy="17.3" rx="3.9" ry="2.8" fill="${C.tongue}" stroke="${C.outline}" stroke-width="1.5"/>`);
      }
      break;
    case "stumble":
      parts.push(eye(-1, { rx: 5.8, ry: 7.2, pupil: 1.8, lookX: 0.9, lookY: 0.5 }));
      parts.push(eye(1, { rx: 5.8, ry: 7.2, pupil: 1.8, lookX: -0.9, lookY: 0.5 }));
      parts.push(brows(-13, -7.4, 4.4, -10.2));
      parts.push(`<ellipse cx="0" cy="14.4" rx="3" ry="3.9" fill="${C.mouth}" stroke="${C.outline}" stroke-width="1.7"/>`);
      break;
    case "falling":
      parts.push(eye(-1, { rx: 5.8, ry: 7.4, pupil: 1.7, lookX: 0, lookY: 1.3 }));
      parts.push(eye(1, { rx: 5.8, ry: 7.4, pupil: 1.7, lookX: 0, lookY: 1.3 }));
      parts.push(brows(-13, -10.2, 4.4, -10.8));
      parts.push(`<ellipse cx="0" cy="14.8" rx="5.4" ry="6.6" fill="${C.mouth}" stroke="${C.outline}" stroke-width="1.7"/>`);
      parts.push(`<path d="M-4.5 9.8Q0 11 4.5 9.8L3.9 12.4Q0 13.3 -3.9 12.4Z" fill="${C.eyeWhite}"/>`);
      parts.push(`<ellipse cx="0" cy="18.8" rx="3" ry="2" fill="${C.tongue}"/>`);
      break;
    case "fallen":
      // Глазки крестиком и волнистый рот.
      parts.push(pair("M-11.4 -1L-4.6 5.8", 2.5), pair("M-4.6 -1L-11.4 5.8", 2.5));
      parts.push(brows(-13, -5, 4.4, -7));
      parts.push(stroke("M-5.8 13.4Q-2.9 11 0 13.4Q2.9 15.8 5.8 13.4", 2.2));
      break;
    case "record":
      // Счастливые глаза дугами и широкая улыбка.
      parts.push(pair("M-12 4Q-8.1 -2.6 -4.2 4", 2.5));
      parts.push(brows(-13, -8, 4.4, -10.2));
      parts.push(stroke("M-7 11.4Q0 18.6 7 11.4", 2.5));
      break;
  }

  // Щёки: краснеют с усталостью и усилием.
  const effort = expression === "effort" || expression === "top" ? 0.4 : 0;
  const cheekAlpha = Math.min(0.9, 0.22 + 0.6 * exhaustion + effort);
  parts.push(
    `<circle cx="-13.4" cy="9.4" r="3.9" fill="${C.cheek}" opacity="${f(cheekAlpha)}"/>`,
    `<circle cx="13.4" cy="9.4" r="3.9" fill="${C.cheek}" opacity="${f(cheekAlpha)}"/>`,
  );

  // Пот: чем тяжелее, тем больше капель. Капли не налезают на лицо — стоят за краем головы.
  const flying = expression === "stumble" || expression === "falling";
  const drops = flying ? 3 : exhaustion >= 0.75 ? 3 : exhaustion >= 0.35 ? 1 : 0;
  const spots: readonly [number, number, number][] = [
    [-26, -15, -32],
    [27, -12, 30],
    [9, -34, 8],
  ];
  for (let index = 0; index < drops; index += 1) {
    const [x, y, tilt] = spots[index];
    parts.push(drop(x, y, flying ? 1.2 : 1, tilt));
  }

  return parts.join("");
}

let clipCounter = 0;

/** Голова с причёской, повязкой и мордочкой. */
function head(center: Point, expression: Expression, exhaustion: number): string {
  const clipId = `kruglyash-head-${clipCounter}`;
  clipCounter += 1;
  const r = P.headR;
  // Повязка — на лбу, выше бровей; волосы — над повязкой.
  const bandTop = -r * 0.76;
  const bandHeight = r * 0.3;
  return (
    `<g transform="translate(${point(center)})">` +
    `<circle r="${r}" fill="${C.skin}" stroke="${C.outline}" stroke-width="2.2"/>` +
    `<clipPath id="${clipId}"><circle r="${r}"/></clipPath>` +
    `<g clip-path="url(#${clipId})">` +
    `<rect x="${-r}" y="${f(-r - 1)}" width="${2 * r}" height="${f(bandTop - (-r - 1) + 1)}" fill="${C.hair}"/>` +
    `<rect x="${-r}" y="${f(bandTop)}" width="${2 * r}" height="${f(bandHeight)}" rx="${f(bandHeight / 2)}" fill="${C.accent}" stroke="${C.outline}" stroke-width="1.9"/>` +
    `</g>` +
    // Хохолок над повязкой.
    `<path d="M-3.8 ${f(-r + 1.5)}Q${f(-6.5)} ${f(-r - 5.5)} ${f(2.2)} ${f(-r - 6.8)}Q${f(10)} ${f(-r - 7.8)} ${f(11.5)} ${f(-r - 3)}Q${f(5.5)} ${f(-r - 3.8)} ${f(3.8)} ${f(-r + 1.5)}Z" fill="${C.hair}" stroke="${C.outline}" stroke-width="1.9" stroke-linejoin="round"/>` +
    // Узелок повязки на виске.
    `<path d="M${f(r - 2)} ${f(bandTop + 2.5)}Q${f(r + 4)} ${f(bandTop - 0.5)} ${f(r + 8)} ${f(bandTop + 1)}Q${f(r + 6)} ${f(bandTop + 3)} ${f(r + 3.4)} ${f(bandTop + 3.4)}Q${f(r + 6.4)} ${f(bandTop + 5)} ${f(r + 6.8)} ${f(bandTop + 7.4)}Q${f(r + 2.8)} ${f(bandTop + 6.8)} ${f(r - 0.6)} ${f(bandTop + 4.8)}" fill="${C.accent}" stroke="${C.outline}" stroke-width="1.7" stroke-linejoin="round"/>` +
    face(expression, exhaustion) +
    `</g>`
  );
}

/* ---------- Тело ---------- */

/** Кроссовок: носком наружу, чуть ниже стопы. */
function sneaker(foot: Point, side: 1 | -1): string {
  const s = side;
  return (
    `<g transform="translate(${point({ x: foot.x, y: foot.y + 2 })})">` +
    `<path d="M${f(s * -4.5)} -2.5Q${f(s * -8)} 4.5 ${f(s * -3)} 5.5L${f(s * 11)} 5.5Q${f(s * 15.5)} 5 ${f(s * 14.5)} 1Q${f(s * 13.5)} -2.5 ${f(s * 6)} -2.5Z" fill="${C.shoe}" stroke="${C.outline}" stroke-width="2.2" stroke-linejoin="round"/>` +
    stroke(`M${f(s * -4)} 3.2L${f(s * 12.6)} 3.2`, 1.8, C.accent) +
    `</g>`
  );
}

/** Шорты: пояс по тазу и две короткие штанины вдоль бёдер. */
function shorts(p: Pose): string {
  const half = 7.6;
  const leg = (index: Side) => {
    const hip = p.hip[index];
    const knee = p.knee[index];
    const length = Math.hypot(knee.x - hip.x, knee.y - hip.y) || 1e-9;
    const ux = (knee.x - hip.x) / length;
    const uy = (knee.y - hip.y) / length;
    return {
      centre: { x: hip.x + ux * P.thigh * 0.62, y: hip.y + uy * P.thigh * 0.62 },
      // Нормаль смотрит в сторону −x, пока нога направлена вниз.
      nx: -uy,
      ny: ux,
    };
  };
  const left = leg(0);
  const right = leg(1);
  const crotch = { x: (p.hip[0].x + p.hip[1].x) / 2, y: p.hip[0].y + 8 };
  const contour: readonly Point[] = [
    { x: p.hip[0].x - half, y: p.hip[0].y - 6 },
    { x: p.hip[1].x + half, y: p.hip[1].y - 6 },
    { x: right.centre.x - right.nx * half, y: right.centre.y - right.ny * half },
    { x: right.centre.x + right.nx * (half - 3.4), y: right.centre.y + right.ny * (half - 3.4) },
    crotch,
    { x: left.centre.x - left.nx * (half - 3.4), y: left.centre.y - left.ny * (half - 3.4) },
    { x: left.centre.x + left.nx * half, y: left.centre.y + left.ny * half },
  ];
  return `<path d="${pathD(...contour)}Z" fill="${C.shorts}" stroke="${C.outline}" stroke-width="2.2" stroke-linejoin="round"/>`;
}

/** Майка с животиком: округлая груша от плеч до таза. */
function torso(p: Pose): string {
  const sx = P.shoulderX;
  const hipY = p.hip[0].y;
  const shoulderY = p.shoulder[0].y;
  const sway = (p.hip[0].x + p.hip[1].x) / 2;
  const belly = 9;
  const d = [
    `M${f(-sx)} ${f(shoulderY)}`,
    `C${f(-sx - belly)} ${f(shoulderY + 6)} ${f(sway - P.hipX - belly + 1)} ${f(hipY - 9)} ${f(sway - P.hipX - 3)} ${f(hipY + 1)}`,
    `Q${f(sway)} ${f(hipY + 6.5)} ${f(sway + P.hipX + 3)} ${f(hipY + 1)}`,
    `C${f(sway + P.hipX + belly - 1)} ${f(hipY - 9)} ${f(sx + belly)} ${f(shoulderY + 6)} ${f(sx)} ${f(shoulderY)}`,
    // Вырез майки.
    `Q0 ${f(shoulderY + 9)} ${f(-sx)} ${f(shoulderY)}Z`,
  ].join("");
  // Блик на животе — чтобы фигура не была плоской.
  const shine = `M${f(sway - 6)} ${f(hipY - 5)}Q${f(sway - 3)} ${f(hipY - 8.5)} ${f(sway + 2.5)} ${f(hipY - 7.5)}`;
  return (
    `<path d="${d}" fill="${C.shirt}" stroke="${C.outline}" stroke-width="2.2" stroke-linejoin="round"/>` +
    stroke(shine, 2, "#FFB077")
  );
}

/** Напульсник на предплечье, ближе к кисти. */
function wristband(elbow: Point, hand: Point): string {
  const centre = { x: elbow.x + (hand.x - elbow.x) * 0.8, y: elbow.y + (hand.y - elbow.y) * 0.8 };
  return dot(centre, 5.6, C.accent);
}

/** Дрожание рук на пределе сил: три дуги у плеча с каждой стороны. */
function tremble(shoulder: Pair): string {
  const marks = (side: 1 | -1): string => {
    const base = { x: shoulder[side === 1 ? 1 : 0].x + side * 13.5, y: shoulder[0].y - 1 };
    return [0, 7, 14]
      .map((offset) =>
        stroke(
          `M${f(base.x + side * 2.5)} ${f(base.y + offset)}Q${f(base.x - side * 1.5)} ${f(base.y + offset + 2.5)} ${f(base.x + side * 2.5)} ${f(base.y + offset + 5)}`,
          1.7,
        ),
      )
      .join("");
  };
  return marks(-1) + marks(1);
}

type CharacterState = Readonly<{
  lift?: number;
  legsLift?: number;
  expression: Expression;
  /** Усталость 0…1: растёт с темпом. */
  exhaustion?: number;
  transform?: string;
}>;

/** Персонаж целиком: ноги, кроссовки, шорты, майка, руки, кисти, голова. */
function character(state: CharacterState): string {
  const p = pose(state.lift ?? 0, state.legsLift);
  const exhaustion = state.exhaustion ?? 0;
  const parts: string[] = [];
  for (const index of SIDES) {
    parts.push(limb([p.hip[index], p.knee[index], p.foot[index]], C.skin));
    parts.push(sneaker(p.foot[index], index === 0 ? -1 : 1));
  }
  parts.push(shorts(p), torso(p));
  for (const index of SIDES) {
    parts.push(limb([p.shoulder[index], p.elbow[index], p.hand[index]], C.skin));
    parts.push(wristband(p.elbow[index], p.hand[index]), dot(p.hand[index], 5.8, C.skin));
  }
  parts.push(head(p.head, state.expression, exhaustion));
  if (exhaustion >= 0.85 && state.expression === "idle") {
    parts.push(tremble(p.shoulder));
  }
  const transform = state.transform ? ` transform="${state.transform}"` : "";
  return `<g${transform}>${parts.join("")}</g>`;
}

/* ---------- Сцена и лист ---------- */

/** Турник на стойках: рисуется под персонажем, чтобы кисти легли на перекладину. */
function rig(): string {
  return (
    `<rect x="-80" y="${GROUND_Y}" width="160" height="10" fill="url(#ground-fill)"/>` +
    stroke(`M-80 ${GROUND_Y}L80 ${GROUND_Y}`, 1.4, "var(--frame)") +
    stroke(`M${-POST_X} ${GROUND_Y}L${-POST_X} 0`, 5, "var(--frame)") +
    stroke(`M${POST_X} ${GROUND_Y}L${POST_X} 0`, 5, "var(--frame)") +
    stroke(`M${-POST_X} 0L${POST_X} 0`, 5, "var(--frame)")
  );
}

/**
 * Лежащий персонаж: поворот на 90° вокруг таза. Толщина лежащей фигуры — около 21 юнита,
 * поэтому таз стоит на этой высоте над землёй.
 */
const LYING = `translate(8 ${GROUND_Y - 22}) rotate(-90) translate(0 ${-HANG_HIP_Y})`;
/** Голова лежащего: на 25 юнитов левее таза. */
const LYING_HEAD_X = 8 - (P.neck + P.headR);

type Panel = Readonly<{
  title: string;
  note: string;
  body: string;
}>;

const PANEL_WIDTH = 232;
const PANEL_GAP = 16;
const MARGIN = 32;
const COLUMNS = 6;
const SHEET_WIDTH = COLUMNS * PANEL_WIDTH + (COLUMNS - 1) * PANEL_GAP + MARGIN * 2;
const VIEW_ASPECT = 190 / 160;

/** Мини-сцена с персонажем в том же виде, в каком он будет в игре. */
function scenePanel(title: string, note: string, state: CharacterState, extra = ""): Panel {
  return { title, note, body: `<g>${rig()}${character(state)}${extra}</g>` };
}

/** Состояния игры. */
function statePanels(): Panel[] {
  return [
    scenePanel("Вис", "ждёт клика, моргает", {
      expression: "idle",
      exhaustion: 0.1,
    }),
    scenePanel("Подъём", "глаза зажмурены, зубы стиснуты", {
      lift: 0.5,
      legsLift: 0.2,
      expression: "effort",
      exhaustion: 0.5,
    }),
    scenePanel("Вершина", "ликует над перекладиной", {
      lift: 1,
      expression: "top",
      exhaustion: 0.5,
    }),
    scenePanel("Сбой", "паника: клик не вовремя", {
      lift: 0.35,
      expression: "stumble",
      exhaustion: 0.5,
    }),
    scenePanel("Падение", "сорвался", {
      lift: 0.3,
      legsLift: 0,
      expression: "falling",
      exhaustion: 0.5,
      transform: "rotate(24 0 45) translate(2 26)",
    }),
    scenePanel(
      "На земле",
      "глазки крестиком, звёзды кружатся",
      { expression: "fallen", exhaustion: 0.7, transform: LYING },
      star(LYING_HEAD_X - 6, GROUND_Y - 40, 4.2) +
        star(LYING_HEAD_X + 9, GROUND_Y - 50, 3.3) +
        star(LYING_HEAD_X - 21, GROUND_Y - 52, 3),
    ),
  ];
}

/** Усталость растёт с темпом — и персонажу всё тяжелее. */
function exhaustionPanels(): Panel[] {
  return [
    scenePanel("Свежий", "начало раунда", { expression: "idle", exhaustion: 0.05 }),
    scenePanel("Устал", "дышит ртом, пот", {
      expression: "idle",
      exhaustion: 0.5,
    }),
    scenePanel("На пределе", "язык на плече, руки дрожат", {
      expression: "idle",
      exhaustion: 0.95,
    }),
    scenePanel(
      "Новый рекорд",
      "лежит, но довольный",
      { expression: "record", exhaustion: 0.6, transform: LYING },
      star(LYING_HEAD_X - 6, GROUND_Y - 40, 4.6) +
        star(LYING_HEAD_X + 10, GROUND_Y - 51, 3.5) +
        star(LYING_HEAD_X - 22, GROUND_Y - 53, 3.3) +
        star(LYING_HEAD_X - 28, GROUND_Y - 36, 2.8),
    ),
  ];
}

const EXPRESSIONS: readonly [Expression, string][] = [
  ["idle", "Вис"],
  ["effort", "Подъём"],
  ["top", "Вершина"],
  ["stumble", "Сбой"],
  ["falling", "Падение"],
  ["fallen", "На земле"],
  ["record", "Рекорд"],
];

/** Мордочка крупно: только голова в крупном масштабе. */
function facePanel(expression: Expression, title: string): Panel {
  return { title, note: "", body: head({ x: 0, y: 5 }, expression, 0.6) };
}

function text(x: number, y: number, value: string, size: number, fill: string, weight = 400): string {
  return `<text x="${x}" y="${y}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${value}</text>`;
}

/** Ряд панелей со сценой; возвращает разметку и занимает место по вертикали. */
function sceneRow(panels: readonly Panel[], y: number): { svg: string; height: number } {
  const width = PANEL_WIDTH;
  const height = Math.round(PANEL_WIDTH * VIEW_ASPECT);
  const captionTop = y + 14;
  const sceneTop = captionTop + 30;
  const bottom = sceneTop + height + 22;
  const svg = panels
    .map((panel, index) => {
      const x = MARGIN + index * (width + PANEL_GAP);
      return (
        `<g>` +
        `<rect x="${x}" y="${captionTop}" width="${width}" height="${height + 52}" rx="18" fill="url(#panel-fill)" stroke="var(--frame)" stroke-opacity="0.35"/>` +
        text(x + 14, captionTop + 23, panel.title, 17, "var(--ink)", 700) +
        text(x + 14, bottom - 8, panel.note, 11.5, "var(--muted)") +
        `<svg x="${x}" y="${sceneTop}" width="${width}" height="${height}" viewBox="${VIEW}" overflow="hidden">${panel.body}</svg>` +
        `</g>`
      );
    })
    .join("");
  return { svg, height: bottom - y };
}

function sheet(theme: Theme): string {
  const t = THEMES[theme];
  const states = statePanels();
  const tired = exhaustionPanels();
  const faces = EXPRESSIONS.map(([expression, title]) => facePanel(expression, title));

  let y = 0;
  const parts: string[] = [];
  const header = (title: string, note: string) => {
    parts.push(text(MARGIN, y + 26, title, 20, "var(--ink)", 700));
    parts.push(text(MARGIN, y + 46, note, 13, "var(--muted)"));
    y += 64;
  };
  const sceneBlock = (panels: readonly Panel[]) => {
    const row = sceneRow(panels, y);
    parts.push(row.svg);
    y += row.height + 18;
  };

  parts.push(text(MARGIN, 44, "Кругляш — эскиз персонажа для игры «Подтягивания»", 28, "var(--ink)", 800));
  parts.push(
    text(
      MARGIN,
      70,
      `Лист персонажа · тема: ${theme === "light" ? "светлая" : "тёмная"} · механика игры не меняется, меняется только вид`,
      14,
      "var(--muted)",
    ),
  );
  y = 92;

  header("Состояния", "Как выглядит персонаж в каждый момент игры. У каждого состояния — своё выражение лица.");
  sceneBlock(states);

  header("Усталость и рекорд", "Чем выше темп, тем ему тяжелее: свежий, устал, на пределе.");
  sceneBlock(tired);

  // Масштаб телефона: сцена игры на экране 360 px — примерно 2 пикселя на юнит.
  header("Масштаб телефона", "Такого размера персонаж будет в игре на телефоне (экран 360 px).");
  const phoneScale = 2;
  const phoneWidth = 160 * phoneScale;
  const phoneHeight = 190 * phoneScale;
  const phoneFrame = (index: number, panel: Panel) => {
    const x = MARGIN + index * (phoneWidth + 24 + PANEL_GAP);
    const top = y + 8;
    return (
      `<g>` +
      `<rect x="${x}" y="${top}" width="${phoneWidth + 24}" height="${phoneHeight + 62}" rx="30" fill="${t.bg}" stroke="var(--frame)" stroke-width="2"/>` +
      `<rect x="${x + (phoneWidth + 24) / 2 - 36}" y="${top + 9}" width="72" height="12" rx="6" fill="var(--frame)" fill-opacity="0.5"/>` +
      `<svg x="${x + 12}" y="${top + 30}" width="${phoneWidth}" height="${phoneHeight}" viewBox="${VIEW}" overflow="hidden">${panel.body}</svg>` +
      text(x + 12, top + phoneHeight + 52, panel.title, 13, "var(--ink)", 700) +
      `</g>`
    );
  };
  parts.push(phoneFrame(0, states[0]), phoneFrame(1, states[2]), phoneFrame(2, states[3]));
  y += phoneHeight + 62 + 16 + 18;

  header("Мордочка крупно", "Выражения лица по состояниям.");
  const faceSize = PANEL_WIDTH - 42;
  const faceBox = faceSize + 40;
  parts.push(
    faces
      .map((panel, index) => {
        const x = MARGIN + index * (faceSize + 14);
        const top = y + 10;
        return (
          `<g>` +
          `<rect x="${x}" y="${top}" width="${faceSize}" height="${faceBox}" rx="18" fill="url(#panel-fill)" stroke="var(--frame)" stroke-opacity="0.35"/>` +
          `<svg x="${x}" y="${top}" width="${faceSize}" height="${faceSize}" viewBox="-30 -36 60 60" overflow="hidden">${panel.body}</svg>` +
          `<text x="${x + faceSize / 2}" y="${top + faceSize + 26}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="700" fill="var(--ink)">${panel.title}</text>` +
          `</g>`
        );
      })
      .join(""),
  );
  y += faceBox + 10 + 14;

  const defs =
    `<linearGradient id="panel-fill" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="${t.panelTop}"/><stop offset="1" stop-color="${t.panelBottom}"/></linearGradient>` +
    `<linearGradient id="ground-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.ground}"/><stop offset="1" stop-color="${t.ground}" stop-opacity="0.3"/></linearGradient>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_WIDTH}" height="${y}" viewBox="0 0 ${SHEET_WIDTH} ${y}">` +
    `<defs>${defs}</defs>` +
    `<rect width="${SHEET_WIDTH}" height="${y}" fill="${t.bg}"/>` +
    `<g style="--ink:${t.ink};--muted:${t.muted};--frame:${t.frame}">${parts.join("")}</g>` +
    `</svg>`
  );
}

/* ---------- Запуск ---------- */

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");

type Page = {
  setContent(html: string): Promise<void>;
  screenshot(options: { path: string; fullPage: true }): Promise<void>;
};
type Browser = {
  newPage(options?: {
    viewport?: { width: number; height: number };
    deviceScaleFactor?: number;
  }): Promise<Page>;
  close(): Promise<void>;
};

/** Картинки снимает браузер из Playwright приложения: SVG в PNG в два пикселя на точку. */
async function toPng(svg: string, path: string): Promise<void> {
  const { chromium } = createRequire(resolve(root, "apps/web/package.json"))("@playwright/test") as {
    chromium: { launch(): Promise<Browser> };
  };
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: SHEET_WIDTH, height: 900 },
      deviceScaleFactor: 2,
    });
    await page.setContent(
      `<style>html,body{margin:0;padding:0;background:transparent}svg{display:block}</style>${svg}`,
    );
    await page.screenshot({ path, fullPage: true });
  } finally {
    await browser.close();
  }
}

async function main(): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    const svg = sheet(theme);
    writeFileSync(resolve(here, `character-sheet-${theme}.svg`), svg);
    await toPng(svg, resolve(here, `character-sheet-${theme}.png`));
  }
}

mkdirSync(here, { recursive: true });
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

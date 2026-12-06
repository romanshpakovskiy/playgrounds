import type { ReactElement } from "react";

import { FATIGUE, type Expression } from "./expression";
import { FIGURE, type FigurePose, type Point } from "./figure";
import { INK, type Look } from "./look";

/**
 * Персонаж — мальчик с листа (docs/design/character/reference-sheet.jpeg): разметка SVG
 * по позе скелета, мине и усталости.
 *
 * Чистый компонент без состояния и эффектов: сцена считает позу и вызывает его каждый
 * кадр. Координаты — юниты фигурки (перекладина — ось x, y растёт вниз). Внешний вид
 * задаёт look.ts, пропорции — FIGURE.
 */

type CharacterProps = Readonly<{
  pose: FigurePose;
  /** Усталость 0…1. */
  exhaustion: number;
  /** Руки дрожат: персонаж на пределе сил и ждёт нажатия. */
  tremble: boolean;
  look: Look;
  /** Префикс идентификаторов clipPath; должен быть уникальным на странице. */
  clipPrefix: string;
}> & Pick<FaceProps, "expression" | "blink">;

type FaceProps = Readonly<{
  expression: Expression;
  exhaustion: number;
  blink: boolean;
  look: Look;
  clipPrefix: string;
}>;

const DEG = Math.PI / 180;

/** Округление координат до сотой: разметка остаётся компактной, точности хватает. */
const px = (value: number): number => Math.round(value * 100) / 100;

const pathD = (...points: readonly Point[]): string =>
  points.map((p, index) => `${index === 0 ? "M" : "L"}${px(p.x)} ${px(p.y)}`).join("");

/** Зеркалит путь относительно вертикальной оси: меняет знак только у координат x. */
const mirrorX = (d: string): string =>
  d.replace(
    /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g,
    (_match, x: string, y: string) => `${px(-Number(x))} ${y}`,
  );

const Stroke = ({
  d,
  width = 1.9,
  color = INK.outline,
}: Readonly<{ d: string; width?: number; color?: string }>): ReactElement => (
  <path
    d={d}
    fill="none"
    stroke={color}
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

/** Пара зеркальных линий: `d` задаёт левую. */
const Pair = ({ d, width = 1.9 }: Readonly<{ d: string; width?: number }>): ReactElement => (
  <g>
    <Stroke d={d} width={width} />
    <Stroke d={mirrorX(d)} width={width} />
  </g>
);

/** Толстая конечность: тёмный контур пошире, поверх — цвет. */
const Limb = ({
  points,
  width,
  color,
  outline = true,
}: Readonly<{ points: readonly Point[]; width: number; color: string; outline?: boolean }>): ReactElement => {
  const d = pathD(...points);
  return (
    <g>
      {outline && (
        <path
          d={d}
          fill="none"
          stroke={INK.outline}
          strokeWidth={width + 2 * FIGURE.outline}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
};

/** Нулевое направление: у крайних точек ломаной сосед только с одной стороны. */
const NO_DIRECTION: Point = { x: 0, y: 0 };

/** Сдвигает ломаную вбок: наружу от тела на `distance`. */
const offsetLine = (points: readonly Point[], side: 1 | -1, distance: number): Point[] => {
  const direction = (from: Point, to: Point): Point => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1e-9;
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  };
  return points.map((point, index) => {
    const previous = points[index - 1];
    const next = points[index + 1];
    const before = previous === undefined ? NO_DIRECTION : direction(previous, point);
    const after = next === undefined ? NO_DIRECTION : direction(point, next);
    // Нормаль к идущей вниз конечности смотрит наружу.
    const alongX = (before.x + after.x) / 2;
    const alongY = (before.y + after.y) / 2;
    const length = Math.hypot(alongX, alongY) || 1e-9;
    return {
      x: point.x + (side * alongY * distance) / length,
      y: point.y - (side * alongX * distance) / length,
    };
  });
};

type Curve = readonly [Point, Point, Point, Point];

/** Отрезок кубической кривой от начала до параметра `t` (алгоритм де Кастельо). */
const cubicStart = (from: Point, c1: Point, c2: Point, to: Point, t: number): Curve => {
  const mix = (a: Point, b: Point): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const q0 = mix(from, c1);
  const q1 = mix(c1, c2);
  const q2 = mix(c2, to);
  const r0 = mix(q0, q1);
  const r1 = mix(q1, q2);
  return [from, q0, r0, mix(r0, r1)];
};

/** Кривая продолжается от текущей точки, поэтому начало не пишется в путь. */
const cubicD = ([, c1, c2, to]: Curve): string =>
  `C${px(c1.x)} ${px(c1.y)} ${px(c2.x)} ${px(c2.y)} ${px(to.x)} ${px(to.y)}`;

/** Кисть на перекладине: ладонь и складки пальцев, обхвативших перекладину. */
const Hand = ({ at, clipPrefix, look }: Readonly<{ at: Point; clipPrefix: string; look: Look }>): ReactElement => (
  <g transform={`translate(${px(at.x)} ${px(at.y)})`}>
    <circle r={FIGURE.handR} fill={look.palette.skin} stroke={INK.outline} strokeWidth={1.5} />
    <path
      d="M-1.6 -3.8L-1.6 3.6M1.4 -3.8L1.4 3.6"
      fill="none"
      stroke={INK.outline}
      strokeWidth={0.9}
      strokeLinecap="round"
      clipPath={`url(#${clipPrefix}-hand)`}
    />
  </g>
);

/** Кроссовок: носком наружу, чуть ниже стопы. Его габариты для раскладки — SNEAKER в figure.ts. */
const Sneaker = ({ foot, side, look }: Readonly<{ foot: Point; side: 1 | -1; look: Look }>): ReactElement => {
  const s = side;
  const { shoe, sole, shoeDark } = look.palette;
  return (
    <g transform={`translate(${px(foot.x)} ${px(foot.y + 1.2)})`}>
      <path
        d={`M${px(s * -4.2)} -3.4Q${px(s * -6.4)} 1.6 ${px(s * -4.2)} 3.4L${px(s * 9.4)} 3.4Q${px(s * 12)} 3.1 ${px(s * 11.6)} 1.3Q${px(s * 11)} -0.8 ${px(s * 8.2)} -2.1L${px(s * 4.2)} -3.4Z`}
        fill={shoe}
        stroke={INK.outline}
        strokeWidth={FIGURE.outline}
        strokeLinejoin="round"
      />
      <Stroke d={`M${px(s * -5.2)} 1.9L${px(s * 11.2)} 1.9`} width={1.5} color={sole} />
      <Stroke d={`M${px(s * -3.2)} -1.2L${px(s * 3)} -0.9`} width={1.1} color={shoeDark} />
      <Stroke d={`M${px(s * 5.8)} -1.2Q${px(s * 6.9)} 0.6 ${px(s * 6.4)} 2.6`} width={0.9} color={shoeDark} />
    </g>
  );
};

/** Штаны с лампасами: две штанины, пояс и полоса с канвой по наружной стороне. */
function Legs({ pose, look }: Readonly<{ pose: FigurePose; look: Look }>): ReactElement {
  const { pants, pantsShade, pantsStripe, pantsStripeEdge } = look.palette;
  const legPoints = (index: 0 | 1): Point[] => [pose.hip[index], pose.knee[index], pose.foot[index]];
  const hipY = (pose.hip[0].y + pose.hip[1].y) / 2;
  const waistX = (pose.hip[0].x + pose.hip[1].x) / 2;
  const half = FIGURE.hipX + 0.8;
  const waist = `M${px(waistX - half - 0.6)} ${px(hipY - 4)}L${px(waistX + half + 0.6)} ${px(hipY - 4)}L${px(waistX + half)} ${px(hipY + 6.5)}Q${px(waistX)} ${px(hipY + 10.5)} ${px(waistX - half)} ${px(hipY + 6.5)}Z`;

  return (
    <g>
      {([0, 1] as const).map((index) => (
        <Limb key={`leg-${index}`} points={legPoints(index)} width={FIGURE.leg} color={pants} />
      ))}
      {/* Пояс поверх штанин закрывает их контуры наверху; штанины возвращаются уже без контура. */}
      <path d={waist} fill={pants} stroke={INK.outline} strokeWidth={FIGURE.outline} strokeLinejoin="round" />
      <path
        d={`M${px(waistX + 1.5)} ${px(hipY - 4)}L${px(waistX + half + 0.6)} ${px(hipY - 4)}L${px(waistX + half)} ${px(hipY + 6.5)}Q${px(waistX + 5)} ${px(hipY + 9)} ${px(waistX + 1.5)} ${px(hipY + 9.6)}Z`}
        fill={pantsShade}
      />
      {([0, 1] as const).map((index) => (
        <Limb
          key={`leg-fill-${index}`}
          points={legPoints(index)}
          width={FIGURE.leg}
          color={index === 1 ? pantsShade : pants}
          outline={false}
        />
      ))}
      {([0, 1] as const).map((index) => {
        const side = index === 0 ? -1 : 1;
        const stripe = pathD(...offsetLine(legPoints(index), side, 2.1));
        return (
          <g key={`stripe-${index}`}>
            <Stroke d={stripe} width={2.7} color={pantsStripeEdge} />
            <Stroke d={stripe} width={1.3} color={pantsStripe} />
          </g>
        );
      })}
    </g>
  );
}

/** Майка с полосой на груди и красной окантовкой выреза и пройм; в вырезе — шея с тенью от подбородка. */
function Torso({ pose, look, clipPrefix }: Readonly<{ pose: FigurePose; look: Look; clipPrefix: string }>): ReactElement {
  const palette = look.palette;
  // Лямки заходят на плечи и закрывают сустав.
  const outer = FIGURE.shoulderX + 1.6;
  const strap = 4.2;
  const top = pose.shoulder[0].y - 4.6;
  const hipY = (pose.hip[0].y + pose.hip[1].y) / 2;
  const waistX = (pose.hip[0].x + pose.hip[1].x) / 2;
  const half = FIGURE.hipX + 0.8;
  const scoop = top + 19;

  /** Бок майки от лямки до пояса; `sign` — левый (−1) или правый (1). */
  const side = (sign: 1 | -1): Curve => [
    { x: sign * outer, y: top },
    { x: sign * (outer + 0.6), y: top + 11 },
    { x: waistX + sign * (half + 0.4), y: hipY - 9 },
    { x: waistX + sign * (half + 0.4), y: hipY + 3 },
  ];
  const left = side(-1);
  const right = side(1);
  const tank =
    `M${px(left[0].x)} ${px(left[0].y)}${cubicD(left)}` +
    `Q${px(waistX)} ${px(hipY + 5.6)} ${px(right[3].x)} ${px(right[3].y)}` +
    cubicD([right[3], right[2], right[1], right[0]]) +
    `L${px(right[0].x - strap)} ${px(top - 0.8)}Q${px(waistX)} ${px(scoop)} ${px(left[0].x + strap)} ${px(top - 0.8)}Z`;
  /** Пойма: бок майки до подмышки. */
  const armhole = (edge: Curve): string =>
    `M${px(edge[0].x)} ${px(edge[0].y)}${cubicD(cubicStart(edge[0], edge[1], edge[2], edge[3], 0.35))}`;
  const neckline = `M${px(left[0].x + strap)} ${px(top - 0.8)}Q${px(waistX)} ${px(scoop)} ${px(right[0].x - strap)} ${px(top - 0.8)}`;

  return (
    <g>
      {/* Шея и грудь в вырезе: под подбородком темнее. */}
      <ellipse cx={px(waistX / 2)} cy={px(pose.head.y + FIGURE.headRy + 2)} rx={9.6} ry={11} fill={palette.skin} />
      <ellipse cx={px(waistX / 2)} cy={px(pose.head.y + FIGURE.headRy - 2.4)} rx={10} ry={7.6} fill={palette.skinShade} />
      <path d={tank} fill={palette.top} stroke={INK.outline} strokeWidth={FIGURE.outline} strokeLinejoin="round" />
      <clipPath id={`${clipPrefix}-torso`}>
        <path d={tank} />
      </clipPath>
      <g clipPath={`url(#${clipPrefix}-torso)`}>
        {/* Окантовка видна половиной своей толщины: вторая половина за краем майки. */}
        <path
          d={`${armhole(right)}${armhole(left)}${neckline}`}
          fill="none"
          stroke={palette.trim}
          strokeWidth={4.8}
          strokeLinecap="round"
        />
        {/* Правая половина темнее — объём. */}
        <path
          d={`M${px(waistX + 2.5)} ${px(top - 2)}C${px(waistX + 0.5)} ${px(top + 16)} ${px(waistX + 0.5)} ${px(hipY - 6)} ${px(waistX + 3)} ${px(hipY + 6)}L${px(waistX + 20)} ${px(hipY + 6)}L${px(waistX + 20)} ${px(top - 2)}Z`}
          fill={palette.topShade}
        />
        <rect x={px(waistX - 20)} y={px(top + 13.6)} width={40} height={2.5} fill={palette.topStripe} />
        <rect x={px(waistX - 20)} y={px(top + 16.9)} width={40} height={1.5} fill={palette.topStripeLight} />
      </g>
    </g>
  );
}

/** Волосы: угол от правого виска через макушку к левому и радиус; впадины лежат на черепе, кончики торчат. */
const HAIR_EDGE: readonly (readonly [degrees: number, radius: number])[] = [
  [-12, 22.6],
  [6, 19.5],
  [0, 30.5],
  [20, 19.5],
  [14, 31.5],
  [34, 19.5],
  [28, 31],
  [48, 19.5],
  [42, 32.5],
  [62, 19.5],
  [56, 32],
  [76, 19.5],
  [70, 33.5],
  [90, 19.5],
  [85, 32.5],
  [104, 19.5],
  [99, 33],
  [118, 19.5],
  [113, 32],
  [132, 19.5],
  [127, 31.5],
  [146, 19.5],
  [141, 30.5],
  [160, 19.5],
  [155, 31],
  [174, 19.5],
  [169, 29.5],
  [192, 22.6],
];

/** Чёлка: от левого виска обратно к правому; кончики прядей свисают до бровей. */
const FRINGE: readonly (readonly [x: number, y: number])[] = [
  [-17.6, -0.8],
  [-14.2, -10.4],
  [-9.6, -2.2],
  [-5.2, -12.2],
  [-0.6, -2.6],
  [4.2, -12.4],
  [8.6, -2.4],
  [12.8, -10.8],
  [16.8, -1.2],
];

const HAIR_D = `${pathD(
  ...HAIR_EDGE.map(([degrees, radius]) => ({
    x: radius * Math.cos(degrees * DEG),
    y: -radius * Math.sin(degrees * DEG),
  })),
  ...FRINGE.map(([x, y]) => ({ x, y })),
)}Z`;

/** Насколько тень от волос сползает на лоб. */
const HAIR_SHADOW = 2;

const EYE_X = 7.6;
const EYE_Y = 4;

/** Открытый глаз: белок, зрачок и блики. */
const Eye = ({
  side,
  rx,
  ry,
  pupil,
  lookX = 0,
  lookY = 0.3,
  sparkle = false,
}: Readonly<{
  side: 1 | -1;
  rx: number;
  ry: number;
  pupil: number;
  lookX?: number;
  lookY?: number;
  sparkle?: boolean;
}>): ReactElement => {
  const cx = side * EYE_X;
  const pupilX = cx + lookX;
  const pupilY = EYE_Y + lookY;
  return (
    <g>
      <ellipse cx={cx} cy={EYE_Y} rx={rx} ry={ry} fill={INK.eyeWhite} stroke={INK.outline} strokeWidth={1.5} />
      <circle cx={pupilX} cy={pupilY} r={pupil} fill={INK.pupil} />
      <circle cx={pupilX - pupil * 0.35} cy={pupilY - pupil * 0.4} r={pupil * 0.34} fill={INK.eyeWhite} />
      {sparkle && (
        <circle cx={pupilX + pupil * 0.5} cy={pupilY + pupil * 0.45} r={pupil * 0.2} fill={INK.eyeWhite} />
      )}
    </g>
  );
};

/** Закрытый глаз: дуга вниз — моргание. */
const BLINK_EYE = "M-12.2 4.2Q-7.6 7.8 -3 4.2";
/** Зажмуренный глаз «>_<». */
const SQUEEZE_EYE = "M-12.4 0.4L-3.4 4.6L-12.4 8.8";
/** Зажмуренный от крика глаз: дуга от виска к переносице. */
const WAIL_EYE = "M-12.8 1.2Q-7.6 2.4 -3.6 6.6";
/** Счастливый глаз: дуга вверх. */
const HAPPY_EYE = "M-12.2 6.2Q-7.6 -0.8 -3.2 6.2";
/** Глаз крестиком. */
const CROSS_EYE = "M-11.4 1L-4.2 7.6M-4.2 1L-11.4 7.6";

/** Капля пота или слезы над головой и у висков: там свободно — руки всегда по бокам ниже. */
const SweatDrop = ({ x, y, tilt, scale = 1 }: Readonly<{ x: number; y: number; tilt: number; scale?: number }>): ReactElement => (
  <path
    transform={`translate(${px(x)} ${px(y)}) rotate(${tilt}) scale(${scale})`}
    d="M0 -4.2C2.3 -1.3 3.2 0.5 3.2 2.2A3.2 3.2 0 1 1 -3.2 2.2C-3.2 0.5 -2.3 -1.3 0 -4.2Z"
    fill={INK.sweat}
    stroke={INK.sweatLine}
    strokeWidth={1.2}
    strokeLinejoin="round"
  />
);

/** Мина по состоянию игры. Координаты — от центра головы. */
function Face({ expression, exhaustion, blink, look, clipPrefix }: FaceProps): ReactElement {
  const palette = look.palette;
  const tired = exhaustion >= FATIGUE.breath;
  const spent = exhaustion >= FATIGUE.tongue;
  const excited = expression === "stumble" || expression === "falling" || expression === "record";

  const eyes = ((): ReactElement => {
    switch (expression) {
      case "idle":
        if (blink) {
          return <Pair d={BLINK_EYE} width={2.2} />;
        }
        if (spent) {
          // На пределе: глаза по пять копеек, зрачки кверху.
          return (
            <g>
              <Eye side={-1} rx={4.6} ry={5.2} pupil={1.9} lookY={-1.4} />
              <Eye side={1} rx={4.6} ry={5.2} pupil={1.9} lookY={-1.4} />
            </g>
          );
        }
        if (tired) {
          // Устал: веки полуопущены.
          return (
            <g>
              <Eye side={-1} rx={4.3} ry={3.6} pupil={2.2} lookY={-0.6} />
              <Eye side={1} rx={4.3} ry={3.6} pupil={2.2} lookY={-0.6} />
              <Pair d="M-12 1.4Q-7.6 -0.4 -3.2 1.4" width={1.6} />
            </g>
          );
        }
        return (
          <g>
            <Eye side={-1} rx={4.4} ry={5.4} pupil={2.5} />
            <Eye side={1} rx={4.4} ry={5.4} pupil={2.5} />
          </g>
        );
      case "effort":
      case "falling":
        return <Pair d={expression === "effort" ? SQUEEZE_EYE : WAIL_EYE} width={2.4} />;
      case "top":
        return (
          <g>
            <Eye side={-1} rx={4.9} ry={5.9} pupil={3} lookY={-0.6} sparkle />
            <Eye side={1} rx={4.9} ry={5.9} pupil={3} lookY={-0.6} sparkle />
          </g>
        );
      case "stumble":
        return (
          <g>
            <Eye side={-1} rx={5.2} ry={6.2} pupil={1.4} />
            <Eye side={1} rx={5.2} ry={6.2} pupil={1.4} />
          </g>
        );
      case "fallen":
        return <Pair d={CROSS_EYE} width={2.2} />;
      case "record":
        return <Pair d={HAPPY_EYE} width={2.4} />;
    }
  })();

  // В висе брови спрятаны под чёлкой; в остальных минах они выходят на лоб.
  const brows = ((): ReactElement | null => {
    switch (expression) {
      case "effort":
        // Сведённые «домиком вниз»: наружу выше, к переносице ниже.
        return <Pair d="M-12.6 -5.4L-3.6 -1.6" width={2.2} />;
      case "falling":
        // Жалобно поднявшиеся: наружу ниже, к переносице выше.
        return <Pair d="M-12.8 -0.6Q-8 -5.8 -3.6 -4.6" width={2} />;
      case "stumble":
        return <Pair d="M-12.6 -4.2Q-8.2 -8 -3.8 -6.2" width={2} />;
      case "top":
      case "record":
        return <Pair d="M-12.4 -3.8Q-8 -6.6 -3.6 -4.8" width={2} />;
      case "idle":
        return tired && !spent ? <Pair d="M-12.6 -2.8Q-8.2 -5.6 -3.8 -3.8" width={1.9} /> : null;
      default:
        return null;
    }
  })();

  /** Рот с красными губами: сначала тёмный контур, поверх — губы. */
  const lips = (d: string, fill: string, outer: number, inner: number): ReactElement => (
    <g>
      <path d={d} fill={fill} stroke={INK.outline} strokeWidth={outer} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={palette.lips} strokeWidth={inner} strokeLinejoin="round" />
    </g>
  );

  const mouth = ((): ReactElement => {
    switch (expression) {
      case "idle":
        if (spent) {
          return (
            <g>
              {lips("M-7 13.4Q0 18.6 7 13.4", "none", 3.4, 2)}
              <path
                d="M-2.6 16.4Q0 15.6 2.6 16.4L2.2 18.8Q0 20.6 -2.2 18.8Z"
                fill={palette.tongue}
                stroke={INK.outline}
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
            </g>
          );
        }
        if (tired) {
          return (
            <path
              d="M-3.1 14.2Q0 13 3.1 14.2Q2.9 17.8 0 17.8Q-2.9 17.8 -3.1 14.2Z"
              fill={palette.mouth}
              stroke={palette.lips}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
          );
        }
        return (
          <g>
            {lips("M-7.2 13.6Q0 18.8 7.2 13.6", "none", 3.6, 2.1)}
            <Stroke d="M-3.2 18.6Q0 19.8 3.2 18.6" width={1.1} />
          </g>
        );
      case "effort": {
        const gritted = "M-8.8 11.8Q0 10.8 8.8 11.8Q8.6 17.6 0 18.2Q-8.6 17.6 -8.8 11.8Z";
        return (
          <g>
            {lips(gritted, INK.teeth, 3.2, 1.7)}
            <Stroke d="M-4.4 11.6L-4.3 17.8M0 11.4L0 18M4.4 11.6L4.3 17.8M-8.4 14.6Q0 15.2 8.4 14.6" width={0.9} />
          </g>
        );
      }
      case "top": {
        const grin = "M-9 12.6Q0 14.6 9 12.6Q8.2 20 0 20Q-8.2 20 -9 12.6Z";
        return (
          <g>
            {lips(grin, palette.mouth, 3.8, 2.1)}
            <clipPath id={`${clipPrefix}-mouth`}>
              <path d={grin} />
            </clipPath>
            <g clipPath={`url(#${clipPrefix}-mouth)`}>
              <path d="M-8 12Q0 14 8 12L7.6 15.4Q0 16.6 -7.6 15.4Z" fill={INK.teeth} />
              <ellipse cx={0} cy={19.6} rx={4.6} ry={2.6} fill={palette.tongue} />
            </g>
          </g>
        );
      }
      case "stumble":
        return lips("M-3.1 12.4Q0 11.6 3.1 12.4Q3.4 18.4 0 18.8Q-3.4 18.4 -3.1 12.4Z", palette.mouth, 3.2, 1.8);
      case "falling": {
        const wail = "M-5.4 11.6Q0 10.4 5.4 11.6Q5.8 20 0 20.8Q-5.8 20 -5.4 11.6Z";
        return (
          <g>
            {lips(wail, palette.mouth, 3.6, 2)}
            <clipPath id={`${clipPrefix}-mouth`}>
              <path d={wail} />
            </clipPath>
            <ellipse
              cx={0}
              cy={19.8}
              rx={3.6}
              ry={2.4}
              fill={palette.tongue}
              clipPath={`url(#${clipPrefix}-mouth)`}
            />
          </g>
        );
      }
      case "fallen":
        return <Stroke d="M-6 16.6Q-3 13.6 0 15.8Q3 18 6 15.2" width={2} />;
      case "record":
        return (
          <g>
            {lips("M-9 13Q0 20.8 9 13", "none", 4, 2.4)}
            <Stroke d="M-4 19.4Q0 20.8 4 19.4" width={1.1} />
          </g>
        );
    }
  })();

  // Пот и слёзы у висков: над головой — перекладина.
  const sweat = ((): ReactElement | null => {
    switch (expression) {
      case "idle":
        if (spent) {
          return (
            <g>
              <SweatDrop x={26.5} y={8} tilt={18} />
              <SweatDrop x={-26.5} y={10} tilt={-16} />
              <SweatDrop x={24} y={-5} tilt={34} />
            </g>
          );
        }
        return tired ? <SweatDrop x={26.5} y={8} tilt={18} /> : null;
      case "falling":
        return (
          <g>
            <SweatDrop x={16.5} y={7} tilt={30} scale={0.7} />
            <SweatDrop x={-16.5} y={7} tilt={-30} scale={0.7} />
            <SweatDrop x={19} y={12.5} tilt={20} scale={0.5} />
            <SweatDrop x={-19} y={12.5} tilt={-20} scale={0.5} />
          </g>
        );
      default:
        return null;
    }
  })();

  return (
    <g data-testid="game-face">
      <circle cx={-14.6} cy={10} r={4.8} fill={palette.cheek} opacity={excited ? 0.75 : 0.5} />
      <circle cx={14.6} cy={10} r={4.8} fill={palette.cheek} opacity={excited ? 0.75 : 0.5} />
      {look.freckles &&
        [-17.6, -13.4, -15.2, 13.4, 17.6, 15.2].map((x, index) => (
          <circle
            key={x}
            cx={x}
            cy={index % 3 === 0 ? 8.6 : 11.6}
            r={0.5}
            fill={palette.freckle}
          />
        ))}
      {eyes}
      {brows}
      <circle data-testid="game-nose" cx={0} cy={9.4} r={4.3} fill={palette.nose} stroke={INK.outline} strokeWidth={1.5} />
      <ellipse cx={-1.4} cy={7.8} rx={1.3} ry={0.95} fill="#FFFFFF" opacity={0.7} />
      {mouth}
      {sweat}
    </g>
  );
}

/** Голова: уши, череп, волосы с тенью на лбу и мордочка. */
function Head({ center, look, clipPrefix, ...faceProps }: Readonly<{ center: Point }> & FaceProps): ReactElement {
  const { skin, skinShade, hair, hairShine } = look.palette;
  return (
    <g transform={`translate(${px(center.x)} ${px(center.y)})`}>
      <circle cx={-FIGURE.headRx - 1} cy={5.4} r={3.8} fill={skin} stroke={INK.outline} strokeWidth={1.5} />
      <circle cx={FIGURE.headRx + 1} cy={5.4} r={3.8} fill={skin} stroke={INK.outline} strokeWidth={1.5} />
      <ellipse
        data-testid="game-head"
        rx={FIGURE.headRx}
        ry={FIGURE.headRy}
        fill={skin}
        stroke={INK.outline}
        strokeWidth={FIGURE.outline}
      />
      <clipPath id={`${clipPrefix}-skull`}>
        <ellipse rx={FIGURE.headRx - FIGURE.outline / 2} ry={FIGURE.headRy - FIGURE.outline / 2} />
      </clipPath>
      <g clipPath={`url(#${clipPrefix}-skull)`}>
        <path d={HAIR_D} transform={`translate(0 ${HAIR_SHADOW})`} fill={skinShade} />
      </g>
      <path data-testid="game-hair" d={HAIR_D} fill={hair} stroke={INK.outline} strokeWidth={1.5} strokeLinejoin="round" />
      <Stroke d="M-9.5 -21.5Q-5 -25.5 -1 -23.5M7 -20.5Q11 -23.5 15.5 -19.5M-20 -12.5Q-17 -16.5 -13 -16.5M18.5 -9.5Q21.5 -12.5 25 -11" width={1.1} color={hairShine} />
      <Face {...faceProps} look={look} clipPrefix={clipPrefix} />
    </g>
  );
}

/** Дрожание рук на пределе сил: три волнистые черточки у плеча с каждой стороны. */
const Tremble = ({ shoulder }: Readonly<{ shoulder: readonly [Point, Point] }>): ReactElement => {
  const marks = (side: 1 | -1): ReactElement[] => {
    const baseX = shoulder[side === 1 ? 1 : 0].x + side * (FIGURE.arm / 2 + FIGURE.outline + 3.6);
    const baseY = shoulder[0].y - 1;
    return [0, 7, 14].map((offset) => (
      <path
        key={offset}
        d={`M${px(baseX + side * 1.8)} ${px(baseY + offset)}Q${px(baseX - side * 1.2)} ${px(baseY + offset + 2)} ${px(baseX + side * 1.8)} ${px(baseY + offset + 4)}`}
        fill="none"
        stroke={INK.outline}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    ));
  };
  return (
    <g data-testid="game-tremble">
      {marks(-1)}
      {marks(1)}
    </g>
  );
};

const SIDES = [0, 1] as const;

/** Персонаж целиком: ноги, кроссовки, руки, майка, кисти, голова. */
export function CharacterFigure({ pose, look, exhaustion, tremble, clipPrefix, ...face }: CharacterProps): ReactElement {
  return (
    <g data-testid="game-character" data-look={look.palette.id}>
      <clipPath id={`${clipPrefix}-hand`} clipPathUnits="userSpaceOnUse">
        <circle r={FIGURE.handR - 0.5} />
      </clipPath>
      <Legs pose={pose} look={look} />
      {SIDES.map((index) => (
        <g key={`leg-${index}`}>
          <Sneaker foot={pose.foot[index]} side={index === 0 ? -1 : 1} look={look} />
        </g>
      ))}
      {/* Руки под майкой: из пройм выходят только плечи и локти. */}
      {SIDES.map((index) => (
        <Limb
          key={`arm-${index}`}
          points={[pose.shoulder[index], pose.elbow[index], pose.hand[index]]}
          width={FIGURE.arm}
          color={look.palette.skin}
        />
      ))}
      <Torso pose={pose} look={look} clipPrefix={clipPrefix} />
      {SIDES.map((index) => (
        <Hand key={`hand-${index}`} at={pose.hand[index]} clipPrefix={clipPrefix} look={look} />
      ))}
      <Head
        center={pose.head}
        look={look}
        clipPrefix={clipPrefix}
        exhaustion={exhaustion}
        {...face}
      />
      {tremble && <Tremble shoulder={pose.shoulder} />}
    </g>
  );
}

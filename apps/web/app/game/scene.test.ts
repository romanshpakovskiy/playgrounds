import { describe, expect, it } from "vitest";

import { TIMING, createGame, press, pullUpProgress } from "./engine";
import { FIGURE, FIGURE_EXTENT, SNEAKER, figurePose, type FigurePose, type Point } from "./figure";
import {
  DEFAULT_SCENE_SIZE,
  FALL_ROTATION,
  LYING_THICKNESS,
  fallingPose,
  figureLift,
  fallTransform,
  sceneLayout,
  type SceneLayout,
} from "./scene";

/**
 * Типовые размеры области сцены: телефон 360×800, десктоп 1440×900, планшет, десктоп
 * ниже, размер по умолчанию, низкая.
 */
const SIZES = [
  { width: 328, height: 578 },
  { width: 1068, height: 721 },
  { width: 328, height: 600 },
  { width: 1406, height: 640 },
  { width: 480, height: 360 },
  { width: 320, height: 200 },
] as const;

/** Отступ сцены от краёв по бокам, px. */
const SIDE_PADDING = 12;

describe("sceneLayout", () => {
  it("echoes the size and centres the bar", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);

      expect(layout.width).toBe(size.width);
      expect(layout.height).toBe(size.height);
      expect(layout.centerX).toBe(size.width / 2);
    }
  });

  it("keeps the hanging figure above the ground and the top of the pull-up inside the scene", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);
      const feetY = layout.barY + FIGURE_EXTENT.belowBar * layout.scale;
      const headTopY = layout.barY - FIGURE_EXTENT.aboveBar * layout.scale;

      expect(layout.scale).toBeGreaterThan(0);
      expect(layout.groundY).toBeGreaterThan(0);
      expect(layout.groundY).toBeLessThan(size.height);
      expect(layout.barY).toBeLessThan(layout.groundY);

      // Стопы в висе не касаются земли, но и не висят высоко над ней.
      expect(feetY).toBeLessThanOrEqual(layout.groundY - 12);
      expect(layout.groundY - feetY).toBeLessThanOrEqual(40);

      // Верх головы на вершине подтягивания остаётся в кадре.
      expect(headTopY).toBeGreaterThanOrEqual(16);
    }
  });

  it("keeps the posts inside the scene and clear of the figure", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);
      const figureHalfWidth = FIGURE_EXTENT.halfWidth * layout.scale;

      expect(layout.postLeftX).toBeGreaterThanOrEqual(8);
      expect(layout.postRightX).toBeLessThanOrEqual(size.width - 8);
      expect(layout.postLeftX).toBeLessThan(layout.postRightX);
      expect(layout.postLeftX).toBeLessThanOrEqual(layout.centerX - figureHalfWidth - 4);
      expect(layout.postRightX).toBeGreaterThanOrEqual(layout.centerX + figureHalfWidth + 4);
    }
  });

  it("scales the figure with the scene", () => {
    const small = sceneLayout(320, 200).scale;
    const medium = sceneLayout(480, 360).scale;
    const large = sceneLayout(1406, 640).scale;

    expect(medium).toBeGreaterThan(small);
    expect(large).toBeGreaterThan(medium);
  });

  it("limits the figure by width on narrow scenes so it fits lying down", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);

      expect(FIGURE_EXTENT.lyingLength * layout.scale).toBeLessThanOrEqual(
        size.width - 2 * SIDE_PADDING,
      );
      expect(FIGURE_EXTENT.halfWidth * layout.scale * 2).toBeLessThan(size.width);
    }

    const tallNarrow = sceneLayout(328, 1_400);
    expect(FIGURE_EXTENT.lyingLength * tallNarrow.scale).toBeLessThanOrEqual(
      328 - 2 * SIDE_PADDING,
    );
    expect(tallNarrow.scale).toBeGreaterThan(1);
  });

  it("leaves room over the head at the top of the pull-up for the hair and the sweat", () => {
    // Вихор и летящие капли пота поднимаются над головой на вершине до 24 юнитов.
    const overHead = 24;

    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);
      const sweatTop = layout.barY - (FIGURE_EXTENT.aboveBar + overHead) * layout.scale;

      expect(sweatTop).toBeGreaterThanOrEqual(8 - 1e-6);
    }
  });

  it("stays finite for degenerate sizes", () => {
    const degenerate: readonly (readonly [number, number])[] = [
      [0, 0],
      [1, 1],
      [Number.NaN, 100],
      [100, Number.NaN],
      [-5, 200],
    ];

    for (const [width, height] of degenerate) {
      const layout = sceneLayout(width, height);

      expect(Number.isFinite(layout.centerX)).toBe(true);
      expect(Number.isFinite(layout.groundY)).toBe(true);
      expect(Number.isFinite(layout.barY)).toBe(true);
      expect(Number.isFinite(layout.postLeftX)).toBe(true);
      expect(Number.isFinite(layout.postRightX)).toBe(true);
      expect(Number.isFinite(layout.scale)).toBe(true);
      expect(layout.scale).toBeGreaterThan(0);
    }
  });

  it("ships a sane default for the first paint before the scene is measured", () => {
    const layout = sceneLayout(DEFAULT_SCENE_SIZE.width, DEFAULT_SCENE_SIZE.height);

    expect(layout.scale).toBeGreaterThan(1);
    expect(layout.barY + FIGURE_EXTENT.belowBar * layout.scale).toBeLessThan(layout.groundY);
  });
});

describe("figureLift", () => {
  const START = 1_000;
  const CYCLE = TIMING.startCycleMs;

  it("follows the pull-up progress with the body", () => {
    const pulling = press(createGame(), START);

    for (let offset = 0; offset <= CYCLE; offset += 25) {
      const lift = figureLift(pulling, START + offset, false);

      expect(lift.body).toBeCloseTo(pullUpProgress(pulling, START + offset), 10);
      expect(lift.legs).toBeGreaterThanOrEqual(0);
      expect(lift.legs).toBeLessThanOrEqual(1);
    }
  });

  it("lets the legs trail the body on the way up and stay tucked after it on the way down", () => {
    const pulling = press(createGame(), START);

    for (const share of [0.1, 0.2, 0.3, 0.4]) {
      const rising = figureLift(pulling, START + CYCLE * share, false);
      expect(rising.legs).toBeLessThan(rising.body);
    }

    // Корпус уже пошёл вниз, а ноги ещё догоняют вершину.
    for (const share of [0.58, 0.7, 0.9]) {
      const descending = figureLift(pulling, START + CYCLE * share, false);
      expect(descending.legs).toBeGreaterThan(descending.body);
    }
  });

  it("fades the lag out at the edges of the cycle, so the hang has no jump", () => {
    const pulling = press(createGame(), START);

    expect(figureLift(pulling, START, false)).toEqual({ body: 0, legs: 0 });
    expect(figureLift(pulling, START + CYCLE, false)).toEqual({ body: 0, legs: 0 });

    // Последний кадр перед висом: ноги уже почти распрямлены.
    const lastFrame = figureLift(pulling, START + CYCLE - 1, false);
    expect(lastFrame.legs).toBeLessThan(0.05);
    expect(figureLift(createGame(), START + CYCLE + 16, false)).toEqual({ body: 0, legs: 0 });
  });

  it("moves the legs in sync when the user prefers reduced motion", () => {
    const pulling = press(createGame(), START);

    for (let offset = 0; offset <= CYCLE; offset += 25) {
      const lift = figureLift(pulling, START + offset, true);

      expect(lift.legs).toBe(lift.body);
      expect(lift.body).toBeCloseTo(pullUpProgress(pulling, START + offset), 10);
    }
  });

  it("is at rest in the hang and after a restart", () => {
    expect(figureLift(createGame(), START + 5_000, false)).toEqual({ body: 0, legs: 0 });
  });
});

describe("fallTransform", () => {
  const LIFTS = [0, 0.25, 0.5, 0.75, 1];

  /** Где была бы фигурка без падения. */
  const restY = (layout: SceneLayout, lift: number): number =>
    layout.barY + figurePose(lift).hip[0].y * layout.scale;

  it("does nothing before the fall", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);

      for (const lift of LIFTS) {
        expect(fallTransform(layout, figurePose(lift), 0)).toMatchObject({ dx: 0, dy: 0, rotation: 0 });
      }
    }
  });

  it("lays the figure on its side on the ground after a quarter turn", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);

      for (const lift of LIFTS) {
        const transform = fallTransform(layout, figurePose(lift), 1);

        expect(transform.rotation).toBe(FALL_ROTATION);
        // Таз оказывается на высоте половины толщины корпуса: бок лежит на земле.
        expect(restY(layout, lift) + transform.dy).toBeCloseTo(
          layout.groundY - LYING_THICKNESS * layout.scale,
          6,
        );
      }
    }
  });

  it("keeps the hands of the landed figure inside the scene", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);
      // Отпустив перекладину, персонаж сводит руки к оси тела.
      const lying = figurePose(0, 0, FIGURE.shoulderX);
      const lowest =
        Math.max(...lying.hand.map((point) => Math.abs(point.x))) + FIGURE.handR + FIGURE.outline / 2;

      expect(layout.groundY + (lowest - LYING_THICKNESS) * layout.scale).toBeLessThanOrEqual(
        size.height - 2,
      );
    }
  });

  it("always falls down and never leaves the scene", () => {
    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);

      for (const lift of LIFTS) {
        const transform = fallTransform(layout, figurePose(lift), 1);

        expect(transform.dy).toBeGreaterThan(0);
        expect(transform.dy).toBeLessThan(layout.groundY);
        expect(Math.abs(transform.dx)).toBeLessThan(layout.centerX);
      }
    }
  });

  it("accelerates: drops further and turns further as the fall goes on", () => {
    const layout = sceneLayout(328, 600);
    const pose = figurePose(0.5);

    for (let step = 0; step < 10; step += 1) {
      const earlier = fallTransform(layout, pose, step / 10);
      const later = fallTransform(layout, pose, (step + 1) / 10);

      expect(later.dy).toBeGreaterThanOrEqual(earlier.dy);
      expect(later.rotation).toBeGreaterThanOrEqual(earlier.rotation);
    }

    const firstHalf = fallTransform(layout, pose, 0.5).dy;
    const full = fallTransform(layout, pose, 1).dy;
    expect(firstHalf).toBeLessThan(full / 3);
  });

  it("keeps the figure inside the scene throughout the fall, feet and hands alike", () => {
    type Bounds = { left: number; top: number; right: number; bottom: number };
    const outline = FIGURE.outline / 2;
    /** Точки по окружности: круг остаётся кругом, а не описанным квадратом. */
    const circle = (x: number, y: number, r: number): Point[] =>
      Array.from({ length: 16 }, (_, index) => {
        const angle = (index * Math.PI) / 8;
        return { x: x + r * Math.cos(angle), y: y + r * Math.sin(angle) };
      });
    /** Что нарисовано вокруг скелета: голова с волосами, кисти, суставы и кроссовки. */
    const patches = (pose: FigurePose): Point[] => {
      const sneaker = (side: 0 | 1): Point[] => {
        const foot = pose.foot[side];
        const sign = side === 0 ? -1 : 1;
        const heel = foot.x - sign * SNEAKER.heel - outline;
        const toe = foot.x + sign * SNEAKER.toe + outline;
        return [
          { x: heel, y: foot.y - 0.5 - outline },
          { x: toe, y: foot.y - 0.5 - outline },
          { x: heel, y: foot.y + SNEAKER.sole + outline },
          { x: toe, y: foot.y + SNEAKER.sole + outline },
        ];
      };
      /** Голова с растрёпанными волосами: вверх она уходит на FIGURE.hair выше черепа. */
      const head = (): Point[] =>
        Array.from({ length: 16 }, (_, index) => {
          const angle = (index * Math.PI) / 8;
          const sine = Math.sin(angle);
          // Верхняя половина — с волосами (sine < 0, потому что y растёт вниз).
          const reach = (sine < 0 ? FIGURE.headRy + FIGURE.hair : FIGURE.headRy) + outline;
          return {
            x: pose.head.x + (FIGURE.headRx + outline) * Math.cos(angle),
            y: pose.head.y + reach * sine,
          };
        });
      return [
        ...head(),
        ...[...pose.hand].flatMap((point) => circle(point.x, point.y, FIGURE.handR + outline)),
        ...[...pose.shoulder, ...pose.elbow].flatMap((point) =>
          circle(point.x, point.y, FIGURE.arm / 2 + outline),
        ),
        ...[...pose.hip, ...pose.knee].flatMap((point) =>
          circle(point.x, point.y, FIGURE.leg / 2 + outline),
        ),
        ...sneaker(0),
        ...sneaker(1),
      ];
    };
    /** Края нарисованного в пикселях сцены — как в BarScene: поворот вокруг таза, затем сдвиг. */
    const drawn = (layout: SceneLayout, pose: FigurePose, progress: number): Bounds => {
      const transform = fallTransform(layout, pose, progress);
      const angle = (transform.rotation * Math.PI) / 180;
      const result: Bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      for (const { x, y } of patches(pose)) {
        const turnedX = x * Math.cos(angle) - (y - transform.pivotY) * Math.sin(angle);
        const turnedY = x * Math.sin(angle) + (y - transform.pivotY) * Math.cos(angle);
        const sceneX = layout.centerX + transform.dx + turnedX * layout.scale;
        const sceneY = layout.barY + transform.dy + (transform.pivotY + turnedY) * layout.scale;

        result.left = Math.min(result.left, sceneX);
        result.right = Math.max(result.right, sceneX);
        result.top = Math.min(result.top, sceneY);
        result.bottom = Math.max(result.bottom, sceneY);
      }
      return result;
    };

    for (const size of SIZES) {
      const layout = sceneLayout(size.width, size.height);

      for (const body of [0, 0.25, 0.5, 0.75, 1]) {
        // Ноги отстают от корпуса, поэтому срыв может застигнуть любую пару высот.
        for (const legs of [0, 0.5, 1]) {
          for (let step = 0; step <= 20; step += 1) {
            const progress = step / 20;
            const box = drawn(layout, fallingPose({ body, legs }, progress), progress);

            expect(box.left).toBeGreaterThanOrEqual(SIDE_PADDING);
            expect(box.right).toBeLessThanOrEqual(size.width - SIDE_PADDING);
            expect(box.top).toBeGreaterThanOrEqual(0);
            expect(box.bottom).toBeLessThanOrEqual(size.height);
          }
        }
      }
    }
  });

  it("turns around the hips and slides to centre the lying figure", () => {
    const layout = sceneLayout(480, 360);
    const pose = figurePose(0.6);
    const landed = fallTransform(layout, pose, 1);
    // Кисти за головой дальше от таза, чем стопы: чтобы фигурка легла по центру, таз уезжает влево.
    const expectedShift =
      -((FIGURE_EXTENT.lyingToHead - FIGURE_EXTENT.lyingToFeet) / 2) * layout.scale;

    expect(landed.pivotY).toBe(pose.hip[0].y);
    expect(landed.pivotY).toBe(pose.hip[1].y);
    expect(landed.dx).toBeCloseTo(expectedShift, 6);
    expect(landed.dx).toBeLessThan(0);
  });

  it("clamps the fall progress to 0…1", () => {
    const layout = sceneLayout(480, 360);
    const pose = figurePose(0.5);

    expect(fallTransform(layout, pose, -1)).toEqual(fallTransform(layout, pose, 0));
    expect(fallTransform(layout, pose, 2)).toEqual(fallTransform(layout, pose, 1));
    expect(fallTransform(layout, pose, Number.NaN)).toEqual(fallTransform(layout, pose, 0));
  });
});

describe("fallingPose", () => {
  const lift = { body: 0.6, legs: 0.3 };

  it("starts from the pose the figure had when it lost its grip", () => {
    expect(fallingPose(lift, 0)).toEqual(figurePose(lift.body, lift.legs));
  });

  it("ends in the hang pose with the hands brought together over the head", () => {
    expect(fallingPose(lift, 1)).toEqual(figurePose(0, 0, FIGURE.shoulderX));
  });

  it("brings the hands in and lets the body down as the fall goes on", () => {
    const halfway = fallingPose(lift, 0.5);

    expect(halfway.hand[1].x).toBeLessThan(FIGURE.handX);
    expect(halfway.hand[1].x).toBeGreaterThan(FIGURE.shoulderX);
    expect(halfway.shoulder[0].y).toBeGreaterThan(figurePose(lift.body).shoulder[0].y);
  });
});

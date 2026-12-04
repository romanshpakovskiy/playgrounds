import { describe, expect, it } from "vitest";

import { FIGURE, FIGURE_EXTENT, figurePose, torsoLength, type FigurePose, type Point } from "./figure";

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Векторное произведение: насколько точка `elbow` уходит с прямой `from`→`to`. */
const offLine = (from: Point, to: Point, elbow: Point): number =>
  (to.x - from.x) * (elbow.y - from.y) - (to.y - from.y) * (elbow.x - from.x);

const LIFTS = Array.from({ length: 101 }, (_, index) => index / 100);
const LEG_LIFTS = [0, 0.25, 0.5, 0.75, 1];

/** Все точки скелета. */
const pointsOf = (pose: FigurePose): Point[] =>
  [
    pose.head,
    pose.shoulder,
    pose.elbow,
    pose.hand,
    pose.hip,
    pose.knee,
    pose.foot,
  ].flat();

/** Левая половина — зеркальное отражение правой. */
const expectSymmetric = (pose: FigurePose): void => {
  for (const limb of [pose.shoulder, pose.elbow, pose.hand, pose.hip, pose.knee, pose.foot]) {
    expect(limb[0].x).toBeCloseTo(-limb[1].x, 10);
    expect(limb[0].y).toBeCloseTo(limb[1].y, 10);
  }
  expect(pose.head.x).toBeCloseTo(0, 10);
};

describe("figurePose: hands", () => {
  it("keeps both hands on the bar at every height", () => {
    for (const lift of LIFTS) {
      for (const legsLift of LEG_LIFTS) {
        const { hand } = figurePose(lift, legsLift);

        expect(hand[0].x).toBeCloseTo(-FIGURE.handX, 10);
        expect(hand[1].x).toBeCloseTo(FIGURE.handX, 10);
        expect(hand[0].y).toBe(0);
        expect(hand[1].y).toBe(0);
      }
    }
  });
});

describe("figurePose: hands", () => {
  it("can narrow the grip once the figure has let go of the bar", () => {
    const narrow = figurePose(0, 0, FIGURE.shoulderX);

    expect(narrow.hand[0].x).toBeCloseTo(-FIGURE.shoulderX, 10);
    expect(narrow.hand[1].x).toBeCloseTo(FIGURE.shoulderX, 10);
    // Кости не растягиваются.
    for (const side of [0, 1] as const) {
      expect(distance(narrow.elbow[side], narrow.hand[side])).toBeCloseTo(FIGURE.forearm, 6);
    }
    // Неразумная ширина хвата не ломает позу.
    expect(figurePose(0, 0, -5).hand[1].x).toBe(0);
    expect(figurePose(0, 0, Number.NaN).hand[1].x).toBe(FIGURE.handX);
  });
});

describe("figurePose: arms", () => {
  it("are straight in the hang", () => {
    const { shoulder, elbow, hand } = figurePose(0);

    for (const side of [0, 1] as const) {
      expect(distance(shoulder[side], elbow[side])).toBeCloseTo(FIGURE.upperArm, 6);
      expect(distance(elbow[side], hand[side])).toBeCloseTo(FIGURE.forearm, 6);
      expect(distance(shoulder[side], hand[side])).toBeCloseTo(
        FIGURE.upperArm + FIGURE.forearm,
        6,
      );
      expect(Math.abs(offLine(shoulder[side], hand[side], elbow[side]))).toBeLessThan(1e-6);
    }
  });

  it("keeps the bone lengths at every height", () => {
    for (const lift of LIFTS) {
      const { shoulder, elbow, hand } = figurePose(lift);

      for (const side of [0, 1] as const) {
        expect(distance(shoulder[side], elbow[side])).toBeCloseTo(FIGURE.upperArm, 6);
        expect(distance(elbow[side], hand[side])).toBeCloseTo(FIGURE.forearm, 6);
      }
    }
  });

  it("bends the elbows outward as soon as the pull-up starts", () => {
    // У самой перекладины локти уже уходят вниз — это проверяет следующий тест.
    for (const lift of [0.2, 0.4, 0.6, 0.8]) {
      const { elbow, shoulder } = figurePose(lift);

      // Правый локоть — правее кисти и плеча, левый — левее.
      expect(elbow[1].x).toBeGreaterThan(FIGURE.handX);
      expect(elbow[1].x).toBeGreaterThan(shoulder[1].x);
      expect(elbow[0].x).toBeLessThan(-FIGURE.handX);
      expect(elbow[0].x).toBeLessThan(shoulder[0].x);
    }
  });

  it("turns the elbows down below the shoulders at the top", () => {
    const { elbow, shoulder } = figurePose(1);

    for (const side of [0, 1] as const) {
      expect(elbow[side].y).toBeGreaterThan(shoulder[side].y);
      // Плечи мальчика близко к кистям, поэтому локоть выходит наружу меньше, чем у «Кругляша»:
      // больше чем на полтолщины руки, но остаётся между плечом и кистью.
      expect(Math.abs(elbow[side].x)).toBeGreaterThan(FIGURE.shoulderX + FIGURE.arm / 2);
      expect(Math.abs(elbow[side].x)).toBeLessThan(FIGURE.handX);
    }
  });

  it("bends the arms most in the middle of the movement", () => {
    const bend = (lift: number): number =>
      Math.abs(offLine(figurePose(lift).shoulder[1], figurePose(lift).hand[1], figurePose(lift).elbow[1]));

    expect(bend(0)).toBeLessThan(1e-6);
    expect(bend(0.5)).toBeGreaterThan(bend(0.1));
    expect(bend(0.5)).toBeGreaterThan(bend(0.9));
    expect(bend(0.5)).toBeGreaterThan(bend(1));
  });
});

describe("figurePose: head", () => {
  it("clears the bar by the configured margin at the top", () => {
    const { head } = figurePose(1);

    expect(head.y + FIGURE.headRy).toBeCloseTo(-FIGURE.chinClearance, 6);
    expect(head.y + FIGURE.headRy).toBeLessThan(0);
  });

  it("hangs with the chin far below the bar and the head clear of the hands", () => {
    const { head } = figurePose(0);

    // Голова мальчика большая: макушка чуть поднимается над перекладиной, но подбородок
    // остаётся далеко снизу, и голова не наезжает на кисти.
    expect(head.y + FIGURE.headRy).toBeGreaterThan(FIGURE.headRy);
    expect(head.x + FIGURE.headRx).toBeLessThan(FIGURE.handX - FIGURE.handR);
  });

  it("rises continuously with the lift", () => {
    let previous = Number.POSITIVE_INFINITY;

    for (const lift of LIFTS) {
      const { head } = figurePose(lift);
      expect(head.y).toBeLessThan(previous);
      previous = head.y;
    }
  });

  it("sits on the neck above the shoulders at every height", () => {
    for (const lift of LIFTS) {
      const { head, shoulder } = figurePose(lift);

      expect(shoulder[1].y - (head.y + FIGURE.headRy)).toBeCloseTo(FIGURE.neck, 6);
      expect(head.x).toBeCloseTo(0, 10);
    }
  });
});

describe("figurePose: body", () => {
  it("keeps the leg lengths at every height", () => {
    for (const lift of LIFTS) {
      for (const legsLift of LEG_LIFTS) {
        const { hip, knee, foot } = figurePose(lift, legsLift);

        for (const side of [0, 1] as const) {
          expect(distance(hip[side], knee[side])).toBeCloseTo(FIGURE.thigh, 6);
          expect(distance(knee[side], foot[side])).toBeCloseTo(FIGURE.shin, 6);
          // Кости идут вниз: колено ниже таза, стопа ниже колена.
          expect(knee[side].y).toBeGreaterThan(hip[side].y);
          expect(foot[side].y).toBeGreaterThan(knee[side].y);
        }
      }
    }
  });

  it("stretches the torso while the legs lag behind and squashes it while they run ahead", () => {
    // Размах растяжения — SPINE_STRETCH в figure.ts, на единицу отставания.
    const STRETCH_PER_UNIT = 7;

    for (const lift of LIFTS) {
      expect(torsoLength(figurePose(lift))).toBeCloseTo(FIGURE.torso, 6);

      for (const legsLift of LEG_LIFTS) {
        const length = torsoLength(figurePose(lift, legsLift));

        if (legsLift < lift) {
          expect(length).toBeGreaterThan(FIGURE.torso);
        }
        if (legsLift > lift) {
          expect(length).toBeLessThan(FIGURE.torso);
        }
        expect(Math.abs(length - FIGURE.torso)).toBeLessThanOrEqual(STRETCH_PER_UNIT + 1e-6);
      }
    }
  });

  it("is left-right symmetric when the legs do not lag", () => {
    for (const lift of LIFTS) {
      expectSymmetric(figurePose(lift));
    }
  });

  it("returns finite coordinates at every height", () => {
    for (const lift of LIFTS) {
      for (const legsLift of LEG_LIFTS) {
        for (const point of pointsOf(figurePose(lift, legsLift))) {
          expect(Number.isFinite(point.x)).toBe(true);
          expect(Number.isFinite(point.y)).toBe(true);
        }
      }
    }
  });

  it("fits the declared extent at every height, head edges included", () => {
    for (const lift of LIFTS) {
      for (const legsLift of LEG_LIFTS) {
        const pose = figurePose(lift, legsLift);

        expect(pose.head.y - FIGURE.headRy).toBeGreaterThanOrEqual(-FIGURE_EXTENT.aboveBar - 1e-6);
        expect(pose.head.y + FIGURE.headRy).toBeLessThanOrEqual(FIGURE_EXTENT.belowBar);
        expect(pose.head.x + FIGURE.headRx).toBeLessThanOrEqual(FIGURE_EXTENT.halfWidth);
        for (const point of pointsOf(pose)) {
          // Небольшой допуск — на накопление ошибки округления.
          expect(point.y).toBeGreaterThanOrEqual(-FIGURE_EXTENT.aboveBar - 1e-6);
          expect(point.y).toBeLessThanOrEqual(FIGURE_EXTENT.belowBar + 1e-6);
          expect(Math.abs(point.x)).toBeLessThanOrEqual(FIGURE_EXTENT.halfWidth);
        }
      }
    }
  });

  it("is tight: the declared extent is reached at the hang and at the top", () => {
    const hang = figurePose(0);
    const top = figurePose(1);

    // Точки скелета — центры суставов; у головы учитываем её верхний край.
    expect(Math.max(...pointsOf(hang).map((point) => point.y))).toBeCloseTo(FIGURE_EXTENT.belowBar, 6);
    expect(top.head.y - FIGURE.headRy).toBeCloseTo(-FIGURE_EXTENT.aboveBar, 6);
    // Самые широкие — локти в середине движения; declared extent включает толщину руки и обводку.
    const widest = Math.max(...LIFTS.map((lift) => Math.abs(figurePose(lift).elbow[1].x)));
    const outerEdge = widest + FIGURE.arm / 2 + FIGURE.outline / 2;
    expect(outerEdge).toBeLessThanOrEqual(FIGURE_EXTENT.halfWidth);
    expect(FIGURE_EXTENT.halfWidth - outerEdge).toBeLessThan(4);
  });
});

describe("figurePose: legs", () => {
  it("tucks the legs slightly as the body rises", () => {
    const hang = figurePose(0);
    const top = figurePose(1);
    // Расстояние от таза до стопы по вертикали: на вершине ноги чуть поджаты.
    const legDrop = (pose: FigurePose, side: 0 | 1): number => pose.foot[side].y - pose.hip[side].y;

    expect(legDrop(hang, 0)).toBeCloseTo(legDrop(hang, 1), 6);
    expect(legDrop(top, 1)).toBeLessThan(legDrop(hang, 1) - 5);
    expect(legDrop(top, 1)).toBeGreaterThan(FIGURE.thigh + FIGURE.shin - 12);
    expect(top.knee[1].x).toBeGreaterThan(hang.knee[1].x);
  });

  it("lets the legs trail behind the body while it moves", () => {
    const lift = 0.6;
    const trailing = figurePose(lift, lift / 2);
    const inSync = figurePose(lift);

    // Ноги отстают: остаются ниже и чуть смещаются в сторону.
    expect(trailing.foot[1].y).toBeGreaterThan(inSync.foot[1].y);
    expect(trailing.foot[0].y).toBeGreaterThan(inSync.foot[0].y);
    expect(trailing.hip[0].x + trailing.hip[1].x).toBeLessThan(0);
    expect(inSync.hip[0].x + inSync.hip[1].x).toBe(0);
  });

  it("does not sway when the legs move in sync", () => {
    for (const lift of LIFTS) {
      const { hip } = figurePose(lift);

      expect(hip[0].x).toBeCloseTo(-FIGURE.hipX, 10);
      expect(hip[1].x).toBeCloseTo(FIGURE.hipX, 10);
    }
  });
});

describe("figurePose: out-of-range input", () => {
  it("clamps the heights to 0…1", () => {
    expect(figurePose(-1)).toEqual(figurePose(0));
    expect(figurePose(2)).toEqual(figurePose(1));
    expect(figurePose(Number.NaN)).toEqual(figurePose(0));
    expect(figurePose(0.5, -3)).toEqual(figurePose(0.5, 0));
    expect(figurePose(0.5, 7)).toEqual(figurePose(0.5, 1));
  });
});

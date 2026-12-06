import { expect, test, type Page } from "@playwright/test";

import { STARTING_GRIP, TIMING, cycleDuration } from "../app/game/engine";
import { BLINK } from "../app/game/expression";
import { BEST_SCORE_KEY } from "../app/game/storage";

/**
 * Игра «Подтягивания» (/game): e2e с детерминированным временем.
 *
 * Часы страницы заменяются page.clock. Страница загружается при идущих часах, затем время
 * останавливается и продвигается только вызовами runFor — реальных ожиданий нет.
 */

/** Начало отсчёта часов страницы. */
const START = new Date("2026-11-27T10:00:00Z");
/** Момент остановки: с запасом больше любой загрузки страницы. */
const PAUSED_AT = new Date(START.getTime() + 60_000);
/** Момент остановки после перезагрузки: позже любого раунда в тесте. */
const RELOADED_AT = new Date(START.getTime() + 30 * 60_000);

/** Кадр анимации: состояние доходит до «сейчас» не позднее следующего кадра. */
const FRAME_MS = 16;
/** Шаг, которым измеряется длительность цикла по экрану. */
const STEP_MS = 5;
/** Запас на кадр и округления. */
const EPS_MS = FRAME_MS + STEP_MS;

const SCENE_NAME = "Сцена с турником: нажмите, чтобы человечек подтянулся";

const scene = (page: Page) => page.getByTestId("game-scene");
const scoreValue = (page: Page) => page.getByTestId("game-score-value");
const fullGrip = (page: Page) =>
  page.locator('[data-testid="game-grip-unit"][data-full="true"]');
const result = (page: Page) => page.getByTestId("game-result");

/** Открывает /game и останавливает часы страницы. */
async function openGame(page: Page) {
  await page.clock.install({ time: START });
  await page.goto("/game");
  await expect(scene(page)).toBeVisible();
  await page.clock.pauseAt(PAUSED_AT);
}

/** Перезагружает /game при идущих часах и останавливает их снова. */
async function reloadGame(page: Page) {
  await page.clock.resume();
  await page.reload();
  await expect(scene(page)).toBeVisible();
  await page.clock.pauseAt(RELOADED_AT);
}

/** Нажатие на сцену: клик мышью по кнопке-сцене. */
const press = (page: Page) => scene(page).click();

/** Выполняет чистые подтягивания: каждое следующее нажатие — после конца цикла. */
async function cleanReps(page: Page, count: number) {
  const before = Number(await scoreValue(page).innerText());
  for (let rep = 1; rep <= count; rep++) {
    await press(page);
    // Циклы только короче первого, поэтому первого цикла хватает с запасом.
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    await expect(scoreValue(page)).toHaveText(String(before + rep));
  }
}

/** Один сбой: нажатие в начале цикла и второе, пока человечек ещё движется. */
async function stumbleOnce(page: Page) {
  await press(page);
  await page.clock.runFor(TIMING.startCycleMs / 4);
  await press(page);
}

/**
 * Доигрывает раунд до итога: `clean` чистых подтягиваний, затем сбои в трёх циклах подряд.
 * Счёт в итоге — `clean + STARTING_GRIP - 1`: первые два цикла со сбоем завершаются
 * подтягиванием, на третьем человечек срывается.
 */
async function playUntilResult(page: Page, clean: number) {
  await cleanReps(page, clean);
  for (let stumbles = 1; stumbles <= STARTING_GRIP; stumbles++) {
    await stumbleOnce(page);
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP - stumbles);
    if (stumbles < STARTING_GRIP) {
      await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    }
  }
  await expect(scene(page)).toHaveAttribute("data-phase", "falling");
  await expect(result(page)).toHaveCount(0);

  await page.clock.runFor(TIMING.fallDurationMs + EPS_MS);
  await expect(scene(page)).toHaveAttribute("data-phase", "fallen");
  await expect(result(page)).toBeVisible();
}

/** Длительность цикла по экрану: сколько прошло от нажатия до возврата в вис. */
async function measureCycleMs(page: Page): Promise<number> {
  await press(page);
  await expect(scene(page)).toHaveAttribute("data-phase", "pulling");
  let elapsed = 0;
  while (elapsed < TIMING.startCycleMs + FRAME_MS * 2) {
    await page.clock.runFor(STEP_MS);
    elapsed += STEP_MS;
    if ((await scene(page).getAttribute("data-phase")) === "hanging") {
      return elapsed;
    }
  }
  throw new Error("Подтягивание не завершилось за самый длинный цикл");
}

/** Цикл завершается на первом кадре после его конца, поэтому измерение чуть больше точного. */
function expectCycle(measured: number, expected: number) {
  expect(measured).toBeGreaterThanOrEqual(expected - STEP_MS);
  expect(measured).toBeLessThanOrEqual(expected + FRAME_MS + STEP_MS);
}

/** Положение головы относительно перекладины, в пикселях окна. */
async function headAgainstBar(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="game-bar"]');
    const head = document.querySelector('[data-testid="game-head"]');
    if (bar === null || head === null) {
      throw new Error("Нет перекладины или головы");
    }
    const headBox = head.getBoundingClientRect();
    return {
      barTop: bar.getBoundingClientRect().top,
      headTop: headBox.top,
      headBottom: headBox.bottom,
    };
  });
}

/** Что не помещается в окно: прокрутка страницы и видимые элементы за краями экрана. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const { innerWidth, innerHeight } = window;
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) {
      problems.push(
        `страница прокручивается: ${root.scrollWidth}x${root.scrollHeight} в окне ${innerWidth}x${innerHeight}`,
      );
    }
    for (const element of document.querySelectorAll("body *")) {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      // Нулевые и скрытые элементы не видны; fixed — служебные слои вне потока страницы.
      if (
        box.width === 0 ||
        box.height === 0 ||
        style.visibility === "hidden" ||
        style.position === "fixed"
      ) {
        continue;
      }
      const outside =
        box.left < -1 ||
        box.top < -1 ||
        box.right > innerWidth + 1 ||
        box.bottom > innerHeight + 1;
      if (outside) {
        problems.push(
          `${element.tagName.toLowerCase()} ${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return problems;
  });
}

/**
 * Насколько персонаж (и звёзды над ним) выходит за края сцены, в пикселях. Сцена обрезает
 * лишнее сама, поэтому по окну этого не видно.
 */
async function figureOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scene = document.querySelector('[data-testid="game-scene"]');
    if (scene === null) {
      throw new Error("Нет сцены");
    }
    const frame = scene.getBoundingClientRect();
    let overflow = 0;
    for (const id of ["game-character", "game-stars"]) {
      const element = document.querySelector(`[data-testid="${id}"]`);
      if (element === null) {
        continue;
      }
      const box = element.getBoundingClientRect();
      overflow = Math.max(
        overflow,
        frame.left - box.left,
        frame.top - box.top,
        box.right - frame.right,
        box.bottom - frame.bottom,
      );
    }
    return overflow;
  });
}

/** Запас на сглаживание краёв: фигура либо внутри сцены, либо торчит меньше пикселя. */
const INSIDE_SCENE = 0.5;

/** Доигрывает до срыва и проверяет фигуру на каждом шаге падения, до земли. */
async function fallInsideScene(page: Page) {
  for (let stumbles = 1; stumbles <= STARTING_GRIP; stumbles++) {
    await stumbleOnce(page);
    if (stumbles < STARTING_GRIP) {
      await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    }
  }
  await expect(scene(page)).toHaveAttribute("data-phase", "falling");
  expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);

  // Падение идёт по диагонали: фигура шире всего в конце поворота. Последний шаг — с запасом
  // на кадр, чтобы раунд успел закрыться.
  for (let step = 0; step <= 10; step += 1) {
    await page.clock.runFor(TIMING.fallDurationMs / 10);
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);
  }
  await expect(scene(page)).toHaveAttribute("data-phase", "fallen");
}

test.describe("game page", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.beforeEach(async ({}, testInfo) => {
    testInfo.setTimeout(60_000);
  });

  test("shows the bar, the hanging figure, counters and a link back to the map", async ({
    page,
  }) => {
    await openGame(page);

    await expect(page.getByRole("heading", { name: "Подтягивания" })).toBeVisible();
    for (const testId of ["game-canvas", "game-figure", "game-head"]) {
      await expect(page.getByTestId(testId)).toBeVisible();
    }
    expect(Number.isFinite((await headAgainstBar(page)).barTop)).toBe(true);
    await expect(scene(page)).toHaveAttribute("data-phase", "hanging");
    await expect(page.getByTestId("game-hint")).toHaveText("Кликни, чтобы подтянуться");
    await expect(scoreValue(page)).toHaveText("0");
    await expect(page.getByTestId("game-best-value")).toHaveText("0");
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP);
    await expect(result(page)).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Открыть карту площадок" }),
    ).toHaveAttribute("href", "/");
  });

  test("scene is a named button; score and stumbles are announced", async ({
    page,
  }) => {
    await openGame(page);

    await expect(page.getByRole("button", { name: SCENE_NAME })).toBeVisible();
    await expect(page.getByTestId("game-grip")).toHaveAttribute("role", "img");
    await expect(page.getByTestId("game-grip")).toHaveAttribute(
      "aria-label",
      "Хват: 3 из 3",
    );
    const announcer = page.getByTestId("game-announcer");
    await expect(announcer).toHaveAttribute("role", "status");
    await expect(announcer).toHaveAttribute("aria-live", "polite");

    await press(page);
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    await expect(announcer).toHaveText("Подтягиваний: 1");

    await press(page);
    await page.clock.runFor(TIMING.startCycleMs / 4);
    await press(page);
    await expect(announcer).toHaveText("Сбой! Хват: 2 из 3");
  });

  test("a press makes the figure pull up; the score grows when it is back down", async ({
    page,
  }) => {
    await openGame(page);
    const hanging = await headAgainstBar(page);

    await press(page);
    await expect(scene(page)).toHaveAttribute("data-phase", "pulling");
    await expect(page.getByTestId("game-hint")).toHaveCount(0);

    // Вершина — в середине цикла.
    await page.clock.runFor(TIMING.startCycleMs / 2);
    await expect(page.getByTestId("game-figure")).toHaveAttribute("data-lift", "1");
    const top = await headAgainstBar(page);
    expect(top.headTop).toBeLessThan(hanging.headTop - 20);
    expect(top.headBottom).toBeLessThanOrEqual(top.barTop);
    await expect(scoreValue(page)).toHaveText("0");

    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);
    await expect(scene(page)).toHaveAttribute("data-phase", "hanging");
    await expect(page.getByTestId("game-figure")).toHaveAttribute("data-lift", "0");
    await expect(scoreValue(page)).toHaveText("1");
  });

  test("an early press is a stumble: one unit of grip per cycle", async ({ page }) => {
    await openGame(page);

    await press(page);
    await page.clock.runFor(TIMING.startCycleMs / 3);
    await press(page);
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP - 1);
    await expect(page.getByTestId("game-grip")).toHaveAttribute(
      "aria-label",
      "Хват: 2 из 3",
    );
    await expect(page.getByTestId("game-stumble")).toHaveText("Сбой!");
    await expect(scoreValue(page)).toHaveText("0");

    // Второй ранний клик в том же цикле срыва не добавляет.
    await page.clock.runFor(100);
    await press(page);
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP - 1);

    // Цикл всё равно завершается подтягиванием.
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    await expect(scoreValue(page)).toHaveText("1");
    await expect(page.getByTestId("game-stumble")).toHaveCount(0);
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP - 1);
  });

  test("each rep makes the next cycle shorter", async ({ page }) => {
    await openGame(page);

    const first = await measureCycleMs(page);
    expectCycle(first, cycleDuration(0));

    // Ещё два чистых подтягивания — следующий цикл четвёртый.
    await cleanReps(page, 2);
    const fourth = await measureCycleMs(page);
    expectCycle(fourth, cycleDuration(3));
    expect(fourth).toBeLessThan(first - 3 * TIMING.cycleStepMs + EPS_MS);
  });

  test("three stumbles end the round and the result names the new record", async ({
    page,
  }) => {
    await openGame(page);
    await playUntilResult(page, 2);

    await expect(page.getByTestId("game-result-score")).toHaveText("Подтягиваний: 4");
    await expect(page.getByTestId("game-result-best")).toHaveText("Рекорд: 4");
    await expect(page.getByTestId("game-result-new-best")).toHaveText("Новый рекорд!");
    await expect(page.getByTestId("game-best-value")).toHaveText("4");
    await expect(page.getByTestId("game-announcer")).toHaveText(
      "Сорвался! Раунд окончен. Подтягиваний: 4. Новый рекорд!",
    );
    expect(
      await page.evaluate((key) => localStorage.getItem(key), BEST_SCORE_KEY),
    ).toBe("4");
  });

  test("«Ещё раз» starts a new round with the score, grip and tempo reset", async ({
    page,
  }) => {
    await openGame(page);
    await playUntilResult(page, 2);

    // Клавиатурный игрок после срыва сразу попадает на кнопку нового раунда.
    await expect(page.getByTestId("game-restart")).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(result(page)).toHaveCount(0);
    await expect(scoreValue(page)).toHaveText("0");
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP);
    await expect(scene(page)).toBeFocused();
    // Рекорд переживает рестарт, темп снова стартовый.
    await expect(page.getByTestId("game-best-value")).toHaveText("4");
    expectCycle(await measureCycleMs(page), cycleDuration(0));
  });

  test("Space drives the game from the scene without double counting", async ({ page }) => {
    await openGame(page);

    // Клик заодно переводит фокус на сцену.
    await press(page);
    await expect(scene(page)).toBeFocused();
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    await expect(scoreValue(page)).toHaveText("1");

    await page.keyboard.press("Space");
    await expect(scene(page)).toHaveAttribute("data-phase", "pulling");
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    // Браузер сам отправляет click после пробела на кнопке — счёт не должен задвоиться.
    await expect(scoreValue(page)).toHaveText("2");
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP);
  });

  test("a held key is ignored: auto-repeat does not count as presses", async ({ page }) => {
    await openGame(page);

    // Playwright помечает второе и третье нажатия удерживаемой клавиши как автоповтор.
    await page.keyboard.down("Space");
    await page.keyboard.down("Space");
    await page.keyboard.down("Space");
    await page.keyboard.up("Space");

    await expect(scene(page)).toHaveAttribute("data-phase", "pulling");
    await expect(fullGrip(page)).toHaveCount(STARTING_GRIP);
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    await expect(scoreValue(page)).toHaveText("1");
  });

  test("the record is stored in the browser and survives a reload", async ({ page }) => {
    await openGame(page);
    await playUntilResult(page, 2);

    await reloadGame(page);
    await expect(page.getByTestId("game-best-value")).toHaveText("4");
    await expect(scoreValue(page)).toHaveText("0");

    // Худший раунд рекордом не становится.
    await playUntilResult(page, 0);
    await expect(page.getByTestId("game-result-score")).toHaveText("Подтягиваний: 2");
    await expect(page.getByTestId("game-result-new-best")).toHaveCount(0);
    await expect(page.getByTestId("game-result-best")).toHaveText("Рекорд: 4");
    expect(
      await page.evaluate((key) => localStorage.getItem(key), BEST_SCORE_KEY),
    ).toBe("4");
  });

  test("the game works when the browser gives no localStorage", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    // Приватный режим или песочница: любое обращение к хранилищу бросает ошибку.
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      });
    });

    await openGame(page);
    await expect(page.getByTestId("game-best-value")).toHaveText("0");

    await playUntilResult(page, 1);
    await expect(page.getByTestId("game-result-score")).toHaveText("Подтягиваний: 3");
    // Рекорд живёт в памяти до конца раунда, хотя сохранить его некуда.
    await expect(page.getByTestId("game-result-new-best")).toHaveText("Новый рекорд!");
    expect(pageErrors).toEqual([]);
  });

  test("nothing leaves the screen before and after the round", async ({ page }) => {
    await openGame(page);
    expect(await layoutProblems(page)).toEqual([]);

    await playUntilResult(page, 1);
    expect(await layoutProblems(page)).toEqual([]);
  });

  test("secondary motion is off under prefers-reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGame(page);

    await expect(scene(page)).toHaveAttribute("data-reduced-motion", "true");
    await press(page);
    await page.clock.runFor(TIMING.startCycleMs / 2);
    await expect(page.getByTestId("game-figure")).toHaveAttribute("data-lift", "1");
    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);
    await expect(scoreValue(page)).toHaveText("1");
  });

  test("the boy follows the game with his face, and tiredness grows with the score", async ({
    page,
  }) => {
    await openGame(page);

    // Внешность по листу: мальчик с растрёпанными волосами и красным носом, без усов и
    // перчаток «Кругляша».
    const character = page.getByTestId("game-character");
    await expect(character).toHaveAttribute("data-look", "boy");
    await expect(page.getByTestId("game-hair")).toBeVisible();
    await expect(page.getByTestId("game-nose")).toBeVisible();
    await expect(page.getByTestId("game-mustache")).toHaveCount(0);
    await expect(scene(page)).toHaveAttribute("data-expression", "idle");
    await expect(scene(page)).toHaveAttribute("data-exhaustion", "0.00");

    // Подъём: сначала усилие, ближе к вершине — ликование.
    await press(page);
    await expect(scene(page)).toHaveAttribute("data-expression", "effort");
    await page.clock.runFor(TIMING.startCycleMs / 2);
    await expect(scene(page)).toHaveAttribute("data-expression", "top");
    await expect(scene(page)).toHaveAttribute("data-exhaustion", "0.00");
    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);
    await expect(scene(page)).toHaveAttribute("data-expression", "idle");
    await expect(scene(page)).toHaveAttribute("data-exhaustion", "0.08");

    // Усталость растёт со счётом; на пределе дрожат руки.
    await cleanReps(page, 10);
    await expect(scene(page)).toHaveAttribute("data-exhaustion", "0.92");
    await expect(page.getByTestId("game-tremble")).toBeVisible();

    // Три сбоя в трёх циклах подряд: испуг, падение, на земле — довольная мина и звёзды.
    for (let stumbles = 1; stumbles <= STARTING_GRIP; stumbles++) {
      await stumbleOnce(page);
      if (stumbles < STARTING_GRIP) {
        await expect(scene(page)).toHaveAttribute("data-expression", "stumble");
        await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
      }
    }
    await expect(scene(page)).toHaveAttribute("data-phase", "falling");
    await expect(scene(page)).toHaveAttribute("data-expression", "falling");
    await page.clock.runFor(TIMING.fallDurationMs + EPS_MS);
    await expect(scene(page)).toHaveAttribute("data-expression", "record");
    const stars = page.getByTestId("game-stars");
    await expect(stars).toBeVisible();
    expect(await stars.evaluate((element) => getComputedStyle(element).animationName)).not.toBe(
      "none",
    );

    // Новый раунд: усталость и звёзды сбрасываются.
    await page.getByTestId("game-restart").click();
    await expect(scene(page)).toHaveAttribute("data-expression", "idle");
    await expect(scene(page)).toHaveAttribute("data-exhaustion", "0.00");
    await expect(page.getByTestId("game-stars")).toHaveCount(0);
    await expect(page.getByTestId("game-tremble")).toHaveCount(0);

    // Раунд хуже рекорда: на земле глазки крестиком, а не довольная мина.
    await playUntilResult(page, 0);
    await expect(scene(page)).toHaveAttribute("data-expression", "fallen");
    await expect(page.getByTestId("game-stars")).toBeVisible();
  });

  test("the boy stays inside the scene: at the top, overworked and all the way down", async ({
    page,
  }) => {
    await openGame(page);
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);

    await press(page);
    await page.clock.runFor(TIMING.startCycleMs / 2);
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);
    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);

    // На пределе сил пот стоит над головой — и на вершине не уходит за край сцены.
    await cleanReps(page, 10);
    await press(page);
    await page.clock.runFor(TIMING.startCycleMs / 2);
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);
    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);

    await fallInsideScene(page);
    await expect(page.getByTestId("game-result")).toBeVisible();
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);
  });

  test("the face follows the game under prefers-reduced-motion; secondary motion stays off", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGame(page);

    await press(page);
    await expect(scene(page)).toHaveAttribute("data-expression", "effort");
    await page.clock.runFor(TIMING.startCycleMs / 2);
    await expect(scene(page)).toHaveAttribute("data-expression", "top");
    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);
    await expect(scene(page)).toHaveAttribute("data-expression", "idle");

    // Дрожание рук — вторичная анимация: его нет, хотя усталость на пределе.
    await cleanReps(page, 10);
    await expect(scene(page)).toHaveAttribute("data-exhaustion", "0.92");
    await expect(page.getByTestId("game-tremble")).toHaveCount(0);

    // Звёзды после падения остаются, но не кружатся.
    await playUntilResult(page, 0);
    await expect(scene(page)).toHaveAttribute("data-expression", "record");
    await expect(page.getByTestId("game-stars")).toHaveCSS("animation-name", "none");
  });

  test("the boy blinks in the hang about once every three and a half seconds", async ({
    page,
  }) => {
    await openGame(page);
    await expect(scene(page)).toHaveAttribute("data-blink", "false");

    // Чуть больше одного периода: глаза закрыты один раз и ненадолго.
    const step = 20;
    let closed = 0;
    for (let elapsed = 0; elapsed < BLINK.periodMs + BLINK.durationMs; elapsed += step) {
      await page.clock.runFor(step);
      closed += (await scene(page).getAttribute("data-blink")) === "true" ? 1 : 0;
    }
    expect(closed).toBeGreaterThanOrEqual(Math.floor(BLINK.durationMs / step) - 1);
    expect(closed).toBeLessThanOrEqual(Math.ceil(BLINK.durationMs / step) + 2);
    await expect(scene(page)).toHaveAttribute("data-expression", "idle");
  });
});

test.describe("game page on a phone", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("a tap starts a pull-up; nothing leaves the screen", async ({ page }) => {
    await openGame(page);
    expect(await layoutProblems(page)).toEqual([]);

    await scene(page).tap();
    await expect(scene(page)).toHaveAttribute("data-phase", "pulling");
    await page.clock.runFor(TIMING.startCycleMs + EPS_MS);
    await expect(scoreValue(page)).toHaveText("1");

    await playUntilResult(page, 0);
    expect(await layoutProblems(page)).toEqual([]);
  });

  test("the boy fits the narrow scene at the top, in the fall and on the ground", async ({
    page,
  }) => {
    await openGame(page);
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);

    await scene(page).tap();
    await page.clock.runFor(TIMING.startCycleMs / 2);
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);
    await page.clock.runFor(TIMING.startCycleMs / 2 + EPS_MS);

    // Лёжа персонаж шире всего: кисти за головой упираются почти в края.
    await fallInsideScene(page);
    await expect(page.getByTestId("game-result")).toBeVisible();
    expect(await figureOverflow(page)).toBeLessThanOrEqual(INSIDE_SCENE);
  });
});

test.describe("links to the game", () => {
  test("the map page and /about link to /game", async ({ page }) => {
    const gameLink = page.getByRole("link", { name: "Играть в «Подтягивания»" });

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(gameLink).toHaveAttribute("href", "/game");

    await page.goto("/about", { waitUntil: "domcontentloaded" });
    await expect(gameLink).toHaveAttribute("href", "/game");
    await expect(gameLink).toHaveText("Играть в «Подтягивания»");
  });
});

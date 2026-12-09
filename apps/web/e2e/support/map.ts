import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Помощники e2e карты: пустой стиль подложки, подмена геолокации, поиск площадки без
 * соседей, открытие карточки кликом по метке и замер контраста.
 */

/**
 * Подложка карты в e2e — пустой стиль из этого модуля: тайлы, спрайты и шрифты всё равно
 * не проверяются, а карта грузится без внешней сети — быстро и одинаково на любой машине.
 */
export const MAP_STYLE = {
  version: 8,
  sources: {},
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#eef2f6" } },
  ],
};

export async function stubMapStyle(page: Page): Promise<void> {
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.request().url().includes("/styles/liberty")
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(MAP_STYLE),
        })
      : route.abort(),
  );
}

/** Положение устройства для теста: заданное, отказ браузера или отсутствие геолокации. */
export type GeolocationStub = "unsupported" | "denied" | { lon: number; lat: number };

/** Подменяет геолокацию браузера до загрузки страницы. */
export async function stubGeolocation(page: Page, stub: GeolocationStub): Promise<void> {
  await page.addInitScript((value) => {
    if (value === "unsupported") {
      Object.defineProperty(navigator, "geolocation", {
        value: undefined,
        configurable: true,
      });
      return;
    }
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (
          success: PositionCallback,
          error: PositionErrorCallback,
        ) => {
          if (value === "denied") {
            error({ code: 1, message: "denied" } as GeolocationPositionError);
            return;
          }
          success({
            coords: {
              latitude: value.lat,
              longitude: value.lon,
              accuracy: 5,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now(),
          } as GeolocationPosition);
        },
        watchPosition: () => 0,
        clearWatch: () => {},
      },
      configurable: true,
    });
  }, stub);
}

export type NearbySite = {
  /** У собственных площадок объекта OSM нет — карточка открывается и для них. */
  externalId: string | null;
  name: string | null;
  location: { lon: number; lat: number };
};

/**
 * Площадка без близких соседей: после «Вы здесь» она окажется ровно в центре карты,
 * и клик по её метке не заденет соседние.
 */
export async function findIsolatedSite(page: Page): Promise<NearbySite> {
  const response = await page.request.get(
    "/api/sites?lon=27.5615&lat=53.9045&radius=10000&limit=100",
  );
  const { sites } = (await response.json()) as { sites: NearbySite[] };
  const site = sites.find((candidate) =>
    sites.every((other) => {
      if (other.externalId === candidate.externalId) {
        return true;
      }
      const dy = (other.location.lat - candidate.location.lat) * 111_000;
      const dx = (other.location.lon - candidate.location.lon) * 64_000;
      // 60 метров — около 21 px на масштабе 15: головки соседних меток не соприкасаются.
      return Math.hypot(dx, dy) > 60;
    }),
  );
  if (!site) {
    throw new Error("В тестовых данных нет площадки без близких соседей");
  }
  return site;
}

/** Открывает карточку площадки кликом по её метке в центре карты. */
/**
 * Открывает карточку площадки кликом по её метке в центре карты. Путь по умолчанию —
 * гостевой «/»; админские сценарии передают «/admin» (сессия уже должна быть в cookie).
 */
export async function openSiteCard(page: Page, site: NearbySite, path = "/"): Promise<void> {
  await stubGeolocation(page, site.location);

  await page.goto(path);
  await page.waitForResponse((url) => url.url().includes("/api/sites/within"));

  // Перелёт к «положению устройства» заканчивается новым запросом площадок.
  const moved = page.waitForResponse(
    (res) => res.url().includes("/api/sites/within") && res.url().includes("limit=500"),
  );
  await page.getByTestId("my-location").click();
  await moved;
  // «Вы здесь» стоит в той же точке, что и метка площадки: убираем его, чтобы клик дошёл до метки.
  await page.getByTestId("my-location").click();
  await expect(page.getByTestId("you-are-here")).toHaveCount(0);
  await page.waitForTimeout(300);

  const canvas = page.locator("canvas.maplibregl-canvas").first();
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error("Канвас карты не найден");
  }
  // Метка-капля остриём стоит в точке площадки: кликаем в головку, на 27 px выше острия.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 27);

  await expect(page.getByTestId("site-card")).toBeVisible();
}

/**
 * Контраст текста элемента к фону под ним (WCAG). Цвета приводит к RGBA холст: он понимает
 * любые CSS-цвета, включая системные и результат color-mix.
 */
export async function contrastOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    type Rgb = [number, number, number];
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Холст недоступен");
    }
    const rgba = (cssColor: string): [...Rgb, number] => {
      context.canvas.width = 1;
      context.canvas.height = 1;
      context.fillStyle = cssColor;
      context.fillRect(0, 0, 1, 1);
      const data = context.getImageData(0, 0, 1, 1).data;
      const [red = 0, green = 0, blue = 0, alpha = 0] = data;
      return [red, green, blue, alpha];
    };
    const luminance = ([red, green, blue]: Rgb) => {
      const channel = (value: number) => {
        const srgb = value / 255;
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
    };
    const ratio = (first: Rgb, second: Rgb) => {
      const high = Math.max(luminance(first), luminance(second));
      const low = Math.min(luminance(first), luminance(second));
      return (high + 0.05) / (low + 0.05);
    };

    const [textRed, textGreen, textBlue] = rgba(getComputedStyle(element).color);
    const text: Rgb = [textRed, textGreen, textBlue];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const [red, green, blue, alpha] = rgba(getComputedStyle(node).backgroundColor);
      if (alpha === 0) {
        continue;
      }
      if (alpha === 255) {
        return ratio(text, [red, green, blue]);
      }
      // Полупрозрачный фон (плашка поверх карты): оцениваем по худшему из непрозрачных подложек.
      const over = (base: number): Rgb => [
        (red * alpha + base * (255 - alpha)) / 255,
        (green * alpha + base * (255 - alpha)) / 255,
        (blue * alpha + base * (255 - alpha)) / 255,
      ];
      return Math.min(ratio(text, over(255)), ratio(text, over(0)));
    }
    throw new Error("У элемента нет фона");
  });
}

/** Прямоугольник элемента: [left, top, right, bottom]. */
export async function rectOf(locator: Locator): Promise<[number, number, number, number]> {
  return locator.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return [left, top, right, bottom];
  });
}

export const overlaps = (
  first: [number, number, number, number],
  second: [number, number, number, number],
) => first[0] < second[2] && second[0] < first[2] && first[1] < second[3] && second[1] < first[3];

/** Накрыт ли элемент чем-то посторонним так, что в него нельзя попасть кликом. */
export async function isCovered(locator: Locator): Promise<boolean> {
  return locator.evaluate((element) => {
    // Ссылка может занимать несколько строк: накрыта, если не попадает ни одна.
    return [...element.getClientRects()].every((rect) => {
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      // Кнопка инструментов разработчика Next.js есть только в dev-режиме — не помеха.
      if (hit?.closest("nextjs-portal")) {
        return false;
      }
      return hit !== element && !element.contains(hit);
    });
  });
}

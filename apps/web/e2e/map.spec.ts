import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Подложка карты в e2e — пустой стиль из этого файла: тайлы, спрайты и шрифты всё равно
 * не проверяются, а карта грузится без внешней сети — быстро и одинаково на любой машине.
 */
const MAP_STYLE = {
  version: 8,
  sources: {},
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#eef2f6" } },
  ],
};

async function stubMapStyle(page: Page): Promise<void> {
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

test.beforeEach(async ({ page }, testInfo) => {
  testInfo.setTimeout(60_000);
  await stubMapStyle(page);
});

test("map page renders canvas and OSM attribution", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("button.maplibregl-ctrl-zoom-in")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /OpenStreetMap/ }).first(),
  ).toBeVisible();
});

/** Прямоугольник элемента: [left, top, right, bottom]. */
async function rectOf(locator: Locator): Promise<[number, number, number, number]> {
  return locator.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return [left, top, right, bottom];
  });
}

const overlaps = (
  first: [number, number, number, number],
  second: [number, number, number, number],
) => first[0] < second[2] && second[0] < first[2] && first[1] < second[3] && second[1] < first[3];

/** Накрыт ли элемент чем-то посторонним так, что в него нельзя попасть кликом. */
async function isCovered(locator: Locator): Promise<boolean> {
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

/** Подпись атрибуции читается: все три ссылки на месте, их не закрывают кнопки управления. */
async function expectAttributionReadable(page: Page): Promise<void> {
  const attribution = page.getByRole("link", { name: /OpenStreetMap/ }).first();
  await expect(attribution).toBeVisible();
  await expect(page.getByRole("link", { name: /OpenMapTiles/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /OpenFreeMap/ })).toBeVisible();
  expect(await isCovered(attribution)).toBe(false);
  expect(
    overlaps(
      await rectOf(page.locator(".map-footer")),
      await rectOf(page.getByTestId("toggle-filters").locator("..")),
    ),
  ).toBe(false);
}

test("map loads sites from /api/sites/within", async ({ page }) => {
  const withinResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/sites/within") && response.status() === 200,
  );

  await page.goto("/");

  const response = await withinResponse;
  const body = await response.json();
  expect(body.sites.length).toBeGreaterThan(0);
});

test("equipment filter sends an equipment query param", async ({ page }) => {
  await page.goto("/");
  await page.waitForResponse((response) =>
    response.url().includes("/api/sites/within"),
  );

  const filterResponse = page.waitForResponse(
    (response) =>
      response.url().includes("equipment=pull_up_bar") &&
      response.status() === 200,
  );

  await page.getByTestId("toggle-filters").click();
  await page.getByRole("button", { name: /Турник/ }).click();
  await filterResponse;
});

test("my location button is visible and has accessible name", async ({ page }) => {
  await page.goto("/");
  const btn = page.getByTestId("my-location");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute("aria-label", "Моё местоположение");
});

test("filters button has accessible name", async ({ page }) => {
  await page.goto("/");
  const btn = page.getByTestId("toggle-filters");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute("aria-label", "Фильтры");
});

/**
 * Нажимает кнопку и возвращает текст системного диалога, который она открыла.
 * Обработчик регистрируется до нажатия: пока диалог не закрыт, клик не завершается.
 */
async function clickAndReadDialog(page: Page, testId: string): Promise<string> {
  const message = new Promise<string>((resolve) => {
    page.once("dialog", (dialog) => {
      resolve(dialog.message());
      void dialog.dismiss();
    });
  });
  await page.getByTestId(testId).click();
  return message;
}

test("geolocation unsupported shows alert", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: undefined,
      configurable: true,
    });
  });

  await page.goto("/");
  const message = await clickAndReadDialog(page, "my-location");
  expect(message).toContain("не поддерживается");
});

test("geolocation denied shows alert without logging coordinates", async ({ page }) => {
  const logs: string[] = [];
  page.on("console", (msg) => logs.push(`${msg.type()}: ${msg.text()}`));

  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (
          _success: PositionCallback,
          error: PositionErrorCallback,
        ) => error({ code: 1, message: "denied" } as GeolocationPositionError),
        watchPosition: () => 0,
        clearWatch: () => {},
      },
      configurable: true,
    });
  });

  await page.goto("/");
  const message = await clickAndReadDialog(page, "my-location");
  expect(message).toContain("Не удалось получить");

  // Координаты устройства не должны попадать в логи (приватность).
  expect(logs.some((l) => l.includes("latitude") || l.includes("longitude"))).toBe(false);
});

test("geolocation success flies to device location", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (success: PositionCallback) =>
          success({
            coords: {
              latitude: 53.9,
              longitude: 27.56,
              accuracy: 10,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
            },
            timestamp: Date.now(),
          } as GeolocationPosition),
        watchPosition: () => 0,
        clearWatch: () => {},
      },
      configurable: true,
    });
  });

  await page.goto("/");
  await page.waitForResponse((response) =>
    response.url().includes("/api/sites/within"),
  );

  // Клик не должен вызывать alert — геолокация успешна.
  let dialogFired = false;
  page.on("dialog", () => {
    dialogFired = true;
  });
  await page.getByTestId("my-location").click();
  await page.waitForTimeout(500);
  expect(dialogFired).toBe(false);
});

test("map shows loading state on initial fetch", async ({ page }) => {
  // Ответ API задерживаем: локально он приходит быстрее, чем индикатор успевает увидеть.
  let releaseResponse: () => void = () => {};
  const released = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await page.route("**/api/sites/within**", async (route) => {
    await released;
    await route.continue();
  });

  await page.goto("/");
  // Карта делает первый запрос после загрузки стиля.
  await expect(page.getByTestId("map-status-loading")).toBeVisible({ timeout: 20_000 });

  releaseResponse();
  await expect(page.getByTestId("map-status-loading")).toHaveCount(0);
  await expect(page.locator("canvas")).toBeVisible();
});

test("map shows empty state when no sites found", async ({ page }) => {
  // Перехватываем API и возвращаем пустой массив.
  await page.route("**/api/sites/within**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ sites: [] }),
    }),
  );

  await page.goto("/");
  await expect(page.getByTestId("map-status-empty")).toBeVisible({ timeout: 10000 });
});

test("map shows error state when API fails", async ({ page }) => {
  await page.route("**/api/sites/within**", (route) =>
    route.fulfill({ status: 500 }),
  );

  await page.goto("/");
  await expect(page.getByTestId("map-status-error")).toBeVisible({ timeout: 10000 });
});

test("map explains itself when its style cannot load", async ({ page }) => {
  // Сервер подложки недоступен: карта не должна оставаться молчаливо пустой.
  await page.route("https://tiles.openfreemap.org/styles/liberty", (route) => route.abort());

  await page.goto("/");

  const notice = page.getByTestId("map-status-map-error");
  await expect(notice).toBeVisible({ timeout: 10_000 });
  await expect(notice).toContainText("Карта не загрузилась");
  await expect(notice.getByRole("link", { name: "Обновить страницу" })).toHaveAttribute(
    "href",
    "/",
  );
});

test.describe("responsive viewports", () => {
  for (const [name, viewport] of [
    ["mobile-360x800", { width: 360, height: 800 }],
    ["tablet-768x1024", { width: 768, height: 1024 }],
    ["desktop-1440x900", { width: 1440, height: 900 }],
  ] as const) {
    test(`map fills screen without horizontal overflow at ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/");

      await expect(page.locator("canvas")).toBeVisible();

      // Нет горизонтального overflow.
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

      // Кнопки управления видимы и не перекрыты.
      await expect(page.getByTestId("toggle-filters")).toBeVisible();
      await expect(page.getByTestId("my-location")).toBeVisible();

      await expectAttributionReadable(page);

      // Панель фильтров открывается на экране, а не под ним — на любой ширине.
      await page.getByTestId("toggle-filters").click();
      await expect(page.getByTestId("equipment-filter")).toBeInViewport();

      // Рядом с боковой панелью подпись атрибуции помещается в оставшуюся ширину.
      // (На телефоне её закрывает нижняя шторка фильтров.)
      if (viewport.width >= 768) {
        await expectAttributionReadable(page);
      }
    });
  }
});

test("attribution stays readable on a touch phone", async ({ browser }) => {
  // На сенсорном устройстве встроенная атрибуция MapLibre разворачивается на всю ширину
  // и закрывала нашу подпись.
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await stubMapStyle(page);
  await page.goto("/");

  await expect(page.locator("canvas")).toBeVisible();
  await expectAttributionReadable(page);
  await context.close();
});

type NearbySite = {
  externalId: string;
  name: string | null;
  location: { lon: number; lat: number };
};

/** Площадка без близких соседей: после «Моё местоположение» она окажется ровно в центре карты. */
async function findIsolatedSite(page: Page): Promise<NearbySite> {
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
      return Math.hypot(dx, dy) > 40;
    }),
  );
  if (!site) {
    throw new Error("В тестовых данных нет площадки без близких соседей");
  }
  return site;
}

/** Кликает площадку в центре карты — открываются попап и панель «Детали площадки». */
async function openSiteDetails(page: Page, site: NearbySite): Promise<void> {
  await page.addInitScript(
    ([lon, lat]) => {
      Object.defineProperty(navigator, "geolocation", {
        value: {
          getCurrentPosition: (success: PositionCallback) =>
            success({
              coords: { latitude: lat, longitude: lon, accuracy: 5 },
              timestamp: Date.now(),
            } as GeolocationPosition),
          watchPosition: () => 0,
          clearWatch: () => {},
        },
        configurable: true,
      });
    },
    [site.location.lon, site.location.lat] as const,
  );

  await page.goto("/");
  await page.waitForResponse((url) => url.url().includes("/api/sites/within"));

  // Перелёт к «положению устройства» заканчивается новым запросом площадок.
  const moved = page.waitForResponse(
    (res) => res.url().includes("/api/sites/within") && res.url().includes("limit=500"),
  );
  await page.getByTestId("my-location").click();
  await moved;
  await page.waitForTimeout(400);

  const canvas = page.locator("canvas.maplibregl-canvas").first();
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error("Канвас карты не найден");
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(
    page.getByRole("heading", { name: site.name ?? "Без названия" }),
  ).toBeVisible();
}

/**
 * Контраст текста элемента к фону под ним (WCAG). Цвета приводит к RGBA холст: он понимает
 * любые CSS-цвета, включая системные и результат color-mix.
 */
async function contrastOf(locator: Locator): Promise<number> {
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

test("site details offer routes and the OSM object, without a report link by default", async ({
  page,
}) => {
  const site = await findIsolatedSite(page);
  await openSiteDetails(page, site);

  await expect(page.getByTestId("route-yandex")).toHaveAttribute(
    "href",
    `https://yandex.ru/maps/?rtext=~${site.location.lat}%2C${site.location.lon}&rtt=pd`,
  );
  await expect(page.getByTestId("route-twogis")).toHaveAttribute(
    "href",
    `https://2gis.by/minsk?m=${site.location.lon}%2C${site.location.lat}%2C17`,
  );
  await expect(page.getByTestId("route-google")).toHaveAttribute(
    "href",
    `https://www.google.com/maps/search/?api=1&query=${site.location.lat},${site.location.lon}`,
  );
  await expect(page.getByTestId("osm-link")).toHaveAttribute(
    "href",
    `https://www.openstreetmap.org/${site.externalId}`,
  );
  // Ссылки карточки должны быть на экране, а не под ним.
  await expect(page.getByTestId("route-yandex")).toBeInViewport();
  await expect(page.getByTestId("osm-link")).toBeInViewport();

  // Боковая панель не накрывает заголовок карты и ссылку на игру: они отступают вправо.
  const edges = await page.evaluate(() => {
    const rect = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect();
    return {
      panelRight: rect("aside")?.right ?? 0,
      headerLeft: Math.min(
        rect(".page-title")?.left ?? Infinity,
        rect('[data-testid="game-link"]')?.left ?? Infinity,
      ),
    };
  });
  expect(edges.headerLeft).toBeGreaterThanOrEqual(edges.panelRight);

  // Подпись атрибуции тоже остаётся видимой рядом с панелью.
  expect(
    overlaps(await rectOf(page.locator(".map-footer")), await rectOf(page.locator("aside"))),
  ).toBe(false);
  await expectAttributionReadable(page);
  // Без адреса для обращений кнопки нет: сообщение должно уходить в настоящее место.
  await expect(page.getByTestId("report-link")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`title, popup and site details stay readable in ${colorScheme} color scheme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const site = await findIsolatedSite(page);
    await openSiteDetails(page, site);

    // Текст следует за темой устройства только вместе с фоном: белый на белом нечитаем.
    for (const target of [
      page.locator(".page-title"),
      page.locator(".maplibregl-popup-content strong"),
      page.getByRole("heading", { name: site.name ?? "Без названия" }),
    ]) {
      expect(await contrastOf(target)).toBeGreaterThanOrEqual(4.5);
    }
  });
}

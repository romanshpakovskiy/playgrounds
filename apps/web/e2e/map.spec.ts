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

/** Положение устройства для теста: заданное, отказ браузера или отсутствие геолокации. */
type GeolocationStub = "unsupported" | "denied" | { lon: number; lat: number };

/** Подменяет геолокацию браузера до загрузки страницы. */
async function stubGeolocation(page: Page, stub: GeolocationStub): Promise<void> {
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

/** Следит за системными диалогами: карта объясняется на странице, а не через alert. */
async function trackSystemDialogs(page: Page): Promise<() => boolean> {
  let fired = false;
  page.on("dialog", (dialog) => {
    fired = true;
    void dialog.dismiss();
  });
  return () => fired;
}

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

test("brand plaque and map controls sit along the top edge", async ({ page }) => {
  await page.goto("/");

  // Слева сверху — плашка «Playgrounds» со значком турника, рядом ссылка на игру.
  const brand = page.getByTestId("map-brand");
  await expect(brand).toContainText("Playgrounds");
  await expect(brand.locator("svg")).toBeVisible();
  const brandRect = await rectOf(brand);
  expect(brandRect[0]).toBeLessThan(40);
  expect(brandRect[1]).toBeLessThan(40);
  const gameRect = await rectOf(page.getByTestId("game-link"));
  expect(gameRect[0]).toBeGreaterThanOrEqual(brandRect[2]);

  // Справа сверху — друг под другом кнопки местоположения (48×48) и фильтров.
  const myLocation = page.getByTestId("my-location");
  await expect(myLocation).toHaveAttribute("aria-label", "Показать моё местоположение");
  await expect(myLocation).toHaveAttribute("aria-pressed", "false");
  const filters = page.getByTestId("toggle-filters");
  await expect(filters).toHaveAttribute("aria-label", "Фильтры");

  const viewportWidth = page.viewportSize()?.width ?? 1280;
  const locationRect = await rectOf(myLocation);
  const filterRect = await rectOf(filters);
  for (const [left, top, right, bottom] of [locationRect, filterRect]) {
    expect(Math.round(right - left)).toBe(48);
    expect(Math.round(bottom - top)).toBe(48);
    expect(top).toBeLessThan(80);
    expect(viewportWidth - right).toBeLessThanOrEqual(20);
  }
  expect(overlaps(locationRect, filterRect)).toBe(false);
  // Левая часть ряда — плашка и ссылка на игру — не заезжает на кнопки.
  expect(overlaps(brandRect, locationRect)).toBe(false);
  expect(overlaps(gameRect, filterRect)).toBe(false);
});

test("geolocation unsupported explains itself on the page instead of a system dialog", async ({
  page,
}) => {
  await stubGeolocation(page, "unsupported");
  const dialogFired = await trackSystemDialogs(page);

  await page.goto("/");
  await page.getByTestId("my-location").click();

  const notice = page.getByTestId("map-geolocation-error");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("не поддерживается");
  expect(await isCovered(notice)).toBe(false);
  expect(dialogFired()).toBe(false);
  await expect(page.getByTestId("my-location")).toHaveAttribute("aria-pressed", "false");
});

test("geolocation denied explains itself on the page without logging coordinates", async ({
  page,
}) => {
  const logs: string[] = [];
  page.on("console", (msg) => logs.push(`${msg.type()}: ${msg.text()}`));
  await stubGeolocation(page, "denied");
  const dialogFired = await trackSystemDialogs(page);

  await page.goto("/");
  await page.getByTestId("my-location").click();

  const notice = page.getByTestId("map-geolocation-error");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Не удалось получить");
  expect(dialogFired()).toBe(false);

  // Координаты устройства не должны попадать в логи (приватность).
  expect(logs.some((l) => l.includes("latitude") || l.includes("longitude"))).toBe(false);
});

test("my location shows the You are here marker and a second tap removes it", async ({
  page,
}) => {
  await stubGeolocation(page, { lon: 27.56, lat: 53.9 });
  const dialogFired = await trackSystemDialogs(page);

  await page.goto("/");
  await page.waitForResponse((response) =>
    response.url().includes("/api/sites/within"),
  );
  await page.getByTestId("my-location").click();

  const marker = page.getByTestId("you-are-here");
  await expect(marker).toBeVisible();
  await expect(marker).toHaveText("Вы здесь");
  await expect(page.getByTestId("my-location")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("my-location").click();

  await expect(marker).toHaveCount(0);
  await expect(page.getByTestId("my-location")).toHaveAttribute("aria-pressed", "false");
  expect(dialogFired()).toBe(false);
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

const VIEWPORTS = [
  ["mobile-360x800", { width: 360, height: 800 }],
  ["tablet-768x1024", { width: 768, height: 1024 }],
  ["desktop-1280x820", { width: 1280, height: 820 }],
  ["desktop-1440x900", { width: 1440, height: 900 }],
] as const;

test.describe("responsive viewports", () => {
  for (const [name, viewport] of VIEWPORTS) {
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

      if (viewport.width >= 768) {
        // Боковая панель не накрывает плашку и ссылку на игру: верхний ряд отступает вправо.
        const edges = await page.evaluate(() => {
          const rect = (selector: string) =>
            document.querySelector(selector)?.getBoundingClientRect();
          return {
            panelRight: rect("aside")?.right ?? 0,
            headerLeft: Math.min(
              rect('[data-testid="map-brand"]')?.left ?? Infinity,
              rect('[data-testid="game-link"]')?.left ?? Infinity,
            ),
          };
        });
        expect(edges.headerLeft).toBeGreaterThanOrEqual(edges.panelRight);

        // Рядом с боковой панелью подпись атрибуции помещается в оставшуюся ширину.
        await expectAttributionReadable(page);
      }
    });
  }

  // Размеры из критерия задачи: телефон и экран прототипа.
  for (const [name, viewport] of [
    VIEWPORTS[0],
    VIEWPORTS[2],
  ] as const) {
    test(`filters, location button and attribution stay clear of the site card at ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const site = await findIsolatedSite(page);
      await openSiteCard(page, site);

      const card = page.getByTestId("site-card");
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport();

      await expectAttributionReadable(page);
      for (const control of [
        page.getByTestId("my-location"),
        page.getByTestId("toggle-filters"),
      ]) {
        await expect(control).toBeVisible();
        expect(await isCovered(control)).toBe(false);
        expect(overlaps(await rectOf(control), await rectOf(card))).toBe(false);
      }

      // Карточка справа внизу: прижата к правому краю и не касается верхнего ряда.
      const cardRect = await rectOf(card);
      expect(viewport.width - cardRect[2]).toBeLessThanOrEqual(20);
      expect(cardRect[0]).toBeGreaterThan(0);
      expect(cardRect[1]).toBeGreaterThan(100);
      expect(cardRect[3]).toBeLessThanOrEqual(viewport.height - 12);

      // Подпись атрибуции не заезжает под карточку.
      expect(
        overlaps(await rectOf(page.locator(".map-footer")), cardRect),
      ).toBe(false);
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

/**
 * Площадка без близких соседей: после «Вы здесь» она окажется ровно в центре карты,
 * и клик по её метке не заденет соседние.
 */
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
async function openSiteCard(page: Page, site: NearbySite): Promise<void> {
  await stubGeolocation(page, site.location);

  await page.goto("/");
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

test("a pin click opens the site card at the bottom right", async ({ page }) => {
  const site = await findIsolatedSite(page);
  await openSiteCard(page, site);

  const card = page.getByTestId("site-card");
  await expect(
    card.getByRole("heading", { name: site.name ?? "Без названия" }),
  ).toBeVisible();
  // Карточка — именованный диалог: название площадки.
  await expect(page.getByRole("dialog", { name: site.name ?? "Без названия" })).toBeVisible();
  // Выбранная метка отмечена в состоянии карты: она зелёная и крупнее остальных.
  await expect(page.getByTestId("map-root")).toHaveAttribute(
    "data-selected-site",
    /^[0-9a-f-]{36}$/,
  );

  // У площадки из OpenStreetMap нет описания и адреса — показывается заглушка описания.
  await expect(card).toContainText("Описание не указано.");
  await expect(card).not.toContainText("Маршрут");

  const [left, , right, bottom] = await rectOf(card);
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  expect(viewport.width - right).toBeLessThanOrEqual(20);
  expect(viewport.height - bottom).toBeLessThanOrEqual(20);
  expect(Math.round(right - left)).toBeLessThanOrEqual(360);
  expect(left).toBeGreaterThan(0);

  // Крестик закрывает карточку и снимает выделение.
  await card.getByRole("button", { name: "Закрыть" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("map-root")).toHaveAttribute("data-selected-site", "");
});

test("the details window offers routes and the OSM object, without a report link by default", async ({
  page,
}) => {
  const site = await findIsolatedSite(page);
  await openSiteCard(page, site);
  const name = site.name ?? "Без названия";

  await page.getByTestId("site-card").getByRole("button", { name: "Подробнее" }).click();
  const modal = page.getByTestId("site-modal");

  // Окно «Подробнее» — именованный диалог поверх затемнения; карточка на это время скрыта,
  // и диалог с именем площадки на странице один.
  await expect(modal).toBeVisible();
  await expect(page.getByRole("dialog", { name })).toHaveCount(1);
  await expect(page.getByTestId("site-card")).toHaveCount(0);
  await expect(modal).toContainText("Фото пока нет");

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
  // Ссылки окна должны быть на экране, а не под ним.
  await expect(page.getByTestId("route-yandex")).toBeInViewport();
  await expect(page.getByTestId("osm-link")).toBeInViewport();
  // Без адреса для обращений кнопки нет: сообщение должно уходить в настоящее место.
  await expect(page.getByTestId("report-link")).toHaveCount(0);

  // Esc закрывает окно; карточка возвращается, и фокус встаёт на её кнопку «Подробнее».
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  const detailsButton = page
    .getByTestId("site-card")
    .getByRole("button", { name: "Подробнее" });
  await expect(detailsButton).toBeVisible();
  await expect(detailsButton).toBeFocused();
});

test("sites are reachable from the keyboard: arrows move, Enter opens the card, Esc returns focus", async ({
  page,
}) => {
  await page.goto("/");

  // Метки рисуются на холсте; для клавиатуры и экранных дикторов есть список площадок:
  // одна остановка Tab, стрелки листают площадки, Enter открывает карточку.
  const list = page.getByRole("listbox", { name: "Площадки на карте" });
  const options = list.getByRole("option");
  await expect(options.first()).toBeAttached();
  const root = page.getByTestId("map-root");

  await list.focus();
  await page.keyboard.press("ArrowDown");

  // Активная площадка подсвечена на карте, карточка ещё не открыта.
  const active = list.locator('[aria-selected="true"]');
  const name = (await active.textContent()) ?? "Без названия";
  await expect(root).toHaveAttribute("data-selected-site", /^[0-9a-f-]{36}$/);
  await expect(page.getByTestId("site-card")).toHaveCount(0);

  await page.keyboard.press("Enter");
  const card = page.getByTestId("site-card");
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading", { name })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(root).toHaveAttribute("data-selected-site", "");
  await expect(list).toBeFocused();
});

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

for (const colorScheme of ["light", "dark"] as const) {
  test(`brand, site card and details window stay readable in ${colorScheme} color scheme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const site = await findIsolatedSite(page);
    await openSiteCard(page, site);

    // Текст следует за темой устройства только вместе с фоном: белый на белом нечитаем.
    const card = page.getByTestId("site-card");
    for (const target of [
      page.getByTestId("map-brand"),
      card.getByRole("heading"),
      card.getByText("Описание не указано."),
      card.getByRole("button", { name: "Подробнее" }),
    ]) {
      expect(await contrastOf(target)).toBeGreaterThanOrEqual(4.5);
    }

    await card.getByRole("button", { name: "Подробнее" }).click();
    const modal = page.getByRole("dialog");
    for (const target of [
      modal.getByRole("heading"),
      modal.getByText("Фото пока нет"),
      modal.getByText("Описание не указано."),
      modal.getByText("Адрес не указан"),
      modal.getByTestId("route-yandex"),
    ]) {
      expect(await contrastOf(target)).toBeGreaterThanOrEqual(4.5);
    }
  });
}

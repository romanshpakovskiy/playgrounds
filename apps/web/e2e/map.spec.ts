import { expect, test, type Page } from "@playwright/test";

import {
  contrastOf,
  findIsolatedSite,
  isCovered,
  openSiteCard,
  overlaps,
  rectOf,
  stubGeolocation,
  stubMapStyle,
} from "./support/map";

test.beforeEach(async ({ page }, testInfo) => {
  testInfo.setTimeout(60_000);
  await stubMapStyle(page);
});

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
  expect(await contrastOf(notice)).toBeGreaterThanOrEqual(4.5);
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

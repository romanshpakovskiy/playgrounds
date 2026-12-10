import { closeDb, readProposalForCheck, removePendingProposalForCheck } from "@playgrounds/db";
import { CITIES, PROPOSAL_RULES, SITE_LIMITS } from "@playgrounds/shared";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";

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

/*
 * Отправленная заявка сверяется прямо в базе приложения: публичный API заявок не отдаёт —
 * иначе не проверить, что заявка сохранилась и не попала на карту. Адрес база берёт из `.env`
 * (локально) или из окружения (в CI).
 */
config({ path: "../../.env", quiet: true });

/** PNG 1×1: настоящего файла достаточно, чтобы сервер перекодировал его в WebP. */
const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** Поля заявки для тестов уровня API: точка — центр Минска, в пределах города. */
const proposalData = {
  name: "E2E площадка API",
  description: "Два турника и брусья, резиновое покрытие.",
  address: "ул. E2E, 1",
  location: { lon: CITIES.minsk.center.lon, lat: CITIES.minsk.center.lat },
  equipment: ["pull_up_bar"],
};

/** Человек заполняет форму не спеша и не трогает скрытое поле. */
const humanMultipart = {
  data: JSON.stringify(proposalData),
  [PROPOSAL_RULES.elapsedField]: String(PROPOSAL_RULES.minFillMs + 1000),
  [PROPOSAL_RULES.honeypotField]: "",
};

const MINUTE = 60_000;

/** Центр карты — свободное место: туда кликают, когда выбирают точку. */
const mapCenter = (page: Page) => {
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  return { x: viewport.width / 2, y: viewport.height / 2 };
};

const form = (page: Page) => page.getByTestId("proposal-form");
const submitButton = (page: Page) => page.getByTestId("proposal-submit");
const pointButton = (page: Page) => page.getByTestId("proposal-point");
const draftPin = (page: Page) => page.getByTestId("draft-pin");

/** Остриё метки-черновика: середина нижней грани — там, где кликнули. */
const tipOf = async (locator: Locator): Promise<{ x: number; y: number }> => {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("Метка-черновик не найдена");
  }
  return { x: box.x + box.width / 2, y: box.y + box.height };
};

/**
 * Форма скрыта, пока идёт выбор точки. Окно при этом остаётся на странице закрытым —
 * заполненное переживает выбор, — поэтому проверяем и видимость, и атрибут open.
 */
async function expectFormHidden(page: Page): Promise<void> {
  await expect(form(page)).toBeHidden();
  await expect(form(page)).not.toHaveAttribute("open");
}

/** Открывает форму «Предложить площадку» на загруженной карте. */
async function openForm(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForResponse((response) => response.url().includes("/api/sites/within"));
  await page.getByTestId("suggest-site").click();
  await expect(form(page)).toBeVisible();
}

/**
 * Автоопределение адреса подменено пустым результатом: сценарии с пустым полем
 * адреса при выборе точки обязаны быть детерминированными — настоящего Nominatim
 * из e2e не зовём (ADR 0013, план задачи). Сценарии с заполненным адресом запроса
 * не шлют вовсе: правило нетронутого поля.
 */
async function stubNoAddress(page: Page): Promise<void> {
  await page.route(/\/api\/geocode\?/, (route) =>
    route.fulfill({ status: 200, json: { address: null } }),
  );
}

/** Выбирает точку кликом по карте: форма уходит и возвращается с выбранной точкой. */
async function pickPointAt(page: Page, x: number, y: number): Promise<void> {
  await pointButton(page).click();
  await expectFormHidden(page);
  await page.mouse.click(x, y);
  await expect(form(page)).toBeVisible();
  await expect(draftPin(page)).toBeVisible();
}

test.beforeEach(async ({ page }, testInfo) => {
  testInfo.setTimeout(MINUTE);
  await stubMapStyle(page);
});

test("«Предложить площадку» opens a form with the fields of the prototype", async ({ page }) => {
  await page.goto("/");

  // Кнопка — в верхнем ряду рядом с плашкой: 44 px высотой, не под кнопками справа.
  const suggest = page.getByTestId("suggest-site");
  await expect(page.getByRole("button", { name: "Предложить площадку" })).toHaveAttribute(
    "data-testid",
    "suggest-site",
  );
  const brandRect = await rectOf(page.getByTestId("map-brand"));
  const suggestRect = await rectOf(suggest);
  expect(suggestRect[0]).toBeGreaterThanOrEqual(brandRect[2]);
  expect(Math.round(suggestRect[3] - suggestRect[1])).toBe(44);
  expect(overlaps(suggestRect, await rectOf(page.getByTestId("my-location")))).toBe(false);
  expect(overlaps(suggestRect, await rectOf(page.getByTestId("toggle-filters")))).toBe(false);
  expect(await isCovered(suggest)).toBe(false);

  await suggest.click();
  const dialog = page.getByRole("dialog", { name: "Предложить площадку" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("После проверки администратором она появится на карте.");
  await expect(dialog.getByLabel("Название", { exact: true })).toHaveAttribute(
    "placeholder",
    "Например, турники у школы",
  );
  await expect(dialog.getByLabel("Описание", { exact: true })).toHaveAttribute(
    "placeholder",
    "Что есть на площадке: турники, брусья, покрытие, освещение",
  );
  await expect(dialog.getByRole("button", { name: "Загрузить фото" })).toBeVisible();
  await expect(dialog).toContainText("Без крупных планов посторонних людей");
  await expect(dialog.getByLabel("Адрес", { exact: true })).toHaveAttribute(
    "placeholder",
    "Улица и дом или ориентир",
  );
  await expect(pointButton(page)).toHaveText("Указать точку на карте");
  await expect(dialog.getByRole("button", { name: "Турник", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(submitButton(page)).toBeDisabled();

  // Окно 480 px, в пределах экрана, крестик «Закрыть» на месте.
  const [left, top, right, bottom] = await rectOf(dialog);
  expect(Math.round(right - left)).toBe(480);
  expect(left).toBeGreaterThan(0);
  expect(top).toBeGreaterThan(0);
  expect(bottom).toBeLessThan((page.viewportSize()?.height ?? 720));
  await expect(dialog.getByRole("button", { name: "Закрыть" })).toBeVisible();
});

test("the guest form asks for agreement and links the policy and the terms", async ({ page }) => {
  await openForm(page);

  const note = page.getByTestId("form-legal-note");
  await expect(note).toBeVisible();
  // Ссылки ведут на страницы документов; подписи — в падеже самого предложения.
  await expect(note.getByRole("link", { name: "условиями использования" })).toHaveAttribute(
    "href",
    "/terms",
  );
  await expect(
    note.getByRole("link", { name: "политикой конфиденциальности" }),
  ).toHaveAttribute("href", "/privacy");
});

test("sending stays disabled until there is a name and a point; the hint names what is missing", async ({
  page,
}) => {
  await stubNoAddress(page);

  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/proposals")) {
      sent.push(request.method());
    }
  });

  await openForm(page);
  const hint = page.getByTestId("proposal-hint");
  // Заполнение не начато — подсказки нет.
  await expect(hint).toHaveCount(0);

  // Только название.
  await page.getByTestId("proposal-name").fill("Турники у школы");
  await expect(submitButton(page)).toBeDisabled();
  await expect(hint).toHaveText("Чтобы отправить, укажите название и точку на карте.");

  const { x, y } = mapCenter(page);
  await pickPointAt(page, x, y);
  await expect(hint).toHaveCount(0);
  await expect(submitButton(page)).toBeEnabled();

  // Enter в текстовом поле не отправляет заявку вместо посетителя.
  await page.getByTestId("proposal-name").press("Enter");
  await expect(form(page)).toBeVisible();
  expect(sent).toEqual([]);

  // Только точка — на свежей форме.
  await openForm(page);
  await pickPointAt(page, x, y);
  await expect(submitButton(page)).toBeDisabled();
  await expect(hint).toHaveText("Чтобы отправить, укажите название и точку на карте.");
  await page.getByTestId("proposal-name").fill("Брусья во дворе");
  await expect(submitButton(page)).toBeEnabled();
  await expect(hint).toHaveCount(0);
});

test("picking a point hides the form, explains itself at the bottom and leaves the map movable", async ({
  page,
}) => {
  // «Вы здесь» — видимый ориентир: по нему видно, что карта двигается и масштабируется.
  await stubGeolocation(page, { lon: 27.5615, lat: 53.9045 });
  await page.goto("/");
  await page.waitForResponse((response) => response.url().includes("/api/sites/within"));
  const moved = page.waitForResponse(
    (response) => response.url().includes("/api/sites/within") && response.url().includes("limit=500"),
  );
  await page.getByTestId("my-location").click();
  await moved;
  const marker = page.getByTestId("you-are-here");
  const markerX = async () => {
    const box = await marker.boundingBox();
    if (!box) {
      throw new Error("Метка «Вы здесь» не найдена");
    }
    return box.x + box.width / 2;
  };

  await page.getByTestId("suggest-site").click();
  await expect(form(page)).toBeVisible();
  await pointButton(page).click();

  // Форма скрыта; внизу подсказка с «Отмена», карта тонирована, курсор — крест.
  await expectFormHidden(page);
  const hint = page.getByTestId("picking-hint");
  // Текст подсказки объявляется экранными дикторами (роль status) — как и уведомление.
  await expect(hint.getByRole("status")).toHaveText("Нажмите на карту, чтобы поставить точку");
  await expect(hint).toBeInViewport();
  expect(await isCovered(hint)).toBe(false);
  expect(await contrastOf(hint)).toBeGreaterThanOrEqual(4.5);
  await expect(page.getByTestId("map-picking-tint")).toBeVisible();
  await expect(page.locator("canvas.maplibregl-canvas").first()).toHaveCSS("cursor", "crosshair");
  // Клавиатура тоже может отменить выбор: фокус сразу на «Отмена».
  await expect(page.getByTestId("picking-cancel")).toBeFocused();

  // Карту можно двигать и масштабировать: жесты на 100 px вправо и колесом.
  const { x, y } = mapCenter(page);
  await page.mouse.move(x - 60, y + 80);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 80, { steps: 8 });
  await page.mouse.up();
  // Наклонная карта под курсором не на экране центра сдвигается чуть меньше пикселей драга.
  await expect.poll(markerX, { timeout: 5000 }).toBeGreaterThan(x + 80);

  // Масштаб — вокруг курсора, поэтому колесо крутят над центром: метка правее центра
  // при приближении отодвигается от него.
  const beforeZoom = await markerX();
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -240);
  await expect.poll(markerX, { timeout: 5000 }).toBeGreaterThan(beforeZoom + 15);

  // Отмена возвращает форму без точки; фокус — на кнопке, с которой ушли.
  await page.getByTestId("picking-cancel").click();
  await expect(form(page)).toBeVisible();
  await expect(page.getByTestId("picking-hint")).toHaveCount(0);
  await expect(page.getByTestId("map-picking-tint")).toHaveCount(0);
  await expect(draftPin(page)).toHaveCount(0);
  await expect(pointButton(page)).toBeFocused();
  await expect(pointButton(page)).toHaveText("Указать точку на карте");
  await expect(page.locator("canvas.maplibregl-canvas").first()).toHaveCSS("cursor", "grab");
});

test("Esc while picking returns the form without closing it", async ({ page }) => {
  await openForm(page);
  await pointButton(page).click();
  await expectFormHidden(page);

  await page.keyboard.press("Escape");

  await expect(form(page)).toBeVisible();
  await expect(page.getByTestId("picking-hint")).toHaveCount(0);
  await expect(draftPin(page)).toHaveCount(0);
  await expect(pointButton(page)).toBeFocused();
});

test("a map click places the point: the draft pin appears, the form returns and the empty address is filled", async ({
  page,
}) => {
  await stubNoAddress(page);

  await openForm(page);
  const { x, y } = mapCenter(page);
  await pickPointAt(page, x, y);

  // Метка-черновик — капля с плюсом, остриё в выбранной точке.
  await expect(draftPin(page)).toHaveAttribute("role", "img");
  await expect(draftPin(page)).toHaveAttribute("aria-label", "Новая площадка");
  const tip = await tipOf(draftPin(page));
  expect(Math.abs(tip.x - x)).toBeLessThan(2);
  expect(Math.abs(tip.y - y)).toBeLessThan(2);

  await expect(pointButton(page)).toHaveText("Точка выбрана · изменить");
  await expect(pointButton(page)).toBeFocused();
  await expect(page.getByTestId("proposal-address")).toHaveValue("Точка на карте");
  await expect(page.getByTestId("picking-hint")).toHaveCount(0);
  // Точка — центр Минска: карта открывается на нём, клик пришёлся в середину экрана.
  const point = await page.getByTestId("map-root").getAttribute("data-draft-point");
  const [lon, lat] = (point ?? "").split(",").map(Number);
  expect(lon).toBeCloseTo(CITIES.minsk.center.lon, 3);
  expect(lat).toBeCloseTo(CITIES.minsk.center.lat, 3);
});

test("the picked point auto-fills the empty address field with the geocoded street", async ({
  page,
}) => {
  // Ответ геокодера задержан: успевает показаться приглушённая «Определяем адрес…».
  await page.route(/\/api\/geocode\?/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ status: 200, json: { address: "Интернациональная улица, 36" } });
  });

  await openForm(page);
  const { x, y } = mapCenter(page);
  await pickPointAt(page, x, y);

  await expect(page.getByTestId("address-looking")).toBeVisible();
  // Поле не блокируется и становится обычным редактируемым адресом.
  await expect(page.getByTestId("proposal-address")).toHaveValue("Интернациональная улица, 36");
  await expect(page.getByTestId("address-looking")).toHaveCount(0);
});

test("an address typed by hand never goes to the geocoder and is never overwritten", async ({
  page,
}) => {
  let geocodeCalls = 0;
  await page.route(/\/api\/geocode\?/, (route) => {
    geocodeCalls += 1;
    return route.fulfill({ status: 200, json: { address: "Интернациональная улица, 36" } });
  });

  await openForm(page);
  await page.getByTestId("proposal-address").fill("ул. Школьная, 21");
  const { x, y } = mapCenter(page);
  await pickPointAt(page, x, y);

  await expect(page.getByTestId("proposal-address")).toHaveValue("ул. Школьная, 21");
  // Нетронутое правило действует до запроса: геокодер вообще не звали.
  expect(geocodeCalls).toBe(0);
});

test("an address typed by the visitor is kept; a second pick moves the pin", async ({ page }) => {
  await openForm(page);
  await page.getByTestId("proposal-address").fill("ул. Школьная, 21");
  const { x, y } = mapCenter(page);
  await pickPointAt(page, x, y);
  await expect(page.getByTestId("proposal-address")).toHaveValue("ул. Школьная, 21");

  await pickPointAt(page, x + 120, y - 90);
  const tip = await tipOf(draftPin(page));
  expect(Math.abs(tip.x - (x + 120))).toBeLessThan(2);
  expect(Math.abs(tip.y - (y - 90))).toBeLessThan(2);
});

// Свои адреса на каждый запуск e2e: окно лимита живёт в общей базе целый час,
// а этот тест отправляет настоящую заявку с браузера.
test.describe("a real submission from the browser", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${(Date.now() % 250) + 1}` } });

  test("sending creates a pending proposal with the point and the photo, thanks the visitor and leaves the public map unchanged", async ({
    page,
  }) => {
    const name = `E2E площадка ${Date.now()}`;
    let id: string | null = null;
    try {
      await openForm(page);
      await page.getByTestId("proposal-name").fill(name);
      await page.getByTestId("proposal-description").fill("Два турника и брусья, резиновое покрытие.");
      await page.getByTestId("proposal-address").fill("ул. E2E, 1");
      await page
        .getByTestId("proposal-photo-input")
        .setInputFiles({ name: "site.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64") });
      await expect(form(page)).toContainText("site.png");
      await form(page).getByRole("button", { name: "Турник", exact: true }).click();
      const { x, y } = mapCenter(page);
      await pickPointAt(page, x, y);

      // Защита от скриптов: настоящая отправка занимает больше трёх секунд от открытия
      // формы, иначе сработал бы антибот и заявка не сохранилась бы.
      await page.waitForTimeout(PROPOSAL_RULES.minFillMs + 250);

      const created = page.waitForResponse(
        (response) => response.url().endsWith("/api/proposals") && response.request().method() === "POST",
      );
      await submitButton(page).click();
      const response = await created;
      expect(response.status()).toBe(201);
      ({ id } = (await response.json()) as { id: string });

      // Посетителя благодарят; форма и черновик уходят, сообщение исчезает само.
      const notice = page.getByRole("status").filter({ hasText: "Спасибо! Площадка отправлена на проверку" });
      await expect(notice).toBeVisible();
      expect(await contrastOf(notice)).toBeGreaterThanOrEqual(4.5);
      await expect(form(page)).toHaveCount(0);
      await expect(draftPin(page)).toHaveCount(0);
      await expect(page.getByTestId("map-root")).toHaveAttribute("data-draft-point", "");
      await expect(notice).toHaveCount(0, { timeout: 6000 });
      await expect(page.getByTestId("suggest-site")).toBeFocused();

      // Заявка сохранена как ожидающая решения: все поля и перекодированное фото.
      const { proposal, photoBytes } = await readProposalForCheck(id);
      expect(proposal).toMatchObject({
        id,
        status: "pending",
        name,
        description: "Два турника и брусья, резиновое покрытие.",
        address: "ул. E2E, 1",
        equipment: ["pull_up_bar"],
        siteId: null,
        decidedAt: null,
      });
      expect(proposal?.location.lon).toBeCloseTo(CITIES.minsk.center.lon, 3);
      expect(proposal?.location.lat).toBeCloseTo(CITIES.minsk.center.lat, 3);
      expect(proposal?.photoId).toMatch(/^[0-9a-f-]{36}$/);
      expect(photoBytes).toBeGreaterThan(0);

      // Публичная карта о заявке не знает: площадки нет, фото не отдаётся.
      const nearby = await page.request.get(
        `/api/sites?lon=${CITIES.minsk.center.lon}&lat=${CITIES.minsk.center.lat}&radius=100&limit=100`,
      );
      const { sites } = (await nearby.json()) as { sites: { name: string | null }[] };
      expect(sites.some((site) => site.name === name)).toBe(false);
      const photo = await page.request.get(`/api/photos/${proposal?.photoId as string}`);
      expect(photo.status()).toBe(404);
    } finally {
      // База остаётся как была: у тестовой заявки нет решений, поэтому её можно убрать.
      if (id) {
        expect(await removePendingProposalForCheck(id)).toBe(true);
      }
      await closeDb();
    }
  });
});


const FAILURES = [
  {
    name: "limit",
    status: 429,
    body: { error: "proposal_limit_exceeded" },
    message: "Слишком много заявок с вашего адреса. Попробуйте через час.",
    field: null,
  },
  {
    name: "service failure",
    status: 503,
    body: { error: "database_unavailable" },
    message: "Не удалось отправить. Попробуйте ещё раз.",
    field: null,
  },
  {
    name: "rejected field",
    status: 400,
    body: {
      error: "invalid_proposal",
      errors: [
        { field: "photo", reason: "photo_type", message: "The photo is not a JPEG, PNG or WebP image." },
      ],
    },
    message: "Проверьте заполнение формы.",
    field: { testId: "proposal-error-photo", text: "Нужно изображение JPEG, PNG или WebP." },
  },
] as const;

for (const failure of FAILURES) {
  test(`a ${failure.name} answer is explained in the form and keeps what was entered`, async ({
    page,
  }) => {
    await stubNoAddress(page);
    await page.route("**/api/proposals", (route) =>
      route.fulfill({ status: failure.status, json: failure.body }),
    );

    await openForm(page);
    await page.getByTestId("proposal-name").fill("Турники у школы");
    const { x, y } = mapCenter(page);
    await pickPointAt(page, x, y);
    await submitButton(page).click();

    const error = page.getByTestId("proposal-form-error");
    await expect(error).toBeVisible();
    // Сообщение объявляется экранными дикторами, как того требует роль alert.
    expect(await error.getAttribute("role")).toBe("alert");
    await expect(error).toHaveText(failure.message);
    expect(await contrastOf(error)).toBeGreaterThanOrEqual(4.5);

    // Ошибка сервера не стирает введённое: форму можно поправить и отправить снова.
    await expect(form(page)).toBeVisible();
    await expect(page.getByTestId("proposal-name")).toHaveValue("Турники у школы");
    await expect(pointButton(page)).toHaveText("Точка выбрана · изменить");
    await expect(submitButton(page)).toBeEnabled();

    if (failure.field) {
      // Ошибка стоит у своего поля и связана с ним для экранных дикторов.
      const fieldError = page.getByTestId(failure.field.testId);
      await expect(fieldError).toHaveText(failure.field.text);
      expect(await contrastOf(fieldError)).toBeGreaterThanOrEqual(4.5);
      const pick = form(page).getByRole("button", { name: "Загрузить фото" });
      expect(await pick.getAttribute("aria-describedby")).toContain((await fieldError.getAttribute("id")) ?? "");
    }
  });
}

test("a file that cannot be a photo is refused before it is sent; a chosen photo can be removed", async ({
  page,
}) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/proposals")) {
      sent.push(request.method());
    }
  });

  await openForm(page);
  const input = page.getByTestId("proposal-photo-input");
  const photoError = page.getByTestId("proposal-error-photo");

  await input.setInputFiles({
    name: "big.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(SITE_LIMITS.photoBytes + 1),
  });
  await expect(photoError).toHaveText("Файл больше 8 МБ.");

  // Имя и тип файла — не доказательство: смотрим содержимое, как сервер.
  await input.setInputFiles({ name: "site.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<svg/>") });
  await expect(photoError).toHaveText("Нужно изображение JPEG, PNG или WebP.");
  await expect(page.getByRole("button", { name: "Загрузить фото" })).toBeVisible();

  await input.setInputFiles({ name: "site.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64") });
  await expect(photoError).toHaveCount(0);
  await expect(form(page)).toContainText("site.png");
  await expect(page.getByRole("button", { name: "Загрузить фото" })).toHaveCount(0);

  await page.getByTestId("proposal-photo-remove").click();
  await expect(page.getByRole("button", { name: "Загрузить фото" })).toBeVisible();
  expect(sent).toEqual([]);
});

test("Esc closes the form, returns focus to its button and leaves the map usable; the next form is empty", async ({
  page,
}) => {
  await openForm(page);
  // Фокус заходит в форму вместе с ней.
  await expect(page.getByTestId("proposal-name")).toBeFocused();

  await page.getByTestId("proposal-name").fill("Черновик");
  await page.keyboard.press("Escape");

  await expect(form(page)).toHaveCount(0);
  await expect(page.getByTestId("suggest-site")).toBeFocused();

  // Страница за окном снова доступна: кнопки карты нажимаются.
  await page.getByTestId("my-location").click();
  await expect(page.getByTestId("map-geolocation-error")).toBeVisible();

  await page.getByTestId("suggest-site").click();
  await expect(form(page)).toBeVisible();
  await expect(page.getByTestId("proposal-name")).toHaveValue("");
  await expect(pointButton(page)).toHaveText("Указать точку на карте");
});

test("the site card is hidden while the form is open and returns afterwards", async ({ page }) => {
  const site = await findIsolatedSite(page);
  await openSiteCard(page, site);
  await expect(page.getByTestId("site-card")).toBeVisible();

  await page.getByTestId("suggest-site").click();
  await expect(form(page)).toBeVisible();
  await expect(page.getByTestId("site-card")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByTestId("site-card")).toBeVisible();
});

for (const [name, viewport] of [
  ["a phone 360×800", { width: 360, height: 800 }],
  ["a desktop 1280×820", { width: 1280, height: 820 }],
] as const) {
  test(`the form fits ${name} from edge to edge and its send button is reachable`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openForm(page);

    const [left, top, right, bottom] = await rectOf(form(page));
    // Окно не шире экрана минус 32 px и не выходит за его пределы.
    expect(right - left).toBeLessThanOrEqual(viewport.width - 32 + 0.5);
    expect(left).toBeGreaterThanOrEqual(16);
    expect(viewport.width - right).toBeGreaterThanOrEqual(16);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(viewport.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      viewport.width,
    );

    await submitButton(page).scrollIntoViewIfNeeded();
    await expect(submitButton(page)).toBeInViewport();
    await expect(form(page).getByRole("button", { name: "Закрыть" })).toBeInViewport();
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the suggest button and the form stay readable in ${colorScheme} color scheme`, async ({
    page,
  }) => {
    await stubNoAddress(page);
    await page.emulateMedia({ colorScheme });
    const suggest = page.getByTestId("suggest-site");
    await page.goto("/");
    await expect(suggest).toBeVisible();
    // Текст следует за темой устройства только вместе с фоном: белый на белом нечитаем.
    expect(await contrastOf(suggest)).toBeGreaterThanOrEqual(4.5);
    await suggest.click();

    await expect(form(page)).toBeVisible();
    const dialog = form(page);
    for (const target of [
      dialog.getByRole("heading", { name: "Предложить площадку" }),
      dialog.getByText("После проверки администратором она появится на карте."),
      dialog.getByText("Название", { exact: true }),
      dialog.getByText("Без крупных планов посторонних людей"),
      dialog.getByRole("button", { name: "Загрузить фото" }),
      pointButton(page),
      dialog.getByRole("button", { name: "Брусья", exact: true }),
      dialog.getByRole("button", { name: "Отправить на проверку" }),
    ]) {
      expect(await contrastOf(target)).toBeGreaterThanOrEqual(4.5);
    }

    const { x, y } = mapCenter(page);
    await pickPointAt(page, x, y);
    expect(await contrastOf(pointButton(page))).toBeGreaterThanOrEqual(4.5);
    expect(await contrastOf(submitButton(page))).toBeGreaterThanOrEqual(4.5);

    // Выбранный снаряд — нажатая отметка: белый текст на цвете акцента.
    const chip = dialog.getByRole("button", { name: "Турник", exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(await contrastOf(chip)).toBeGreaterThanOrEqual(4.5);
  });
}

test("on a phone the suggest button stays clear of the map controls and of the notices", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await stubGeolocation(page, "denied");
  await page.goto("/");

  const suggest = page.getByTestId("suggest-site");
  await expect(suggest).toBeInViewport();
  for (const control of [
    page.getByTestId("my-location"),
    page.getByTestId("toggle-filters"),
    page.getByTestId("game-link"),
  ]) {
    await expect(control).toBeInViewport();
    expect(overlaps(await rectOf(suggest), await rectOf(control))).toBe(false);
    expect(await isCovered(control)).toBe(false);
  }
  expect(await isCovered(suggest)).toBe(false);

  // Сообщение карты встаёт под второй строкой ряда, а не на кнопку.
  await page.getByTestId("my-location").click();
  const notice = page.getByTestId("map-geolocation-error");
  await expect(notice).toBeVisible();
  expect(overlaps(await rectOf(notice), await rectOf(suggest))).toBe(false);
  expect(await isCovered(notice)).toBe(false);
  expect(await isCovered(suggest)).toBe(false);

  await suggest.click();
  await expect(form(page)).toBeVisible();
});

test("a point next to an existing site shows a duplicate hint that does not block sending", async ({
  page,
}) => {
  await stubNoAddress(page);

  // Подсказку даёт публичный поиск ближайших площадок — его ответ подменяем.
  const nearby = {
    id: "123e4567-e89b-42d3-a456-426614174000",
    externalId: "node/2001",
    city: "minsk",
    name: "Турники у школы",
    location: { lon: CITIES.minsk.center.lon, lat: CITIES.minsk.center.lat },
    equipment: ["pull_up_bar"],
    description: null,
    address: null,
    photoId: null,
    source: "osm",
    distanceMeters: 31.6,
  };
  await page.route(
    /\/api\/sites\?/,
    (route) => route.fulfill({ status: 200, json: { sites: [nearby] } }),
  );

  await openForm(page);
  await page.getByTestId("proposal-name").fill("Брусья во дворе");
  const { x, y } = mapCenter(page);
  await pickPointAt(page, x, y);

  const hint = page.getByTestId("proposal-duplicate-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("Похоже, здесь уже есть площадка: «Турники у школы» — 32 м");
  await expect(hint).toContainText("Отправить всё равно можно.");
  expect(await contrastOf(hint)).toBeGreaterThanOrEqual(4.5);

  // Подсказка информирует, а не запрещает: рядом бывает и вторая площадка.
  await expect(submitButton(page)).toBeEnabled();
});

test("an automated submission is answered like a success but leaves no proposal", async ({
  request,
}) => {
  const { data } = humanMultipart;
  const suspicious = [
    ["a filled honeypot", { [PROPOSAL_RULES.honeypotField]: "http://spam.example" }],
    ["a too fast submission", { [PROPOSAL_RULES.elapsedField]: "100" }],
    // Служебных полей нет вовсе — так выглядит запрос, собранный вручную.
    ["no elapsed time at all", {}],
  ] as const;

  try {
    for (const [name, fields] of suspicious) {
      const response = await request.post("/api/proposals", {
        multipart: { data, ...fields },
      });
      expect(response.status(), name).toBe(201);
      const { id } = (await response.json()) as { id: string };
      expect(id, name).toMatch(/^[0-9a-f-]{36}$/);
      // Ответ неотличим от успеха, но заявки в базе нет.
      expect((await readProposalForCheck(id)).proposal, name).toBe(null);
    }
  } finally {
    await closeDb();
  }
});

test("a point outside the pilot city is refused with a field error", async ({ request }) => {
  const response = await request.post("/api/proposals", {
    multipart: {
      ...humanMultipart,
      data: JSON.stringify({ ...proposalData, location: { lon: 10, lat: 10 } }),
    },
  });

  expect(response.status()).toBe(400);
  const body = (await response.json()) as {
    error: string;
    errors: { field: string; reason: string; message: string }[];
  };
  expect(body.error).toBe("invalid_proposal");
  expect(body.errors).toHaveLength(1);
  expect(body.errors[0]?.field).toBe("location");
  expect(body.errors[0]?.reason).toBe("outside_city");
});

test("more than five proposals from one address are refused with 429 and a retry hint", async ({
  request,
}) => {
  // Свои адреса на каждый запуск: окно лимита живёт в общей базе целый час.
  const headers = { "x-forwarded-for": `203.0.113.${(Date.now() % 250) + 1}` };
  const created: string[] = [];

  try {
    for (let attempt = 0; attempt < PROPOSAL_RULES.maxPerWindow; attempt += 1) {
      const response = await request.post("/api/proposals", {
        headers,
        multipart: humanMultipart,
      });
      expect(response.status(), `attempt ${attempt + 1}`).toBe(201);
      created.push(((await response.json()) as { id: string }).id);
    }

    const sixth = await request.post("/api/proposals", { headers, multipart: humanMultipart });
    expect(sixth.status()).toBe(429);
    expect(await sixth.json()).toEqual({ error: "proposal_limit_exceeded" });
    const retryAfter = Number(sixth.headers()["retry-after"] ?? 0);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(PROPOSAL_RULES.windowMs / 1000);
  } finally {
    // База остаётся как была: тестовые заявки убираем.
    for (const id of created) {
      expect(await removePendingProposalForCheck(id)).toBe(true);
    }
    await closeDb();
  }
});

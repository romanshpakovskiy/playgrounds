import {
  closeDb,
  createOwnSite,
  createProposal,
  deleteSite,
  getDb,
  listProposals,
  readProposalForCheck,
  removeApprovedProposalForCheck,
  removePendingProposalForCheck,
  removeRejectedProposalForCheck,
  removeSiteRowForCheck,
  upsertOsmSites,
} from "@playgrounds/db";
import { adminQueueCount, CITIES, PROPOSAL_RULES, type Proposal } from "@playgrounds/shared";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";

import { ADMIN_EMAIL, ADMIN_PASSWORD } from "./support/admin";
import { contrastOf, openSiteCard, stubMapStyle } from "./support/map";

/*
 * Вход администратора и модерация заявок. Сервер получает тестовые ADMIN_EMAIL и
 * ADMIN_PASSWORD_HASH из webServer.env (playwright.config.ts), поэтому production-секреты
 * здесь не нужны. Лимит 5/15 проверяется unit-тестами: параллельные тесты делят один IP.
 *
 * Заявки сверяются прямо в базе приложения: публичный API их не отдаёт. Адрес база берёт
 * из `.env` (локально) или из окружения (в CI).
 */
config({ path: "../../.env", quiet: true });

test.describe.configure({ mode: "serial" });

const sessionCookie = async (page: Page) =>
  (await page.context().cookies()).find((cookie) => cookie.name === "admin_session");

/** PNG 1×1: настоящего файла достаточно, чтобы сервер перекодировал его в WebP. */
const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** Фальшивый WebP для посева заявок напрямую в базу: база хранит байты как есть. */
const seededPhoto = () => ({ data: Buffer.from("RIFF-webp-e2e-photo"), width: 1280, height: 960 });

/** Заявка для сценариев модерации: сеется прямо в базу приложения, имя — уникальное. */
async function seedProposal(name: string, withPhoto: boolean): Promise<Proposal> {
  return createProposal(
    getDb(),
    {
      name,
      description: "Два турника и брусья, резиновое покрытие.",
      address: "ул. E2E, 1",
      location: { lon: CITIES.minsk.center.lon, lat: CITIES.minsk.center.lat },
      equipment: ["pull_up_bar"],
    },
    withPhoto ? seededPhoto() : null,
  );
}

/** Вход администратора: после него видна оболочка админской карты. */
async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto("/admin");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Пароль").fill(ADMIN_PASSWORD);
  await page.getByTestId("admin-submit").click();
  await expect(page.getByTestId("admin-home")).toBeVisible();
}

/** Открывает очередь модерации через меню и возвращает её локатор. */
async function openModerationQueue(page: Page): Promise<Locator> {
  await page.getByTestId("admin-menu-button").click();
  await expect(page.getByTestId("admin-menu")).toBeVisible();
  await page.getByTestId("admin-menu-moderation").click();
  const queue = page.getByTestId("moderation-queue");
  await expect(queue).toBeVisible();
  return queue;
}

test("«/admin» without a session shows the login form with its validation messages", async ({ page }) => {
  await page.goto("/admin");

  await expect(page.getByTestId("admin-login")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Вход для администратора" })).toBeVisible();
  await expect(page.getByText("Управление площадками и заявками пользователей.")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveAttribute("placeholder", "admin@example.com");
  await expect(page.getByLabel("Пароль")).toHaveAttribute("placeholder", "••••••••");
  await expect(page.getByRole("button", { name: "Войти" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← К карте" })).toHaveAttribute("href", "/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // «Показать»/«Скрыть» переключает тип поля и сообщает состояние через aria-pressed.
  const password = page.getByLabel("Пароль");
  const toggle = page.getByTestId("admin-password-toggle");
  await expect(password).toHaveAttribute("type", "password");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveText("Скрыть");
  await toggle.click();
  await expect(password).toHaveAttribute("type", "password");

  // Пустой email — своё сообщение, а не нативная подсказка браузера.
  await page.getByTestId("admin-submit").click();
  const error = page.getByTestId("admin-error");
  await expect(error).toHaveAttribute("role", "alert");
  await expect(error).toHaveText("Введите корректный email.");

  // Валидный email, но пустой пароль — другое сообщение.
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByTestId("admin-submit").click();
  await expect(error).toHaveText("Введите пароль.");

  // Ошибка снимается, как только поле исправляют.
  await page.getByLabel("Пароль").fill("x");
  await expect(error).toHaveCount(0);
});

test("a wrong password is explained and does not create a session", async ({ page }) => {
  await page.goto("/admin");

  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Пароль").fill("wrong-password");

  const response = page.waitForResponse(
    (res) => res.url().endsWith("/api/admin/session") && res.request().method() === "POST",
  );
  await page.getByTestId("admin-submit").click();

  expect((await response).status()).toBe(401);
  await expect(page.getByTestId("admin-error")).toHaveText("Неверный email или пароль.");
  await expect(page.getByTestId("admin-login")).toBeVisible();
  expect(await sessionCookie(page)).toBeUndefined();
});

test("the right credentials open the admin map; «Выйти» in the menu returns to the form", async ({
  page,
}) => {
  await page.goto("/admin");

  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Пароль").fill(ADMIN_PASSWORD);

  const login = page.waitForResponse(
    (res) => res.url().endsWith("/api/admin/session") && res.request().method() === "POST",
  );
  await page.getByTestId("admin-submit").click();

  expect((await login).status()).toBe(200);
  // Оболочка админки: та же карта, чип роли в плашке и кнопка «Меню» со счётчиком.
  await expect(page.getByTestId("admin-home")).toBeVisible();
  await expect(page.getByTestId("admin-chip")).toHaveText("Админ");
  await expect(page.getByTestId("admin-menu-button")).toBeVisible();

  const cookie = await sessionCookie(page);
  expect(cookie).toBeDefined();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
  const expiresIn = (cookie?.expires ?? 0) - Date.now() / 1000;
  expect(expiresIn).toBeGreaterThan(11 * 60 * 60);
  expect(expiresIn).toBeLessThan(13 * 60 * 60);

  // Меню: email администратора, счётчик заявок и активный «Добавить площадку» (TASK-46).
  // Счётчик живой очереди не фиксируем: владелец может проверять заявки вручную —
  // сами числа и подзаголовки проверяет сценарий модерации относительно базы.
  await page.getByTestId("admin-menu-button").click();
  const menu = page.getByTestId("admin-menu");
  await expect(menu).toBeVisible();
  await expect(page.getByTestId("admin-home-email")).toHaveText(ADMIN_EMAIL);
  await expect(menu.getByTestId("admin-menu-add-site")).toBeEnabled();
  await expect(menu.getByTestId("admin-menu-counter")).toBeVisible();

  const logout = page.waitForResponse(
    (res) => res.url().endsWith("/api/admin/session") && res.request().method() === "DELETE",
  );
  await page.getByTestId("admin-logout").click();

  expect((await logout).status()).toBe(204);
  await expect(page.getByTestId("admin-login")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Вход для администратора" })).toBeVisible();
  await expect
    .poll(async () => (await sessionCookie(page)) === undefined)
    .toBe(true);
});

test.describe("moderation of proposals", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    testInfo.setTimeout(60_000);
    await stubMapStyle(page);
  });

  // Свой адрес на каждый запуск: окно лимита живёт в общей базе целый час.
  test.describe("a real submission from the browser", () => {
    test.use({ extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${(Date.now() % 250) + 1}` } });

    test("guest sends a proposal with a photo; the admin approves it and guests see the site", async ({
      page,
    }) => {
      const name = `E2E модерация ${Date.now()}`;
      let proposalId: string | null = null;

      try {
        // Живая очередь не обязана быть пустой: владелец проверяет заявки руками.
        // Счётчики ниже сравниваются с состоянием базы до отправки, а не с нулём.
        const pendingsBefore = (await listProposals(getDb(), "pending")).length;

        // Гость отправляет заявку с фото через настоящую форму — дольше трёх секунд,
        // иначе сработал бы антибот и заявка не сохранилась бы.
        await page.goto("/");
        await page.waitForResponse((response) => response.url().includes("/api/sites/within"));
        await page.getByTestId("suggest-site").click();
        const dialog = page.getByRole("dialog", { name: "Предложить площадку" });
        await expect(dialog).toBeVisible();
        await page.getByTestId("proposal-name").fill(name);
        await page.getByTestId("proposal-description").fill("Два турника и брусья, резиновое покрытие.");
        await page.getByTestId("proposal-address").fill("ул. E2E, 1");
        await page
          .getByTestId("proposal-photo-input")
          .setInputFiles({ name: "site.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64") });
        await dialog.getByRole("button", { name: "Турник", exact: true }).click();
        await page.getByTestId("proposal-point").click();
        await page.mouse.click(
          (page.viewportSize()?.width ?? 1280) / 2,
          (page.viewportSize()?.height ?? 720) / 2,
        );
        await expect(page.getByTestId("draft-pin")).toBeVisible();

        await page.waitForTimeout(PROPOSAL_RULES.minFillMs + 250);
        const created = page.waitForResponse(
          (response) => response.url().endsWith("/api/proposals") && response.request().method() === "POST",
        );
        await page.getByTestId("proposal-submit").click();
        const response = await created;
        expect(response.status()).toBe(201);
        proposalId = ((await response.json()) as { id: string }).id;

        // Публичная карта о заявке не знает: ни площадки, ни фото.
        const nearby = await page.request.get(
          `/api/sites?lon=${CITIES.minsk.center.lon}&lat=${CITIES.minsk.center.lat}&radius=100&limit=100`,
        );
        const { sites } = (await nearby.json()) as { sites: { name: string | null }[] };
        expect(sites.some((site) => site.name === name)).toBe(false);
        const pendingPhotoId = (await readProposalForCheck(proposalId)).proposal?.photoId;
        expect(pendingPhotoId).not.toBeNull();
        expect((await page.request.get(`/api/photos/${pendingPhotoId}`)).status()).toBe(404);

        // Админ входит: оранжевая метка с доступным именем, меню со счётчиком.
        await loginAsAdmin(page);
        const pin = page.getByRole("img", { name: `${name} — на модерации` });
        await expect(pin).toBeVisible();
        await expect(page.getByTestId("admin-counter")).toHaveText(String(pendingsBefore + 1));

        // Очередь: подзаголовок согласован с живым состоянием, элемент — наша заявка.
        const queue = await openModerationQueue(page);
        await expect(queue).toContainText(adminQueueCount(pendingsBefore + 1));
        // В живой очереди могут быть чужие заявки — работаем только со своей.
        const item = page.getByTestId("queue-item").filter({ hasText: name });
        await expect(item).toContainText("ул. E2E, 1");

        // Окно заявки: фото от пользователя, поля и отметка источника.
        await item.click();
        const modal = page.getByTestId("proposal-modal");
        await expect(modal).toContainText(name);
        await expect(modal).toContainText("Два турника и брусья, резиновое покрытие.");
        await expect(modal).toContainText("ул. E2E, 1");
        await expect(modal).toContainText("Заявка посетителя");
        await expect(modal).toContainText("На модерации");
        await expect(modal.getByTestId("proposal-photo")).toBeVisible();
        await expect(modal).toContainText("Фото от пользователя");

        // «Одобрить»: сообщение, окно закрыто, заявка ушла из очереди и с карты.
        await page.getByTestId("proposal-approve").click();
        await expect(
          page.getByRole("status").filter({ hasText: `Площадка «${name}» опубликована` }),
        ).toBeVisible();
        await expect(page.getByTestId("proposal-modal")).toHaveCount(0);
        await expect(page.getByTestId("queue-item").filter({ hasText: name })).toHaveCount(0);
        await expect(pin).toHaveCount(0);

        // Гость сразу видит площадку и её фото.
        const { proposal } = await readProposalForCheck(proposalId);
        expect(proposal).toMatchObject({ status: "approved", siteId: expect.any(String) });
        const published = await page.request.get(
          `/api/sites?lon=${CITIES.minsk.center.lon}&lat=${CITIES.minsk.center.lat}&radius=100&limit=100`,
        );
        const { sites: publishedSites } = (await published.json()) as { sites: { name: string | null }[] };
        expect(publishedSites.some((site) => site.name === name)).toBe(true);
        expect((await page.request.get(`/api/photos/${proposal?.photoId as string}`)).status()).toBe(200);
      } finally {
        // База остаётся как была; тест мог остановиться и до решения.
        if (proposalId) {
          await removePendingProposalForCheck(proposalId);
          await removeApprovedProposalForCheck(proposalId);
        }
        await closeDb();
      }
    });
  });

  test("«Отклонить» removes the proposal, its photo and the pin; the public map is unchanged", async ({
    page,
  }) => {
    const name = `E2E отклонение ${Date.now()}`;
    const seeded = await seedProposal(name, true);

    try {
      await loginAsAdmin(page);

      // Метка заявки открывает то же окно, что и элемент очереди.
      const pin = page.getByRole("img", { name: `${name} — на модерации` });
      await expect(pin).toBeVisible();
      await pin.click();

      const modal = page.getByTestId("proposal-modal");
      await expect(modal).toContainText(name);
      // Снимок берётся через админский маршрут: публичный такое фото не отдаёт.
      const photo = modal.getByTestId("proposal-photo");
      await expect(photo).toHaveAttribute("src", `/api/admin/photos/${seeded.photoId as string}`);
      await expect(photo).toBeVisible();

      await page.getByTestId("proposal-reject").click();
      await expect(
        page.getByRole("status").filter({ hasText: `Заявка «${name}» отклонена` }),
      ).toBeVisible();

      // Заявка исчезла и из очереди, и с карты.
      await expect(page.getByTestId("queue-item").filter({ hasText: name })).toHaveCount(0);
      await expect(pin).toHaveCount(0);

      // Фото удалено вместе с решением; публично площадки нет.
      const { proposal, photoBytes } = await readProposalForCheck(seeded.id);
      expect(proposal).toMatchObject({ status: "rejected", photoId: null });
      expect(photoBytes).toBeNull();
      expect((await page.request.get(`/api/photos/${seeded.photoId as string}`)).status()).toBe(404);
      const nearby = await page.request.get(
        `/api/sites?lon=${CITIES.minsk.center.lon}&lat=${CITIES.minsk.center.lat}&radius=100&limit=100`,
      );
      const { sites } = (await nearby.json()) as { sites: { name: string | null }[] };
      expect(sites.some((site) => site.name === name)).toBe(false);
    } finally {
      // Заявку убираем в любом состоянии: тест мог остановиться и до отклонения.
      await removePendingProposalForCheck(seeded.id);
      await removeRejectedProposalForCheck(seeded.id);
      await closeDb();
    }
  });

  test("the moderation API checks the session and the Origin, and refuses a second decision", async ({
    page,
    request,
  }) => {
    const name = `E2E API ${Date.now()}`;
    const seeded = await seedProposal(name, true);

    try {
      // Вход в браузере: cookie теперь в контексте, Origin известен из адреса страницы.
      await loginAsAdmin(page);
      const api = page.context().request;
      const origin = new URL(page.url()).origin;

      // Изолированный клиент без cookie: даже с явным Origin сессии нет — 401 (ADR 0007).
      expect((await request.get("/api/admin/proposals?status=pending")).status()).toBe(401);
      expect(
        (
          await request.post(`/api/admin/proposals/${seeded.id}/decision`, {
            headers: { origin },
            data: { decision: "approve" },
          })
        ).status(),
      ).toBe(401);
      expect((await request.get(`/api/admin/photos/${seeded.photoId as string}`)).status()).toBe(401);

      // С cookie, но без Origin — 403: небраузерный клиент обязан задать Origin (ADR 0007).
      const noOrigin = await api.post(`/api/admin/proposals/${seeded.id}/decision`, {
        data: { decision: "approve" },
      });
      expect(noOrigin.status()).toBe(403);
      expect(await noOrigin.json()).toEqual({ error: "forbidden_origin" });

      // С Origin решение принимается; повторное невозможно — 409.
      const first = await api.post(`/api/admin/proposals/${seeded.id}/decision`, {
        headers: { origin },
        data: { decision: "approve" },
      });
      expect(first.status()).toBe(200);

      const second = await api.post(`/api/admin/proposals/${seeded.id}/decision`, {
        headers: { origin },
        data: { decision: "approve" },
      });
      expect(second.status()).toBe(409);
      expect(await second.json()).toEqual({ error: "proposal_already_decided" });

      // Публично площадка уже видна — решение применено один раз.
      const nearby = await api.get(
        `/api/sites?lon=${CITIES.minsk.center.lon}&lat=${CITIES.minsk.center.lat}&radius=100&limit=100`,
      );
      const { sites } = (await nearby.json()) as { sites: { name: string | null }[] };
      expect(sites.some((site) => site.name === name)).toBe(true);
    } finally {
      // Заявку убираем в любом состоянии: тест мог остановиться и до решения.
      await removePendingProposalForCheck(seeded.id);
      await removeApprovedProposalForCheck(seeded.id);
      await closeDb();
    }
  });

  test("the empty queue explains itself and closes back to the menu button", async ({ page }) => {
    // Очередь подменена пустой: состояние проверяется безотносительно чужих заявок.
    await page.route(/\/api\/admin\/proposals\?/, (route) =>
      route.fulfill({ status: 200, json: { proposals: [] } }),
    );

    await loginAsAdmin(page);

    await page.getByTestId("admin-menu-button").click();
    await expect(page.getByTestId("admin-menu-counter")).toHaveText("0");
    await page.getByTestId("admin-menu-moderation").click();

    const queue = page.getByTestId("moderation-queue");
    await expect(queue).toContainText("Очередь пуста");
    await expect(page.getByTestId("queue-empty")).toHaveText(
      "Новых заявок нет. Все площадки проверены.",
    );

    await page.getByRole("button", { name: "Закрыть список" }).click();
    await expect(queue).toHaveCount(0);
    await expect(page.getByTestId("admin-menu-button")).toBeFocused();
  });

  test("a decision already made elsewhere is explained in the window and refreshes the queue", async ({
    page,
  }) => {
    const name = `E2E повторное решение ${Date.now()}`;
    const seeded = await seedProposal(name, false);

    try {
      // Ближайшая площадка для подсказки о дубле: ответ поиска подменяем (ADR 0008 §4).
      await page.route(
        /\/api\/sites\?/,
        (route) =>
          route.fulfill({
            status: 200,
            json: {
              sites: [
                {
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
                },
              ],
            },
          }),
      );

      await loginAsAdmin(page);
      await openModerationQueue(page);
      // В живой очереди могут быть чужие заявки — открываем только свою.
      await page.getByTestId("queue-item").filter({ hasText: name }).click();

      const modal = page.getByTestId("proposal-modal");
      // Заявка без фото: вместо снимка — заглушка.
      await expect(modal).toContainText("Пользователь не приложил фото");
      await expect(modal.getByTestId("proposal-photo")).toHaveCount(0);
      // Подсказка о возможном дубле — названием и расстоянием, решения не блокирует.
      const hint = page.getByTestId("proposal-duplicate");
      await expect(hint).toBeVisible();
      await expect(hint).toContainText("Рядом уже есть площадка: «Турники у школы» — 32 м");
      await expect(page.getByTestId("proposal-reject")).toBeEnabled();
      await expect(page.getByTestId("proposal-approve")).toBeEnabled();

      // Второе решение — 409: окно поясняет и остаётся, очередь перечитывается.
      await page.route(/\/api\/admin\/proposals\/.+\/decision/, (route) =>
        route.fulfill({ status: 409, json: { error: "proposal_already_decided" } }),
      );
      await page.getByTestId("proposal-approve").click();

      const error = page.getByTestId("proposal-error");
      await expect(error).toHaveAttribute("role", "alert");
      await expect(error).toHaveText("По этой заявке уже есть решение. Список обновлён.");
      await expect(page.getByTestId("proposal-modal")).toBeVisible();
      await expect(page.getByTestId("proposal-reject")).toBeEnabled();
      // Очередь перечитана: заявка всё ещё в ней, решение не исчезло.
      await expect(page.getByTestId("queue-item").filter({ hasText: name })).toHaveCount(1);
    } finally {
      // Решение так и не принято (маршрут подменён) — заявка ещё непроверенная.
      await removePendingProposalForCheck(seeded.id);
      await closeDb();
    }
  });
});

test.describe("admin adds a site directly", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    testInfo.setTimeout(60_000);
    await stubMapStyle(page);
  });

  test("«Добавить площадку» publishes the site at once; guests see it and the filter finds it", async ({
    page,
  }) => {
    const name = `E2E добавление ${Date.now()}`;
    let siteId: string | null = null;

    try {
      await loginAsAdmin(page);

      // Меню: пункт активен и открывает общую форму в админском режиме.
      await page.getByTestId("admin-menu-button").click();
      const menu = page.getByTestId("admin-menu");
      await expect(menu).toBeVisible();
      const addSite = menu.getByTestId("admin-menu-add-site");
      await expect(addSite).toBeEnabled();
      expect(await contrastOf(addSite)).toBeGreaterThanOrEqual(4.5);
      await addSite.click();

      // Форма та же, что у гостя: свои заголовок, пояснение и кнопка (AC #1, спецификация 0004).
      const dialog = page.getByRole("dialog", { name: "Добавить площадку" });
      await expect(dialog).toBeVisible();
      // Строка согласия — только гостевой форме: администратор — владелец проекта (ADR 0012 §6).
      await expect(page.getByTestId("form-legal-note")).toHaveCount(0);
      const lead = dialog.getByText("Площадка сразу появится на карте, без модерации.");
      await expect(lead).toBeVisible();
      expect(await contrastOf(lead)).toBeGreaterThanOrEqual(4.5);
      const submit = page.getByTestId("proposal-submit");
      await expect(submit).toHaveText("Добавить на карту");
      expect(await contrastOf(submit)).toBeGreaterThanOrEqual(4.5);

      // Отправка недоступна, пока нет названия или точки (AC #1).
      await expect(submit).toBeDisabled();
      await page.getByTestId("proposal-name").fill(name);
      await expect(submit).toBeDisabled();

      // Поля формы: описание, адрес и снаряд «Турник» — по нему площадку ищет фильтр.
      await page.getByTestId("proposal-description").fill("Два турника и брусья, резиновое покрытие.");
      await page.getByTestId("proposal-address").fill("ул. E2E, 46");
      await dialog.getByRole("button", { name: "Турник", exact: true }).click();

      // Подсказка о возможном дубле — подменённым ответом поиска (как у окна заявки):
      // она появляется и в админском режиме, но отправку не блокирует (AC #4, ADR 0008 §4).
      await page.route(
        /\/api\/sites\?/,
        (route) =>
          route.fulfill({
            status: 200,
            json: {
              sites: [
                {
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
                },
              ],
            },
          }),
      );

      // Точка — тем же выбором, что у гостя. Клик на 200 px левее центра: площадка
      // появится в стороне от центра города и не собьёт параллельные тесты, которые
      // выбирают «одинокую» площадку ближайшей к центру.
      await page.getByTestId("proposal-point").click();
      await expect(page.getByTestId("picking-hint")).toBeVisible();
      await page.mouse.click(
        (page.viewportSize()?.width ?? 1280) / 2 - 200,
        (page.viewportSize()?.height ?? 720) / 2,
      );
      await expect(page.getByTestId("draft-pin")).toBeVisible();

      const hint = page.getByTestId("proposal-duplicate-hint");
      await expect(hint).toContainText("«Турники у школы» — 32 м");
      await expect(submit).toBeEnabled();

      // Точка читается с карты целиком: координаты клика точнее любых расчётов в тесте.
      const draft = await page.getByTestId("map-root").getAttribute("data-draft-point");
      const [lon, lat] = (draft ?? "").split(",").map(Number);
      expect(Number.isFinite(lon)).toBe(true);
      expect(Number.isFinite(lat)).toBe(true);
      // Дальше поиск дубля снова настоящий — подмена была только для подсказки.
      await page.unroute(/\/api\/sites\?/);

      const created = page.waitForResponse(
        (response) => response.url().endsWith("/api/admin/sites") && response.request().method() === "POST",
      );
      await submit.click();
      const response = await created;
      expect(response.status()).toBe(201);
      siteId = ((await response.json()) as { site: { id: string } }).site.id;

      // Сообщение о результате (role=status) и площадка на карте админа — сразу.
      await expect(
        page.getByRole("status").filter({ hasText: "Площадка добавлена на карту" }),
      ).toBeVisible();
      await expect(page.getByTestId("map-sites-list")).toContainText(name);

      // Публичный API отдаёт площадку сразу: источник user, записи заявки нет.
      const nearby = await page.request.get(`/api/sites?lon=${lon}&lat=${lat}&radius=100&limit=100`);
      const { sites } = (await nearby.json()) as { sites: { name: string | null; source: string }[] };
      expect(sites.find((site) => site.name === name)).toMatchObject({ source: "user" });

      // Гость видит площадку на «/».
      await page.goto("/");
      await page.waitForResponse((res) => res.url().includes("/api/sites/within"));
      await expect(page.getByTestId("map-sites-list")).toContainText(name);

      // Фильтр по снарядам находит добавленную площадку (AC #3).
      await page.getByTestId("toggle-filters").click();
      const filtered = page.waitForResponse(
        (res) => res.url().includes("/api/sites/within") && res.url().includes("equipment=pull_up_bar"),
      );
      await page.getByTestId("equipment-filter").getByRole("button", { name: "Турник", exact: true }).click();
      await filtered;
      await expect(page.getByTestId("map-sites-list")).toContainText(name);
    } finally {
      // Собственная площадка удаляется целиком — база остаётся как была.
      if (siteId) {
        await deleteSite(getDb(), siteId);
      }
      await closeDb();
    }
  });
});

test.describe("admin edits and deletes sites", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    testInfo.setTimeout(60_000);
    await stubMapStyle(page);
  });

  /**
   * Пустое место для посева: в радиусе 60 м нет чужих площадок — после «Вы здесь»
   * клик по центру карты попадает в нашу метку и не задевает соседние.
   */
  const findFreeSpot = async (page: Page): Promise<{ lon: number; lat: number }> => {
    for (const spot of [
      { lon: 27.52, lat: 53.9 },
      { lon: 27.51, lat: 53.895 },
      { lon: 27.53, lat: 53.91 },
      { lon: 27.5, lat: 53.93 },
    ]) {
      const nearby = await page.request.get(
        `/api/sites?lon=${spot.lon}&lat=${spot.lat}&radius=60&limit=1`,
      );
      const { sites } = (await nearby.json()) as { sites: unknown[] };
      if (sites.length === 0) {
        return spot;
      }
    }
    throw new Error("Не нашлось свободного места для посева площадки");
  };

  const waitForSiteMutation = (page: Page, siteId: string, method: "PATCH" | "DELETE") =>
    page.waitForResponse(
      (response) =>
        response.url().includes(`/api/admin/sites/${siteId}`) && response.request().method() === method,
    );

  test("«Редактировать» saves the changes at once; guests see them, the moved point stays", async ({
    page,
  }) => {
    const name = `E2E правка ${Date.now()}`;
    const newName = `${name} — новая`;
    let siteId: string | null = null;
    let photoId: string | null = null;

    try {
      const spot = await findFreeSpot(page);
      const seeded = await createOwnSite(
        getDb(),
        {
          name,
          description: "Два турника и брусья.",
          address: "ул. E2E, 47",
          location: spot,
          equipment: ["pull_up_bar"],
        },
        { city: "minsk", photo: seededPhoto() },
      );
      siteId = seeded.id;
      photoId = seeded.photoId;

      await loginAsAdmin(page);
      await openSiteCard(page, { externalId: seeded.externalId, name: seeded.name, location: spot }, "/admin");

      // Карточка в админке: единственная кнопка — «Редактировать» (AC #1).
      const card = page.getByTestId("site-card");
      await expect(card).toBeVisible();
      expect(await contrastOf(page.getByTestId("admin-card-edit"))).toBeGreaterThanOrEqual(4.5);
      await expect(page.getByRole("button", { name: "Подробнее" })).toHaveCount(0);
      await page.getByTestId("admin-card-edit").click();

      // Форма редактирования: свои заголовок, пояснение и кнопка; поля заполнены заранее.
      const dialog = page.getByRole("dialog", { name: "Редактировать площадку" });
      await expect(dialog).toBeVisible();
      // Строка согласия — только гостевой форме (ADR 0012 §6).
      await expect(page.getByTestId("form-legal-note")).toHaveCount(0);
      await expect(dialog).toContainText("Изменения сразу появятся у всех пользователей.");
      const submit = page.getByTestId("proposal-submit");
      await expect(submit).toHaveText("Сохранить");
      await expect(page.getByTestId("proposal-name")).toHaveValue(name);
      await expect(page.getByTestId("proposal-address")).toHaveValue("ул. E2E, 47");
      await expect(dialog.getByRole("button", { name: "Турник", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      // Текущее фото — превью публичным адресом; ловушки антибота в админском режиме нет.
      await expect(page.getByTestId("site-photo-preview")).toHaveAttribute(
        "src",
        `/api/photos/${photoId}`,
      );
      await expect(page.getByTestId("proposal-website")).toHaveCount(0);
      // До переноса кнопка точки читается «Переместить точку на карте».
      await expect(page.getByTestId("proposal-point")).toContainText("Переместить точку на карте");

      // Смена названия и снаряда.
      await page.getByTestId("proposal-name").fill(newName);
      await dialog.getByRole("button", { name: "Брусья", exact: true }).click();
      const saved = waitForSiteMutation(page, siteId, "PATCH");
      await submit.click();
      expect((await saved).status()).toBe(200);

      // Сообщение о результате; карточка осталась открытой и показывает свежие данные.
      await expect(
        page.getByRole("status").filter({ hasText: "Изменения сохранены" }),
      ).toBeVisible();
      await expect(card).toContainText(newName);

      // Гость видит правку сразу: публичный API отдаёт новые значения, фото не трогали.
      const nearby = await page.request.get(
        `/api/sites?lon=${spot.lon}&lat=${spot.lat}&radius=100&limit=10`,
      );
      const { sites } = (await nearby.json()) as {
        sites: { name: string | null; equipment: string[] }[];
      };
      const edited = sites.find((site) => site.name === newName);
      expect(edited).toMatchObject({
        equipment: expect.arrayContaining(["pull_up_bar", "parallel_bars"]),
      });
      expect((await page.request.get(`/api/photos/${photoId}`)).status()).toBe(200);

      // Перенос точки: черновик-метка, «Точка выбрана · изменить», новая точка у гостей.
      // Геокодер подменён: если нетронутое правило сломается, тест упадёт детерминированно,
      // а не настоящим Nominatim; в режиме правки адрес не перезаписывается (ADR 0013 §3).
      await page.route(/\/api\/geocode\?/, (route) =>
        route.fulfill({ status: 200, json: { address: "Не этот адрес, 1" } }),
      );
      await page.getByTestId("admin-card-edit").click();
      await expect(dialog).toBeVisible();
      await expect(page.getByTestId("proposal-address")).toHaveValue("ул. E2E, 47");
      await page.getByTestId("proposal-point").click();
      await page.mouse.click(
        (page.viewportSize()?.width ?? 1280) / 2 - 220,
        (page.viewportSize()?.height ?? 720) / 2,
      );
      await expect(page.getByTestId("draft-pin")).toBeVisible();
      await expect(page.getByTestId("proposal-point")).toContainText("Точка выбрана · изменить");
      // Адрес площадки пережил перенос точки без автозаполнения.
      await expect(page.getByTestId("proposal-address")).toHaveValue("ул. E2E, 47");
      const draft = await page.getByTestId("map-root").getAttribute("data-draft-point");
      const [lon, lat] = (draft ?? "").split(",").map(Number);

      const moved = waitForSiteMutation(page, siteId, "PATCH");
      await submit.click();
      expect((await moved).status()).toBe(200);
      await expect(
        page.getByRole("status").filter({ hasText: "Изменения сохранены" }),
      ).toBeVisible();

      const atNewSpot = await page.request.get(`/api/sites?lon=${lon}&lat=${lat}&radius=100&limit=10`);
      const { sites: movedSites } = (await atNewSpot.json()) as { sites: { name: string | null }[] };
      expect(movedSites.some((site) => site.name === newName)).toBe(true);
    } finally {
      // Площадка после теста удалена продуктивным путём; строку подчищаем на случай сбоя.
      if (siteId) {
        await removeSiteRowForCheck(siteId);
      }
      await closeDb();
    }
  });

  test("«Удалить» asks for confirmation; the cancel returns, the delete removes the site with its photo", async ({
    page,
  }) => {
    const name = `E2E удаление ${Date.now()}`;
    let siteId: string | null = null;
    let photoId: string | null = null;

    try {
      const spot = await findFreeSpot(page);
      const seeded = await createOwnSite(
        getDb(),
        {
          name,
          description: "Два турника и брусья.",
          address: "ул. E2E, 48",
          location: spot,
          equipment: ["pull_up_bar"],
        },
        { city: "minsk", photo: seededPhoto() },
      );
      siteId = seeded.id;
      photoId = seeded.photoId;

      await loginAsAdmin(page);
      await openSiteCard(page, { externalId: seeded.externalId, name: seeded.name, location: spot }, "/admin");
      await page.getByTestId("admin-card-edit").click();

      // Удаление: сначала подтверждение (AC #4).
      const deleteButton = page.getByTestId("site-delete");
      expect(await contrastOf(deleteButton)).toBeGreaterThanOrEqual(4.5);
      await deleteButton.click();
      const confirm = page.getByTestId("site-delete-confirm");
      await expect(confirm).toContainText("Удалить площадку с карты навсегда?");
      // Фокус — на «Отмена»: подтверждение доступно с клавиатуры, безопасное действие под рукой.
      await expect(page.getByTestId("site-delete-cancel")).toBeFocused();
      expect(
        await contrastOf(page.getByTestId("site-delete-confirm-button")),
      ).toBeGreaterThanOrEqual(4.5);

      await page.getByTestId("site-delete-cancel").click();
      await expect(page.getByTestId("site-delete-confirm")).toHaveCount(0);
      await expect(page.getByTestId("site-delete")).toBeFocused();

      // Само удаление.
      await deleteButton.click();
      const gone = waitForSiteMutation(page, siteId, "DELETE");
      await page.getByTestId("site-delete-confirm-button").click();
      expect((await gone).status()).toBe(204);

      await expect(
        page.getByRole("status").filter({ hasText: "Площадка удалена" }),
      ).toBeVisible();
      await expect(page.getByTestId("site-card")).toHaveCount(0);
      await expect(page.getByTestId("map-sites-list")).not.toContainText(name);
      expect((await page.request.get(`/api/sites/${siteId}`)).status()).toBe(404);
      // Своя площадка ушла целиком — вместе с фото.
      expect((await page.request.get(`/api/photos/${photoId}`)).status()).toBe(404);
    } finally {
      if (siteId) {
        await removeSiteRowForCheck(siteId);
      }
      await closeDb();
    }
  });

  test("an OSM site keeps its object link through the edit and disappears after the delete", async ({
    page,
  }) => {
    const name = `E2E OSM ${Date.now()}`;
    const newName = `${name} — правка`;
    const externalId = `node/947${Date.now()}`;
    let siteId: string | null = null;

    try {
      const spot = await findFreeSpot(page);
      await upsertOsmSites(getDb(), [
        {
          externalId,
          city: "minsk",
          name,
          location: spot,
          equipment: ["pull_up_bar"],
          sourceTags: { leisure: "fitness_station" },
        },
      ]);
      const nearby = await page.request.get(
        `/api/sites?lon=${spot.lon}&lat=${spot.lat}&radius=100&limit=10`,
      );
      const seeded = (
        (await nearby.json()) as { sites: { id: string; name: string | null }[] }
      ).sites.find((site) => site.name === name);
      expect(seeded).toBeDefined();
      siteId = seeded?.id ?? null;

      await loginAsAdmin(page);
      await openSiteCard(page, { externalId, name, location: spot }, "/admin");
      await page.getByTestId("admin-card-edit").click();

      // Ссылка на объект OSM — в форме правки, а не только в гостевом «Подробнее» (AC #3).
      const dialog = page.getByRole("dialog", { name: "Редактировать площадку" });
      await expect(dialog).toBeVisible();
      const osmLink = page.getByTestId("edit-osm-link");
      await expect(osmLink).toBeVisible();
      await expect(osmLink).toHaveAttribute("href", expect.stringContaining("openstreetmap.org"));

      await page.getByTestId("proposal-name").fill(newName);
      const saved = waitForSiteMutation(page, siteId ?? "", "PATCH");
      await page.getByTestId("proposal-submit").click();
      expect((await saved).status()).toBe(200);
      await expect(
        page.getByRole("status").filter({ hasText: "Изменения сохранены" }),
      ).toBeVisible();

      // Гость видит новое название; площадка осталась из OSM с тем же объектом.
      const after = await page.request.get(
        `/api/sites?lon=${spot.lon}&lat=${spot.lat}&radius=100&limit=10`,
      );
      const edited = (
        (await after.json()) as {
          sites: { id: string; name: string | null; externalId: string | null; source: string }[];
        }
      ).sites.find((site) => site.id === siteId);
      expect(edited).toMatchObject({ name: newName, source: "osm", externalId });

      // Удаление: площадка из OSM пропадает с карты и из публичного API.
      await page.getByTestId("admin-card-edit").click();
      await expect(dialog).toBeVisible();
      await page.getByTestId("site-delete").click();
      const gone = waitForSiteMutation(page, siteId ?? "", "DELETE");
      await page.getByTestId("site-delete-confirm-button").click();
      expect((await gone).status()).toBe(204);
      await expect(
        page.getByRole("status").filter({ hasText: "Площадка удалена" }),
      ).toBeVisible();
      expect((await page.request.get(`/api/sites/${siteId}`)).status()).toBe(404);
    } finally {
      // Мягко удалённая запись площадки из OSM уходит целиком — вместе с внешним идентификатором.
      if (siteId) {
        await removeSiteRowForCheck(siteId);
      }
      await closeDb();
    }
  });
});

import { expect, test } from "@playwright/test";

test("about page shows the Minsk pilot and OSM attribution", async ({ page }) => {
  await page.goto("/about");

  await expect(page.getByRole("heading", { name: "Playgrounds" })).toBeVisible();
  await expect(page.getByText("Пилотный город — Минск")).toBeVisible();
  // Фраза о «следующей фазе» устарела: карта уже работает.
  await expect(page.getByText("появится в следующей фазе")).toHaveCount(0);

  const attribution = page.getByRole("link", { name: /OpenStreetMap/ });
  await expect(attribution).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
});

test("about page links to the privacy policy and the terms", async ({ page }) => {
  await page.goto("/about");

  await expect(
    page.getByRole("link", { name: "Политика конфиденциальности" }),
  ).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "Условия использования" })).toHaveAttribute(
    "href",
    "/terms",
  );
});

test("about page scrolls to the last site on a phone", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto("/about");

  const last = page.locator('[data-testid="site"]').last();
  await expect(last).toBeAttached();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 0.9 });
  await context.close();
});

test("about page lists nearby sites from PostGIS", async ({ page }) => {
  await page.goto("/about");

  await expect(page.locator('[data-testid="site"]').first()).toBeVisible();
});

test("about page names equipment in words, not with data keys", async ({ page }) => {
  await page.goto("/about");

  const list = page.getByTestId("sites");
  await expect(list).toBeVisible();
  const dataKeys = [
    "pull_up_bar",
    "parallel_bars",
    "monkey_bars",
    "rings",
    "wall_bars",
    "dip_bars",
    "sit_up_bench",
  ].join("|");
  expect(await list.innerText()).not.toMatch(new RegExp(dataKeys));
});

test("nearby API returns sites JSON", async ({ request }) => {
  const response = await request.get(
    "/api/sites?lon=27.5615&lat=53.9045&radius=10000&limit=10",
  );

  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(Array.isArray(body.sites)).toBe(true);
});

test("site card API returns one site by id; an unknown site and photo are 404", async ({
  request,
}) => {
  const list = await (
    await request.get("/api/sites/within?west=27&south=53.7&east=28&north=54.2&limit=500")
  ).json();
  // Параллельные e2e-сценарии создают в той же области свои площадки с source=user
  // («ул. E2E…»): карточку проверяем на сидированной площадке из OSM, не на первой попавшейся.
  const site = list.sites.find(
    (candidate: { source: string }) => candidate.source === "osm",
  );
  expect(site).toBeDefined();
  // Площадка в области приходит с полями карточки (спецификация 0004).
  expect(site).toMatchObject({
    id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    externalId: expect.stringMatching(/^(node|way|relation)\/\d+$/),
    source: "osm",
    description: null,
    address: null,
    photoId: null,
  });

  const card = await request.get(`/api/sites/${site.id}`);
  expect(card.status()).toBe(200);
  expect((await card.json()).site).toEqual(site);

  const unknown = "123e4567-e89b-42d3-a456-426614174000";
  expect((await request.get(`/api/sites/${unknown}`)).status()).toBe(404);
  // Идентификатор не uuid: до базы запрос не доходит.
  expect((await request.get("/api/sites/not-an-id")).status()).toBe(400);
  expect((await request.get(`/api/photos/${unknown}`)).status()).toBe(404);
  expect((await request.get("/api/photos/not-an-id")).status()).toBe(400);
});

const unknownId = "123e4567-e89b-42d3-a456-426614174000";

test("site API stays read-only: writes are rejected", async ({ request }) => {
  // Сервис не записывает ничего от пользователя: у этих маршрутов есть только GET.
  for (const path of [
    "/api/sites",
    "/api/sites/within",
    "/api/health",
    `/api/sites/${unknownId}`,
    `/api/photos/${unknownId}`,
  ]) {
    const response = await request.post(path);
    expect(response.status(), path).toBe(405);
  }
});

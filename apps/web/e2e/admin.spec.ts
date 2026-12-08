import { expect, test, type Page } from "@playwright/test";

import { ADMIN_EMAIL, ADMIN_PASSWORD } from "./support/admin";

/*
 * Вход администратора. Сервер получает тестовые ADMIN_EMAIL/ADMIN_PASSWORD_HASH из
 * webServer.env (playwright.config.ts), поэтому production-секреты здесь не нужны.
 * Лимит 5/15 проверяется unit-тестами: параллельные тесты делят один IP.
 */
test.describe.configure({ mode: "serial" });

const sessionCookie = async (page: Page) =>
  (await page.context().cookies()).find((cookie) => cookie.name === "admin_session");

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

test("the right credentials open the admin state; «Выйти» returns to the form and deletes the cookie", async ({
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
  await expect(page.getByTestId("admin-home")).toBeVisible();
  await expect(page.getByTestId("admin-home-email")).toHaveText(
    `Вы вошли как ${ADMIN_EMAIL}`,
  );

  const cookie = await sessionCookie(page);
  expect(cookie).toBeDefined();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/" });
  const expiresIn = (cookie?.expires ?? 0) - Date.now() / 1000;
  expect(expiresIn).toBeGreaterThan(11 * 60 * 60);
  expect(expiresIn).toBeLessThan(13 * 60 * 60);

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

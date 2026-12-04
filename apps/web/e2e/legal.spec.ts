import { expect, test } from "@playwright/test";

const pages = [
  ["/privacy", "Политика конфиденциальности"],
  ["/terms", "Условия использования"],
] as const;

for (const [path, title] of pages) {
  test(`${path} opens, names the draft status and mentions OpenStreetMap`, async ({ page }) => {
    await page.goto(path);

    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    // Тексты — черновик до проверки юристом: это сказано прямо на странице.
    await expect(page.getByText("Черновик")).toBeVisible();
    await expect(
      page.getByRole("link", { name: /OpenStreetMap/ }).first(),
    ).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    await expect(page.getByRole("link", { name: "Обратно" })).toHaveAttribute("href", "/about");
  });

  test(`${path} scrolls to the end on a narrow phone`, async ({ browser }) => {
    // 320 px — самый узкий из ходовых телефонов: на нём заголовок теснее всего.
    const width = 320;
    const context = await browser.newContext({
      viewport: { width, height: 800 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(path);

    const back = page.getByRole("link", { name: "Обратно" });
    await back.scrollIntoViewIfNeeded();
    await expect(back).toBeInViewport({ ratio: 0.9 });

    // Заголовок («Политика конфиденциальности») не уезжает за край экрана
    // и не оставляет висящей последней буквы.
    const heading = await page
      .locator(".text-page h1")
      .evaluate((element) => element.getBoundingClientRect().height);
    expect(heading).toBeLessThanOrEqual(72);
    const scrollWidth = await page
      .locator(".text-page")
      .evaluate((element) => element.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);
    await context.close();
  });
}

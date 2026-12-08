import { expect, test, type Page } from "@playwright/test";

const pages = [
  ["/privacy", "Политика конфиденциальности"],
  ["/terms", "Условия использования"],
] as const;

/** Самая узкая допустимая строка заголовка — доля ширины заголовка. */
const MIN_LINE_SHARE = 0.2;

/** Максимальное число строк заголовка на самом узком телефоне. */
const MAX_LINES = 3;

/**
 * Ширины строк текста заголовка — доли ширины самого заголовка. Прямоугольник выделения
 * отдаётся по одному на строку текста.
 */
const headingLineShares = (page: Page): Promise<number[]> =>
  page.locator(".text-page h1").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const width = element.getBoundingClientRect().width;
    const byLine = new Map<number, number>();
    for (const rect of range.getClientRects()) {
      const top = Math.round(rect.top);
      byLine.set(top, (byLine.get(top) ?? 0) + rect.width);
    }
    return [...byLine.values()].map((line) => line / width);
  });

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
    // и не оставляет висящей последней буквы. Ширина букв зависит от системных шрифтов:
    // на Ubuntu (CI) заголовок заметно шире, чем на macOS, и занимает не две строки, а три.
    // Поэтому меряются строки, а не пиксели: их немного и ни одна не состоит из буквы-сироты.
    const lines = await headingLineShares(page);
    expect(lines.length).toBeLessThanOrEqual(MAX_LINES);
    for (const share of lines) {
      expect(share).toBeGreaterThanOrEqual(MIN_LINE_SHARE);
    }
    const scrollWidth = await page
      .locator(".text-page")
      .evaluate((element) => element.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);
    await context.close();
  });
}

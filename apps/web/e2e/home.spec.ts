import { expect, test } from "@playwright/test";

test("about page shows the Minsk pilot and OSM attribution", async ({ page }) => {
  await page.goto("/about");

  await expect(page.getByRole("heading", { name: "Playgrounds" })).toBeVisible();
  await expect(page.getByText("Пилотный город — Минск")).toBeVisible();

  const attribution = page.getByRole("link", { name: /OpenStreetMap/ });
  await expect(attribution).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
});

test("about page lists nearby sites from PostGIS", async ({ page }) => {
  await page.goto("/about");

  await expect(page.locator('[data-testid="site"]').first()).toBeVisible();
});

test("nearby API returns sites JSON", async ({ request }) => {
  const response = await request.get(
    "/api/sites?lon=27.5615&lat=53.9045&radius=10000&limit=10",
  );

  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(Array.isArray(body.sites)).toBe(true);
});

import { expect, test } from "@playwright/test";

test("3D avatar preview and first-person cabin render with WebGL", async ({ page }) => {
  test.setTimeout(90_000);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".status")).toContainText("Connected");

  await expect(page.locator(".character-preview canvas")).toBeVisible();
  await page.getByLabel("Your name").fill("WebGL passenger");
  await page.getByRole("button", { name: /Create a private van/ }).click();

  await expect(page.locator(".room-heading")).toBeVisible();
  const sceneCanvas = page.locator(".van3d-viewport canvas");
  await expect(sceneCanvas).toBeVisible();
  await expect(page.locator(".van3d-fallback")).toHaveCount(0);
  const bounds = await sceneCanvas.boundingBox();
  expect(bounds?.width).toBeGreaterThan(100);
  expect(bounds?.height).toBeGreaterThan(100);
});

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

  // Exercise first-person look input from the passenger seat after the cabin shell is built.
  const centerX = bounds!.x + bounds!.width / 2;
  const centerY = bounds!.y + bounds!.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 140, centerY - 35, { steps: 8 });
  await page.mouse.up();
  await page.locator(".van3d-viewport").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(sceneCanvas).toBeVisible();
  await expect(page.locator(".van3d-fallback")).toHaveCount(0);

  // Photo controls remain available after the renderer has initialized.
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await expect(zoomIn).toBeEnabled();
  await expect(zoomOut).toBeEnabled();
  await zoomIn.click();
  await zoomOut.click();

  // Capture synchronously on user activation and verify the browser download.
  const photoButton = page.getByRole("button", { name: "Take a photo of the current van view" });
  await expect(photoButton).toBeEnabled();
  const photoDownload = page.waitForEvent("download");
  await photoButton.click();
  const download = await photoDownload;
  expect(download.suggestedFilename()).toMatch(/^vansantai7-.*\.png$/);
  await page.getByRole("button", { name: /MEMORIES/ }).click();
  await expect(page.locator(".van3d-memories-grid img")).toHaveCount(1);
});

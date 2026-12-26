import { expect, test } from "@playwright/test";

test("host and guest share a journey, chat, music permissions and reconnect recovery", async ({ browser }) => {
  test.setTimeout(90_000);
  const pages = [];
  const openPage = async () => {
    console.log("E2E: opening browser page");
    const page = await browser.newPage();
    pages.push(page);
    // The server-flow E2E does not test GPU rendering; keep WebGL contexts out of CI.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.addInitScript(() => {
      const originalGetContext = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
        configurable: true,
        value: function (contextId: string, ...args: unknown[]) {
          if (contextId.startsWith("webgl")) return null;
          return Reflect.apply(originalGetContext, this, [contextId, ...args]);
        },
      });
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".status")).toContainText("Connected");
    console.log("E2E: browser connected");
    return page;
  };

  try {
    const host = await openPage();
    await expect(host.locator(".avatar-customizer")).toBeVisible();
    await expect(host.locator(".character-preview-fallback")).toBeVisible();
    await host.getByLabel("Hair style").selectOption("curly");
    await host.getByLabel("Outfit").selectOption("#d17c65");
    await host.getByLabel("Avatar accessory").selectOption("headphones");
    await expect(host.getByLabel("Hair style")).toHaveValue("curly");
    await expect(host.getByLabel("Avatar accessory")).toHaveValue("headphones");
    await expect(host.getByLabel("Outfit")).toHaveValue("#d17c65");
    await host.getByLabel("Your name").fill("Host");
    await host.getByRole("button", { name: /Create a private van/ }).click();
    console.log("E2E: host created room");
    await expect(host.locator(".room-heading")).toBeVisible();
    await expect(host.locator(".van3d-shell")).toBeVisible();
    await expect(host.locator(".van3d-live")).toContainText("WAITING TO DEPART");
    await expect(host.locator(".van3d-look-hint")).toHaveText("DRAG TO LOOK · RIGHT-CLICK OBJECTS");
    await expect(host.locator(".van3d-fallback")).toBeVisible();
    await expect(host.locator(".chat-drawer")).toHaveJSProperty("open", false);
    await expect(host.locator(".journey-tools")).toHaveJSProperty("open", false);
    const heading = await host.locator(".room-heading .eyebrow").innerText();
    const code = heading.split("·").at(-1)?.trim();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    console.log("E2E: first-person room UI loaded");

    const guest = await openPage();
    await guest.getByLabel("Your name").fill("Guest");
    await guest.getByLabel("Room code").fill(code!);
    await guest.getByRole("button", { name: "Join", exact: true }).click();
    await expect(host.locator(".member-count")).toHaveText("2/7");
    await expect(guest.locator(".van3d-shell")).toBeVisible();
    await guest.locator(".seat-picker select").selectOption("2");
    await expect(guest.locator(".seat-picker select")).toHaveValue("2");
    console.log("E2E: guest selected an available seat");

    await host.locator(".avatar-room-tools summary").click();
    await host.getByRole("button", { name: "Night owl avatar preset" }).click();
    await expect(host.getByLabel("Room avatar accessory")).toHaveValue("headphones");
    await expect(guest.locator(".people-list span").filter({ hasText: "Host" }).locator("i")).toHaveCSS("background-color", "rgb(125, 106, 159)");
    console.log("E2E: live avatar preset synchronized to guest");

    await host.getByRole("button", { name: /Start journey/ }).click();
    await expect(host.locator(".van3d-live")).toContainText("MOONLIT FOREST ROAD");
    await expect(guest.locator(".van3d-live")).toContainText("MOONLIT FOREST ROAD");
    console.log("E2E: shared journey started");

    await host.locator(".chat-drawer-toggle").click();
    await guest.locator(".chat-drawer-toggle").click();
    await host.getByPlaceholder("Send a little something…").fill("Hello from the host");
    await host.getByRole("button", { name: "Send message" }).click();
    await expect(guest.getByText("Hello from the host")).toBeVisible();
    console.log("E2E: chat delivered");
    await host.getByRole("button", { name: "Wave" }).click();
    await expect(guest.locator(".gesture-notice")).toHaveText("Host waved hello");
    console.log("E2E: passenger gesture synchronized");

    await host.locator(".journey-tools > .journey-tools-toggle").click();
    await guest.locator(".journey-tools > .journey-tools-toggle").click();
    await expect(guest.locator(".video-form input")).toBeDisabled();
    await expect(guest.locator(".video-form button")).toBeDisabled();
    await host.locator(".music-person").filter({ hasText: "Guest" }).locator("input").click();
    await expect(guest.locator(".video-form input")).toBeEnabled();
    await expect(guest.locator(".video-form button")).toBeEnabled();
    console.log("E2E: host granted guest music permission");
    await guest.locator(".video-form input").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await guest.getByRole("button", { name: "Share", exact: true }).click();
    console.log("E2E: guest shared YouTube video");
    await expect(host.locator("iframe[title=\"Shared YouTube video\"]")).toHaveAttribute("src", /dQw4w9WgXcQ/);
    await guest.getByRole("button", { name: "Play", exact: true }).click();
    await expect(host.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await guest.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(host.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await guest.getByRole("button", { name: "Seek forward 10 seconds" }).click();
    await expect(host.getByRole("button", { name: "Play", exact: true })).toBeVisible();

    await host.getByLabel("Cabin lights").selectOption("off");
    await expect(guest.getByLabel("Cabin lights")).toHaveValue("off");
    await host.getByLabel("Weather").selectOption("rain");
    await host.getByLabel("Time of day").selectOption("dusk");
    await host.getByRole("button", { name: "Open shared rest stop" }).click();
    await expect(guest.getByText("At the lakeside stop")).toBeVisible();
    await guest.getByRole("button", { name: /Postcard/ }).click();
    await expect(host.locator(".experience-feedback")).toContainText("Guest shared a postcard");
    console.log("E2E: cabin ambience and rest-stop activities synchronized");

    await host.getByRole("button", { name: "Start trivia" }).click();
    await expect(guest.locator(".trivia-question")).toContainText("Red Planet");
    await guest.getByRole("button", { name: "Mars" }).click();
    await expect(host.locator(".trivia-scores")).toContainText("Guest: 1");
    await host.getByRole("button", { name: "Next question" }).click();
    await expect(guest.locator(".trivia-question")).toContainText("largest ocean");
    console.log("E2E: server-authoritative trivia round synchronized");

    await host.reload({ waitUntil: "domcontentloaded" });
    await expect(host.locator(".room-heading")).toBeVisible();
    await expect(host.locator(".member-count")).toHaveText("2/7");
    await expect(host.locator(".van3d-live")).toContainText("MOONLIT FOREST ROAD");
    await host.locator(".chat-drawer-toggle").click();
    await host.locator(".journey-tools-toggle").click();
    await expect(host.locator(".music-permissions")).toBeVisible();
    console.log("E2E: host recovered after refresh");
    await expect(host.locator("iframe[title=\"Shared YouTube video\"]")).toHaveAttribute("src", /dQw4w9WgXcQ/);

    await host.getByPlaceholder("Send a little something…").fill("Back after refresh");
    await host.getByRole("button", { name: "Send message" }).click();
    await expect(guest.getByText("Back after refresh")).toBeVisible();
  } finally {
    await Promise.all(pages.map(page => page.close()));
  }
});

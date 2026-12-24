import { expect, test } from "@playwright/test";

test("create a seven-seat room, chat in real time and reject the eighth participant", async ({ browser }) => {
  test.setTimeout(90_000);
  const pages = [];
  const openPage = async () => {
    const page = await browser.newPage();
    pages.push(page);
    await page.goto("/");
    await expect(page.locator(".status")).toContainText("Connected");
    return page;
  };

  try {
    const host = await openPage();
    await host.getByLabel("Your name").fill("Host");
    await host.getByRole("button", { name: /Create a private van/ }).click();
    await expect(host.locator(".room-heading")).toBeVisible();
    const heading = await host.locator(".room-heading .eyebrow").innerText();
    const code = heading.split("·").at(-1)?.trim();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    const guests = [];
    for (let index = 1; index <= 6; index++) {
      const guest = await openPage();
      guests.push(guest);
      await guest.getByLabel("Your name").fill(`Guest ${index}`);
      await guest.getByLabel("Room code").fill(code!);
      await guest.getByRole("button", { name: "Join", exact: true }).click();
      await expect(guest.locator(".member-count")).toHaveText(`${index + 1}/7`);
    }

    await host.getByPlaceholder("Send a little something…").fill("Hello from the host");
    await host.getByRole("button", { name: "Send message" }).click();
    await expect(guests[0]!.getByText("Hello from the host")).toBeVisible();

    await guests[0]!.locator(".video-form input").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(guests[0]!.locator(".video-form button")).toBeDisabled();
    await host.getByText("Guest 1", { exact: true }).last().click();
    await host.locator(".music-person input").first().check();
    await expect(guests[0]!.locator(".video-form button")).toBeEnabled();
    await guests[0]!.locator(".video-form input").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await host.getByRole("button", { name: "Share", exact: true }).click();
    await expect(guests[0]!.locator("iframe[title=\"Shared YouTube video\"]")).toHaveAttribute("src", /dQw4w9WgXcQ/);

    await host.reload();
    await expect(host.locator(".room-heading")).toBeVisible();
    await expect(host.locator(".member-count")).toHaveText("7/7");
    await expect(host.locator("iframe[title=\"Shared YouTube video\"]")).toHaveAttribute("src", /dQw4w9WgXcQ/);
    await host.getByPlaceholder("Send a little something…").fill("Back after refresh");
    await host.getByRole("button", { name: "Send message" }).click();
    await expect(guests[0]!.getByText("Back after refresh")).toBeVisible();

    const eighth = await openPage();
    await eighth.getByLabel("Your name").fill("Guest 7");
    await eighth.getByLabel("Room code").fill(code!);
    await eighth.getByRole("button", { name: "Join", exact: true }).click();
    await expect(eighth.locator(".error")).toContainText("full (7/7)");
    await expect(guests[0]!.locator(".member-count")).toHaveText("7/7");
  } finally {
    await Promise.all(pages.map(page => page.close()));
  }
});

import { expect, test } from "@playwright/test";

test("game homepage hides dev dashboard and /dev01 verifies health, WS, and room creation", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "TFI Cards" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dev Dashboard" })).toHaveCount(0);

  // Accessing /dev falls back to the game homepage.
  await page.goto("/dev");
  await expect(page.getByRole("heading", { name: "TFI Cards" })).toBeVisible();

  // Navigate directly to the hidden verification dashboard at /dev01 and verify reload works.
  await page.goto("/dev01");
  await expect(page).toHaveURL(/\/dev01$/);
  await page.reload();
  await expect(page).toHaveURL(/\/dev01$/);

  await expect(page.getByTestId("health-status")).toContainText("Online", {
    timeout: 10_000,
  });

  // Verify stateless WebSocket echo connectivity test.
  await page.getByRole("button", { name: "Test WS" }).click();
  await expect(page.getByTestId("ws-test-status")).toContainText("Connected", {
    timeout: 10_000,
  });

  // Verify Back to Game link returns to / and reload works.
  await page.getByRole("link", { name: "Back to Game" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "TFI Cards" })).toBeVisible();

  // Verify Durable Object room creation & WebSocket join flow from /dev01.
  await page.goto("/dev01");
  await page.getByLabel("Temporary Nickname").fill("PrabhasFan");
  await page.getByRole("button", { name: "Create New Room" }).click();

  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}$/);
  await expect(page.getByTestId("player-list")).toContainText("PrabhasFan");
  await expect(page.getByTestId("player-list")).toContainText("Host");

  // Open room menu to ping and leave cleanly.
  await page.getByTestId("room-menu-button").click();
  await page.getByRole("button", { name: "Ping" }).click();
  await page.getByTestId("room-menu-button").click();
  await page.getByRole("button", { name: "Leave Room" }).click();
  await expect(page).toHaveURL(/\/$/);
});

import { expect, test } from "@playwright/test";

test("game homepage navigates to /dev dashboard and verifies health, WS, and room POC", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "TFI Cards" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dev Dashboard" })).toBeVisible();

  // Navigate to the verification dashboard at /dev and verify direct refresh works.
  await page.getByRole("link", { name: "Dev Dashboard" }).click();
  await expect(page).toHaveURL(/\/dev$/);
  await page.reload();
  await expect(page).toHaveURL(/\/dev$/);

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

  // Verify Durable Object room creation & WebSocket join flow from /dev.
  await page.getByRole("link", { name: "Dev Dashboard" }).click();
  await page.getByLabel("Temporary Nickname").fill("PrabhasFan");
  await page.getByRole("button", { name: "Create New Room" }).click();

  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}$/);
  await expect(page.getByTestId("room-connection-status")).toContainText("connected", {
    timeout: 10_000,
  });
  await expect(page.getByTestId("player-list")).toContainText("PrabhasFan");
  await expect(page.getByTestId("player-list")).toContainText("Host");

  // Verify ping round-trip inside the Durable Object room.
  await page.getByRole("button", { name: "Ping Room" }).click();
  await expect(page.getByText(/Server pong/)).toBeVisible({ timeout: 5_000 });

  // Leave room returns cleanly to game homepage.
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/$/);
});

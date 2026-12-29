import { expect, test } from "@playwright/test";

test("home screen renders TFI Cards branding, health check, WS test, and room POC", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "TFI Cards" })).toBeVisible();
  await expect(page.getByTestId("health-status")).toContainText("Online", {
    timeout: 10_000,
  });

  // Verify stateless WebSocket echo connectivity test.
  await page.getByRole("button", { name: "Test WS" }).click();
  await expect(page.getByTestId("ws-test-status")).toContainText("Connected", {
    timeout: 10_000,
  });

  // Verify Durable Object room creation & WebSocket join flow.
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

  // Leave room returns cleanly to home screen.
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/$/);
});

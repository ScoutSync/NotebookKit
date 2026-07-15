import { expect, test } from "@playwright/test";

test.describe("host web artifact notebook smoke", () => {
  test("plan approve execute and pin workflow", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByLabel("Agent Prompt")).toBeVisible({ timeout: 90_000 });

    await page.getByRole("button", { name: "Generate Plan" }).click();
    await expect(page.locator("text=Plan:")).toContainText("plan-");

    await page.getByRole("button", { name: "Approve Plan" }).click();
    await expect(page.locator("text=Approval:")).toContainText("approved");

    await page.getByRole("button", { name: "Execute Approved Plan" }).click();
    await expect(page.locator("text=Latest result:")).not.toContainText("none");

    await page.getByRole("button", { name: "Pin Latest Artifact" }).click();
    await expect(page.locator("[aria-label='dashboard-panel']")).toContainText("widget-");
  });
});

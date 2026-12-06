import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("app shell", () => {
  test("renders the blank shell", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Anime Character Asset Workbench");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Anime Character Asset Workbench",
    );
    await expect(page.getByRole("main", { name: "Workspace" })).toBeVisible();
  });

  test("has no serious or critical accessibility violations", async ({ page }) => {
    await page.goto("/");
    const results = await new AxeBuilder({ page }).analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking).toEqual([]);
  });

  test("provides WebGL2 under software rendering", async ({ page }) => {
    await page.goto("/");
    const hasWebGL2 = await page.evaluate(
      () => document.createElement("canvas").getContext("webgl2") !== null,
    );
    expect(hasWebGL2).toBe(true);
  });
});

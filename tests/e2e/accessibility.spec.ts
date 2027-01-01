import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const route of ["/", "/products", "/quote", "/contact", "/admin"]) {
  test(`key accessibility checks on ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
    }))).toEqual([]);
  });
}

test("the name a screen reader says for a link or button holds the words shown on it", async ({ page }) => {
  for (const route of ["/", "/collections/flooring", "/products/flooring-a003-luxury-vinyl-plank", "/search?q=sink", "/cart", "/contact"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withRules(["label-content-name-mismatch"]).analyze();
    expect(violations.flatMap(({ nodes }) => nodes.map(({ html }) => `${route}: ${html.slice(0, 200)}`))).toEqual([]);
  }
});

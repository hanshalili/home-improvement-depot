import { expect, test } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes" && process.env.SHOP_PREVIEW !== "true", "The shop is off in this run.");

test("the shop works with the keyboard alone, and it always shows where you are", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Phones have no Tab key.");
  for (const path of ["/", "/collections/cabinets", "/products/hardware-srz23-cabinet-handle", "/contact"]) {
    await page.goto(path);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    const seen = new Set<string>();
    for (let step = 0; step < 25; step++) {
      await page.keyboard.press("Tab");
      const look = () => page.evaluate(() => {
        const element = document.activeElement as HTMLElement, box = element.getBoundingClientRect(), style = getComputedStyle(element);
        // The search box marks itself with a thicker green edge around the whole box.
        const around = element.closest(".header-search");
        const marked = (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" || Boolean(around && getComputedStyle(around).boxShadow !== "none");
        return { name: `${element.tagName} ${(element.getAttribute("aria-label") || element.textContent || "").trim().slice(0, 40)}`, shown: box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight, marked, body: element === document.body };
      });
      let where = await look();
      // The page glides to whatever takes focus, so give it a moment to arrive.
      for (let tries = 0; !where.shown && tries < 10; tries++) { await page.waitForTimeout(150); where = await look(); }
      expect(where.body, `${path}: focus is lost after ${[...seen].pop()}`).toBe(false);
      expect(where.shown, `${path}: ${where.name} takes focus but is out of sight`).toBe(true);
      expect(where.marked, `${path}: ${where.name} shows no focus mark`).toBe(true);
      seen.add(where.name);
    }
    expect(seen.size, `${path}: focus is stuck`).toBeGreaterThan(8);
  }
  // Buying with the keyboard: add to cart, the cart opens and holds focus, Escape closes it and returns to the button.
  await page.goto("/products/hardware-srz23-cabinet-handle");
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  const add = page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / });
  await add.focus();
  await page.keyboard.press("Enter");
  const cart = page.getByRole("dialog");
  await expect(cart).toBeVisible();
  expect(await cart.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(cart).toBeHidden();
  await expect(add).toBeFocused();
});

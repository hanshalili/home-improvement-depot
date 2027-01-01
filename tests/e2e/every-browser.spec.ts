import { expect, test } from "@playwright/test";

// Chrome, Safari and Firefox each lay out a page and read what is typed in their own way, so these checks run in all three. See playwright.config.ts.
const PHONE = { width: 390, height: 664 };

test("a finger can reach every floor in the rack", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  const floors = page.getByRole("group", { name: "Floors" }).getByRole("radio");
  await expect(floors).toHaveCount(17);
  const covered = await floors.evaluateAll((all) => all.filter((floor) => {
    floor.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const { left, top, width, height } = floor.getBoundingClientRect();
    return width < 40 || [.2, .5, .8].some((part) => document.elementFromPoint(left + width * part, top + height / 2) !== floor);
  }).map((floor) => floor.getAttribute("aria-label")));
  expect(covered).toEqual([]);
});

test("the flooring calculator reads 1,500, and asks when it cannot read the square feet", async ({ page }) => {
  await page.goto("/products/flooring-a003-luxury-vinyl-plank");
  const buy = page.getByRole("complementary", { name: "Buy" }), area = buy.getByLabel("Square feet needed"), boxes = buy.getByLabel(/^Quantity of /);
  const ask = buy.getByText("Type the square feet as one number, such as 250."), add = buy.getByRole("button", { name: /^Add to cart: / });
  const type = async (text: string) => { await area.click(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type(text); };
  await type("1,500 sq ft");
  await expect(boxes).toHaveValue("50");
  await expect(buy).toContainText("50 boxes cover 1508.5 sq ft");
  await expect(ask).toHaveCount(0);
  for (const unclear of ["12x14", "0", "-50"]) {
    await type(unclear);
    await expect(ask).toBeVisible();
    await expect(area).toHaveAttribute("aria-invalid", "true");
    await expect(area).toHaveAccessibleDescription("Type the square feet as one number, such as 250.");
  }
  // One box is never added in place of what could not be read.
  await add.click();
  await expect(area).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("hidepot-cart-v2"))).toBeNull();
  await type("1,500");
  await expect(ask).toHaveCount(0);
  await add.click();
  await expect(page.getByRole("dialog")).toContainText("50 boxes cover 1508.5 sq ft");
});

test("no page slides sideways on the narrowest phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/", "/collections/cabinets", "/products/flooring-a003-luxury-vinyl-plank", "/cart", "/contact", "/privacy"]) {
    await page.goto(path);
    // A long page is only laid out down to where someone has read.
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320);
  }
});

test("the store's email address is read as one, and goes onto a second line only between its words", async ({ page }) => {
  await page.goto("/contact");
  const links = page.getByRole("link", { name: "hello@thehomeimprovementdepot.com" });
  await expect(links).toHaveCount(2);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 640 });
    // Every letter in the order it is seen: line by line, from left to right.
    const seen = await links.evaluateAll((all) => all.map((link) => {
      const letters: { letter: string; top: number; left: number }[] = [];
      const texts = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) for (const [at, letter] of [...texts.currentNode.nodeValue!].entries()) {
        const range = document.createRange();
        range.setStart(texts.currentNode, at);
        range.setEnd(texts.currentNode, at + 1);
        const { top, left } = range.getBoundingClientRect();
        letters.push({ letter, top: Math.round(top), left });
      }
      letters.sort((one, other) => one.top - other.top || one.left - other.left);
      return letters.map(({ letter, top }, at) => `${at && top !== letters[at - 1].top ? "\n" : ""}${letter}`).join("");
    }));
    for (const address of seen) expect(address, `${width} pixels wide`).toMatch(/^hello@\n?thehome\n?improvementdepot\.com$/);
  }
});

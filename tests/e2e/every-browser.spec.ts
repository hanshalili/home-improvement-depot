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

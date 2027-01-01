import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

test.skip(process.env.SHOP_MODE !== "quotes" || process.env.SHOP_PREVIEW === "true", "Only for the shop as customers will get it.");
const SHORT = "Enter a full phone number, or leave it empty.";

/** A cart with one cabinet color in it, and its quote form with everything in it but a phone number. */
async function quoteForm(page: Page): Promise<Locator> {
  await page.goto("/products/cabinets-gray-shaker");
  await page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Gray Shaker");
  await page.goto("/cart");
  const form = page.getByRole("form", { name: "Request a quote" });
  await form.getByLabel("Your name").fill("Test Customer");
  await form.getByLabel("Email address").fill("test@example.com");
  await form.getByLabel("Delivery address, or city and ZIP code").fill("El Centro 92243");
  await form.getByRole("checkbox", { name: /^I agree/ }).check();
  return form;
}
const lastCheck = (page: Page) => page.getByRole("dialog", { name: "Check your order" });
const sent = (page: Page) => page.getByRole("heading", { name: "Your quote request is in." });

test("a phone number with an extension is taken, and one that is too short is caught at its box", async ({ page }) => {
  const form = await quoteForm(page), phone = form.getByLabel("Phone number");
  await phone.fill("555-01");
  await phone.blur();
  await expect(form.getByText(SHORT)).toBeVisible();
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(phone).toBeInViewport();
  await expect(lastCheck(page)).toHaveCount(0);
  await phone.fill("760-555-0100 ext 5");
  await expect(form.getByText(SHORT)).toHaveCount(0);
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(lastCheck(page)).toContainText("760-555-0100 ext 5");
  await lastCheck(page).getByRole("button", { name: "Send quote request" }).click();
  await expect(sent(page)).toBeVisible();
});

for (const path of ["/quote?type=general", "/send-list", "/report-problem"]) test(`the phone box on ${path} says when a number is too short`, async ({ page }) => {
  await page.goto(path);
  const phone = page.getByRole("main").getByLabel(/^Phone number/);
  await phone.fill("760 555");
  await phone.blur();
  await expect(page.getByText(SHORT)).toBeVisible();
  await expect(phone).toHaveAttribute("aria-invalid", "true");
  await phone.fill("(760) 555-0100 x5");
  await expect(page.getByText(SHORT)).toHaveCount(0);
});

test("what the server does not accept comes into view with the reason, in every form", async ({ page }) => {
  // One letter and two spaces are long enough for the browser, but not a name for the server.
  const refused = async (button: string) => {
    await expect(page.getByText("Enter your full name.")).toBeInViewport();
    await expect(page.getByRole("main").getByLabel(/^Your name/)).toBeInViewport();
    await expect(page.getByRole("main").getByLabel(/^Your name/)).toBeFocused();
    await expect(page.getByRole("button", { name: button })).toBeEnabled();
  };
  const form = await quoteForm(page);
  await form.getByLabel("Your name").fill(" A ");
  await form.getByRole("button", { name: "Check my order" }).click();
  await lastCheck(page).getByRole("button", { name: "Send quote request" }).click();
  await refused("Check my order");
  for (const [path, button] of [["/quote?type=general", "Send your request"], ["/report-problem", "Send my report"]]) {
    await page.goto(path);
    const main = page.getByRole("main");
    await main.getByLabel(/^Your name/).fill(" A ");
    await main.getByLabel(/^Email address/).fill("test@example.com");
    if (path === "/report-problem") await main.getByLabel("What is wrong").selectOption("Something else");
    await main.locator("textarea").fill("Two doors are for another kitchen.");
    await main.getByRole("checkbox", { name: /^I agree/ }).check();
    await main.getByRole("button", { name: button }).click();
    await refused(button);
  }
});

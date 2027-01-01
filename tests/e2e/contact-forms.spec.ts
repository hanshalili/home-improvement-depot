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

/** Opens the privacy page from the link in the form, then comes back with the Back button. */
async function readPrivacyAndReturn(page: Page) {
  await page.getByRole("main").getByRole("link", { name: "Read our privacy information." }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy, simply." })).toBeVisible();
  await page.goBack();
}

test("the quote form still has what was typed after a look at another page, but asks for the yes again", async ({ page }) => {
  const form = await quoteForm(page);
  await form.getByText("Pick up at the showroom").click();
  await form.getByLabel(/^Notes for our team/).fill("Call after 3 PM.");
  await form.getByRole("button", { name: "Check my order" }).click();
  await lastCheck(page).getByRole("checkbox", { name: "Toe kick" }).check();
  await lastCheck(page).getByRole("button", { name: "Go back and change something" }).click();
  await expect(lastCheck(page)).toHaveCount(0);
  await readPrivacyAndReturn(page);
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(form.getByLabel("Your name")).toHaveValue("Test Customer");
    await expect(form.getByLabel("Email address")).toHaveValue("test@example.com");
    await expect(form.getByLabel(/^Notes for our team/)).toHaveValue("Call after 3 PM.");
    await expect(form.getByRole("radio", { name: "Pick up at the showroom" })).toBeChecked();
    await expect(form.getByRole("checkbox", { name: /^I agree/ })).not.toBeChecked();
  }
  // The address typed before choosing pickup is back with delivery.
  await form.getByRole("radio", { name: "Delivery" }).check();
  await expect(form.getByLabel("Delivery address, or city and ZIP code")).toHaveValue("El Centro 92243");
  await form.getByRole("checkbox", { name: /^I agree/ }).check();
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(lastCheck(page).getByRole("checkbox", { name: "Toe kick" })).toBeChecked();
});

test("a product taken out of the cart and put back leaves the quote form as it was", async ({ page }) => {
  const form = await quoteForm(page), main = page.getByRole("main");
  await main.getByRole("button", { name: /^Remove / }).click();
  await expect(main.getByText("Your cart is empty.")).toBeVisible();
  await main.getByRole("button", { name: "Undo" }).click();
  await expect(form.getByLabel("Your name")).toHaveValue("Test Customer");
  await expect(form.getByLabel("Delivery address, or city and ZIP code")).toHaveValue("El Centro 92243");
});

test("a quote that was sent does not fill in the next one", async ({ page }) => {
  await (await quoteForm(page)).getByRole("button", { name: "Check my order" }).click();
  await lastCheck(page).getByRole("button", { name: "Send quote request" }).click();
  await expect(sent(page)).toBeVisible();
  await page.goto("/products/cabinets-gray-shaker");
  await page.getByRole("complementary", { name: "Buy" }).getByRole("button", { name: /^Add to cart: / }).click();
  await expect(page.getByRole("dialog")).toContainText("Gray Shaker");
  await page.goto("/cart");
  const form = page.getByRole("form", { name: "Request a quote" });
  await expect(form.getByLabel("Your name")).toBeVisible();
  for (const box of ["Your name", "Email address", "Delivery address, or city and ZIP code"]) await expect(form.getByLabel(box)).toHaveValue("");
});

for (const path of ["/quote?type=general", "/send-list", "/report-problem"]) test(`the form on ${path} still has what was typed after a look at another page`, async ({ page }) => {
  await page.goto(path);
  const main = page.getByRole("main");
  await main.getByLabel(/^Your name/).fill("Test Customer");
  await main.getByLabel(/^Phone number/).fill("760-555-0100");
  await main.locator("textarea").fill("The toe kick is missing.");
  if (path === "/quote?type=general") await main.getByLabel("How can we help?").selectOption("I’d like a design appointment");
  await readPrivacyAndReturn(page);
  await expect(main.getByLabel(/^Your name/)).toHaveValue("Test Customer");
  await expect(main.getByLabel(/^Phone number/)).toHaveValue("760-555-0100");
  await expect(main.locator("textarea")).toHaveValue("The toe kick is missing.");
  if (path === "/quote?type=general") await expect(main.getByLabel("How can we help?")).toHaveValue("appointment");
});

test("a link that asks for an appointment opens that form, also from the question form", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "On a phone this link is in the menu.");
  await page.goto("/quote?type=general");
  const subject = page.getByRole("main").getByLabel("How can we help?");
  await expect(subject).toHaveValue("general");
  await page.getByRole("banner").getByRole("link", { name: "Free design & quote" }).click();
  await expect(subject).toHaveValue("appointment");
  await expect(page.getByLabel(/^Preferred date/)).toBeVisible();
});

test("a report about one order is not filled in for another", async ({ page }) => {
  const reference = page.getByLabel(/^Order reference/), happened = page.getByLabel("Tell us what happened");
  await page.goto("/report-problem?order=HID-1");
  await reference.fill("HID-1, second delivery");
  await happened.fill("Two doors are scratched.");
  await page.goto("/report-problem?order=HID-2");
  await expect(reference).toHaveValue("HID-2");
  await expect(happened).toHaveValue("");
  await page.goto("/report-problem?order=HID-1");
  await expect(reference).toHaveValue("HID-1, second delivery");
  await expect(happened).toHaveValue("Two doors are scratched.");
});

test("a page that was left open for a day can still be sent", async ({ page, context }) => {
  const form = await quoteForm(page);
  await form.getByRole("button", { name: "Check my order" }).click();
  await expect(lastCheck(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  // The pass that protects the forms lasts a day.
  await context.clearCookies({ name: "hid_visitor" });
  await lastCheck(page).getByRole("button", { name: "Send quote request" }).click();
  await expect(sent(page)).toBeVisible();
});

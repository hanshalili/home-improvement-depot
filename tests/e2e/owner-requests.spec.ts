import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the link in the alert email opens that request after signing in, ready to answer and print", async ({ page }, testInfo) => {
  test.skip(process.env.E2E_ISOLATED !== "true", "Requires the isolated synthetic browser database.");
  await page.goto("/collections/flooring");
  const added = await page.request.get("/api/admin/inquiries");
  expect(added.status()).toBe(401);
  await page.getByRole("button", { name: "Add to cart: A+001 Luxury Vinyl Plank" }).click();
  await page.goto("/cart");
  const form = page.getByRole("form", { name: "Request a quote" });
  const name = `Linked ${testInfo.project.name} ${Date.now()}`;
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill("linked@example.test");
  await form.getByLabel(/^Phone/).fill("760 555 0100");
  await form.getByText("Pick up at the showroom").click();
  await form.getByRole("checkbox", { name: /I agree/ }).check();
  await form.getByRole("button", { name: "Check my order" }).click();
  await page.getByRole("dialog", { name: "Check your order" }).getByRole("button", { name: "Send quote request" }).click();
  await expect(page.getByRole("heading", { name: "Your quote request is in." })).toBeVisible();
  const reference = (await page.getByText(/^HID-\d{8}-[A-F0-9]{8}$/).textContent())!;

  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await page.goto(`/admin#${reference}`);
  await page.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await page.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await page.getByRole("button", { name: /Sign in/ }).click();
  const detail = page.getByRole("region", { name: "Inquiry detail" });
  await expect(detail.getByRole("heading", { name })).toBeVisible();
  for (const text of ["1 box", "Covers 30.17 sq ft", "Set the price for the product", "Agree on a pickup day", "Needs a price", "No notes."]) await expect(detail).toContainText(text);
  const mail = decodeURIComponent((await detail.getByRole("link", { name: "Email the quote" }).getAttribute("href"))!);
  for (const text of ["mailto:linked@example.test", reference, "1 box of A+001 Luxury Vinyl Plank", "Price: ____"]) expect(mail).toContain(text);
  await expect(detail.getByRole("link", { name: "Text", exact: true })).toHaveAttribute("href", /^sms:\+17605550100/);
  expect((await new AxeBuilder({ page }).include("section[aria-label='Inquiry detail']").analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  // Paper gets the order and the contact, and nothing else from the page.
  await page.emulateMedia({ media: "print" });
  await expect(detail.getByText("Covers 30.17 sq ft")).toBeVisible();
  await expect(detail.getByText("760 555 0100")).toBeVisible();
  for (const hidden of [page.getByRole("tab", { name: /^Inquiries/ }), detail.getByLabel("Project status"), detail.getByRole("button", { name: "Print" })]) await expect(hidden).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  const list = page.getByRole("region", { name: "Customer inquiries" });
  if (testInfo.project.name === "mobile") {
    await expect(list).toBeHidden();
    await detail.getByRole("button", { name: "← All requests" }).click();
    await expect(detail).toBeHidden();
  }
  await expect(list).toContainText("1 box of A+001 Luxury Vinyl Plank");
});

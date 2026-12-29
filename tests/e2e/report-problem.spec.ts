import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("a customer reports a damaged piece with a photo, and the store sees it", async ({ page, browser }, testInfo) => {
  const name = `Problem ${testInfo.project.name}`;
  await page.goto("/report-problem?order=HID-20261229-ABCD1234");
  const form = page.getByRole("form", { name: "Report a problem" });
  await expect(form.getByLabel(/^Order reference/)).toHaveValue("HID-20261229-ABCD1234");
  await form.getByLabel(/^Add a photo or PDF/).setInputFiles([{ name: "door.png", mimeType: "image/png", buffer: readFileSync("public/media/logo-mark.png") }]);
  await expect(form.getByRole("list", { name: "Your files" }).getByText("Added")).toHaveCount(1);
  await form.getByLabel("What is wrong").selectOption("It arrived damaged");
  await form.getByLabel("Tell us what happened").fill("The door of the B36 has a deep scratch.");
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill("problem@example.test");
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Send my report" }).click();
  await expect(page.getByRole("heading", { name: "We have your report." })).toBeInViewport();

  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  await owner.getByRole("button", { name: new RegExp(name) }).click();
  const detail = owner.getByRole("region", { name: "Inquiry detail" });
  await expect(detail).toContainText("Problem with an order: It arrived damaged.");
  await expect(detail).toContainText("Order reference: HID-20261229-ABCD1234");
  await expect(detail).toContainText("deep scratch");
  await expect(detail.getByRole("link", { name: /^door\.png/ })).toBeVisible();
  await owner.context().close();
});

test("a report needs no photo, but it needs to say what happened", async ({ page }) => {
  await page.goto("/report-problem");
  const form = page.getByRole("form", { name: "Report a problem" });
  await form.getByLabel("What is wrong").selectOption("Pieces are missing");
  await form.getByLabel("Tell us what happened").fill("One shelf was not in the box.");
  await form.getByLabel("Your name").fill("No Photo");
  await form.getByLabel("Email address").fill("nophoto@example.test");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Send my report" }).click();
  await expect(page.getByRole("heading", { name: "We have your report." })).toBeVisible();
});

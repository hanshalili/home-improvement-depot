import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("a customer sends a photo and a PDF of a list, and the store opens them", async ({ page, browser }, testInfo) => {
  const name = `List ${testInfo.project.name}`;
  await page.goto("/send-list");
  const form = page.getByRole("form", { name: "Send us your list" }), files = form.getByRole("list", { name: "Your files" });
  await form.getByLabel(/^Add a photo or PDF/).setInputFiles([
    { name: "sketch.png", mimeType: "image/png", buffer: readFileSync("public/media/logo-mark.png") },
    { name: "list.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nsample") },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") },
  ]);
  await expect(files.getByText("Added")).toHaveCount(2);
  await expect(files.getByRole("listitem").filter({ hasText: "notes.txt" })).toContainText("This is not a photo or a PDF. Save it as a PDF, or take a photo of it.");
  await files.getByRole("button", { name: "Remove notes.txt" }).click();
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Email address").fill("list@example.test");
  await form.getByLabel(/^Anything we should know/).fill("White Shaker, pickup.");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Send my list" }).click();
  await expect(page.getByRole("heading", { name: "We have your list." })).toBeInViewport();
  await expect(page.getByRole("main")).not.toContainText("We did not get");

  const owner = await (await browser.newContext()).newPage();
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  await owner.goto("/admin");
  await owner.getByLabel("Email address").fill(/^Email: (.+)$/m.exec(source)![1]);
  await owner.getByLabel("Password", { exact: true }).fill(/^Password: (.+)$/m.exec(source)![1]);
  await owner.getByRole("button", { name: /Sign in/ }).click();
  await owner.getByRole("button", { name: new RegExp(name) }).click();
  const detail = owner.getByRole("region", { name: "Inquiry detail" });
  await expect(detail).toContainText("White Shaker, pickup.");
  const photo = detail.getByRole("link", { name: /^sketch\.png/ });
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const pdf = await owner.request.get((await detail.getByRole("link", { name: /^list\.pdf/ }).getAttribute("href"))!);
  expect(await pdf.text()).toBe("%PDF-1.4\nsample");
  await owner.context().close();
});

test("nothing is sent without a file", async ({ page }) => {
  await page.goto("/send-list");
  const form = page.getByRole("form", { name: "Send us your list" });
  await form.getByLabel("Your name").fill("No File");
  await form.getByLabel("Email address").fill("list@example.test");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Send my list" }).click();
  await expect(form.getByRole("alert")).toHaveText("Add at least one photo or PDF.");
});

test("the last page names the files that were not sent, and where to email them", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/send-list");
  const form = page.getByRole("form", { name: "Send us your list" }), file = (name: string) => form.getByRole("listitem").filter({ hasText: name });
  const long = "Kitchen_cabinets_for_the_Smith_house_second_floor.xlsx";
  await form.getByLabel(/^Add a photo or PDF/).setInputFiles([
    { name: "list.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nsample") },
    { name: long, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("a spreadsheet") },
    { name: "kitchen.jpg", mimeType: "image/jpeg", buffer: Buffer.from("half a photo") },
  ]);
  await expect(file("list.pdf")).toContainText("Added");
  await expect(file(long)).toContainText("This is not a photo or a PDF. Save it as a PDF, or take a photo of it.");
  await expect(file("kitchen.jpg")).toContainText("This photo could not be read. Try a JPEG or PNG.");
  await form.getByLabel("Your name").fill("Two Files Short");
  await form.getByLabel("Email address").fill("list@example.test");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Send my list" }).click();
  await expect(page.getByRole("heading", { name: "We have your list." })).toBeInViewport();
  const main = page.getByRole("main"), reference = await main.getByText(/^HID-\d{8}-[0-9A-F]{8}$/).innerText();
  await expect(main).toContainText(`We did not get ${long}, kitchen.jpg. Please email what is missing, with the reference below, to hello@thehomeimprovementdepot.com`);
  // The reference is already in the email.
  await expect(main.getByRole("link", { name: "hello@thehomeimprovementdepot.com" })).toHaveAttribute("href", `mailto:hello@thehomeimprovementdepot.com?subject=${reference}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});

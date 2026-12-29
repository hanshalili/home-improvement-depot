import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

function phoneCode(key: string, offset = 0) {
  const bits = [...key.replace(/\s/g, "")].map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset));
  const hash = createHmac("sha1", Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))).update(message).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
async function password(page: Page, email: string, value: string) {
  await page.goto("/admin");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(value);
  await page.getByRole("button", { name: /Sign in/ }).click();
}

test("the owner adds a second step, uses a backup code, forgets the password and gets back in", async ({ page }) => {
  test.skip(process.env.E2E_ISOLATED !== "true", "Requires the isolated browser-test database.");
  const source = readFileSync(process.env.E2E_CREDENTIALS_PATH!, "utf8");
  const email = /^Email: (.+)$/m.exec(source)![1], original = /^Password: (.+)$/m.exec(source)![1];
  const database = new DatabaseSync(process.env.DATABASE_PATH!);
  database.exec("DELETE FROM rate_limits");
  const welcome = page.getByRole("heading", { name: "Good projects start here." });
  // A real link is emailed; this one is placed in the disposable database.
  const link = () => {
    const token = randomBytes(32).toString("base64url");
    database.prepare("INSERT INTO owner_password_resets(token_hash,owner_id,expires_at,created_at) SELECT ?,id,?,? FROM owners WHERE email=?").run(createHash("sha256").update(token).digest("hex"), Date.now() + 60_000, Date.now(), email);
    return `/admin/reset#${token}`;
  };
  const choose = async (value: string) => {
    await page.goto("about:blank");
    await page.goto(link());
    await page.getByLabel("New password (at least 14 characters)").fill(value);
    await page.getByLabel("Repeat new password").fill(value);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByText(/^Your new password is saved/)).toBeVisible();
  };
  try {
    await password(page, email, original);
    await expect(welcome).toBeVisible();
    await page.getByRole("tab", { name: "Sign-in & people" }).click();
    await page.getByText("Second sign-in step: off").click();
    const card = page.locator("details", { has: page.locator("summary", { hasText: "Second sign-in step" }) });
    await card.getByLabel("Password").fill(original);
    await card.getByRole("button", { name: "Set it up" }).click();
    await expect(card.getByAltText("QR code for your authenticator app")).toBeVisible();
    expect(await card.getByAltText("QR code for your authenticator app").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    const key = (await card.getByText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/).textContent())!;
    const codes = await card.getByRole("list", { name: "Backup codes" }).getByRole("listitem").allTextContents();
    expect(codes).toHaveLength(10);
    expect((await new AxeBuilder({ page }).include("details[open]").analyze()).violations).toEqual([]);
    if (process.env.E2E_PICTURES) await card.screenshot({ path: `${process.env.E2E_PICTURES}/setup-${test.info().project.name}.png` });
    await card.getByLabel("I saved my backup codes").check();
    await card.getByLabel("6-digit code from your phone").fill(phoneCode(key));
    await card.getByRole("button", { name: "Turn on" }).click();
    await expect(page.getByText("Second sign-in step: on")).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await password(page, email, original);
    await expect(page.getByRole("heading", { name: "Enter your code." })).toBeVisible();
    if (process.env.E2E_PICTURES) await page.screenshot({ path: `${process.env.E2E_PICTURES}/code-${test.info().project.name}.png` });
    await page.getByLabel("Code").fill("000000");
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(page.getByText("That code is not right.")).toBeVisible();
    await page.getByLabel("Code").fill(codes[0]);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(welcome).toBeVisible();
    await page.getByRole("tab", { name: "Sign-in & people" }).click();
    await page.getByText("Second sign-in step: on").click();
    await expect(page.getByText("You have 9 unused backup codes.")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();

    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Email me a link" }).click();
    await expect(page.getByText(/a link is on its way/)).toBeVisible();
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
    const next = `${original}-reset`;
    await choose(next);
    await password(page, email, next);
    await page.getByLabel("Code").fill(phoneCode(key, 1));
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(welcome).toBeVisible();
    await page.getByRole("tab", { name: "Sign-in & people" }).click();
    await page.getByText("Second sign-in step: on").click();
    await card.getByLabel("Password").fill(next);
    await card.getByLabel("Code from your phone, or a backup code").fill(codes[1]);
    await card.getByRole("button", { name: "Turn off" }).click();
    await expect(page.getByText("Second sign-in step: off")).toBeVisible();
  } finally {
    // Later tests in this run sign in with the original details.
    database.exec("DELETE FROM owner_second_steps; DELETE FROM owner_backup_codes; DELETE FROM owner_password_resets; DELETE FROM rate_limits");
    await choose(original);
    database.close();
  }
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const offered = process.env.SHOP_PREVIEW === "true" || process.env.SITE_SPANISH === "true";

test("Spanish stays out of sight until the store switches it on", async ({ page, context, baseURL }) => {
  test.skip(offered, "Spanish is offered in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  await page.goto("/products");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "All products" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Español" })).toHaveCount(0);
  expect(await page.content()).not.toContain("Agregar al carrito");
});

test("a visitor switches the site to Spanish, shops in it, and switches back", async ({ page }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await page.goto("/products");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("button", { name: "Español" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { level: 1, name: "Todos los productos" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar en todos los productos" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Privacidad" })).toBeVisible();
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // The choice is remembered on the next page, and the menu offers the way back in English.
  await page.goto("/collections/cabinets");
  await expect(page.getByRole("heading", { level: 1, name: "Gabinetes" })).toBeVisible();
  const menu = page.getByRole("button", { name: "Abrir el menú" });
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.getByRole("navigation", { name: "Navegación móvil" }).getByRole("link", { name: "Gabinetes" })).toBeVisible();
    await page.getByRole("navigation", { name: "Navegación móvil" }).getByRole("button", { name: "English" }).click();
  } else {
    await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Gabinetes" })).toBeVisible();
    await page.getByRole("banner").getByRole("button", { name: "English" }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "Cabinets" })).toBeVisible();
});

test("a customer builds a cart and reaches the order check in Spanish", async ({ page, context, baseURL }) => {
  test.skip(!offered || process.env.SHOP_MODE !== "quotes", "Only for the shop as customers will get it, with Spanish on.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  await page.goto("/products/countertops-karatagin");
  await page.getByRole("complementary", { name: "Comprar" }).getByRole("button", { name: /^Agregar al carrito: / }).click();
  const drawer = page.getByRole("dialog", { name: "Su carrito" });
  await expect(drawer.getByText(/está en su carrito\.$/)).toBeVisible();
  await drawer.getByRole("link", { name: "Revisar y pedir cotización" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Su carrito." })).toBeVisible();
  const form = page.getByRole("form", { name: "Pedir una cotización" });
  await form.getByLabel("Su nombre").fill("Cliente de prueba");
  await form.getByLabel("Correo electrónico").fill("cliente@example.test");
  await form.getByText("Recoger en la sala de exhibición").click();
  expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Revisar mi pedido" }).click();
  const check = page.getByRole("dialog", { name: "Revise su pedido" });
  await expect(check.getByRole("button", { name: "Enviar solicitud de cotización" })).toBeVisible();
  await expect(check.getByText("1 pieza")).toBeVisible();
});

test("the home, design, contact, privacy and quote pages read in Spanish", async ({ page, context, baseURL }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  for (const [path, heading] of [["/", "Un espacio para llamar suyo."], ["/about", "Un mejor hogar. Un poco más cerca."], ["/design-services", "Una visión. Un plan. Su hogar."], ["/contact", "Venga a ver. Váyase con ideas."], ["/privacy", "Privacidad, en pocas palabras."], ["/quote?type=appointment", "Un buen lugar para empezar."]]) {
    await page.goto(path);
    await expect.poll(async () => (await page.getByRole("heading", { level: 1 }).innerText()).replace(/\s+/g, " ").trim()).toBe(heading);
    expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  }
  await expect(page.getByRole("button", { name: "Pedir una cita de diseño" })).toBeVisible();
  await expect(page.getByLabel(/^Fecha preferida/)).toBeVisible();
  await page.goto("/products/flooring-a001-luxury-vinyl-plank");
  await expect(page.getByRole("main")).toContainText("Piso de vinil de lujo en tablones, modelo A001.");
  await expect(page.getByRole("main")).toContainText("Grosor del tablón");
});

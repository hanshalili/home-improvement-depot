import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import catalog from "../../data/catalog.json";

const offered = process.env.SHOP_PREVIEW === "true" || process.env.SITE_SPANISH === "true";

/** One of each kind of page a customer can open, and one of each kind of product. */
const PAGES = [
  "/", "/products", "/about", "/contact", "/design-services", "/delivery-returns", "/privacy", "/cart", "/orders", "/order", "/send-list", "/report-problem",
  "/quote", "/quote?type=appointment", "/quote?type=general", "/search", "/search?q=grifo", "/search?q=zzzz", "/search?q=W2730", "/no-such-page",
  ...catalog.categories.map(({ slug }) => `/collections/${slug}`), "/collections/cabinets?width=36", "/collections/cabinets?sort=name-asc&view=grid",
  "/products/cabinets-slim-shaker-oak", "/products/cabinets-slim-shaker-oak?size=cabinets-slim-shaker-oak.w2730", "/products/countertops-karatagin", "/products/flooring-a001-luxury-vinyl-plank",
  "/products/hardware-srz25-cabinet-handle", "/products/hardware-srz25-cabinet-handle?size=hardware-srz25-cabinet-handle~cgold",
  "/products/fixtures-f-ks3320-s", "/products/fixtures-ft-n88486-bg-b", "/products/fixtures-ft-cz612008-bl", "/products/fixtures-oval-vessel-basin",
  "/products/outdoor-living-outdoor-set", "/products/outdoor-living-modern-gazebo",
];
/** The same in both languages: the business, its address, and the names of cabinet and countertop colors. */
const NAMES = ["Home Improvement Depot", "3751 S Dogwood Rd", "Google Maps", "Google", ...catalog.products.filter(({ category }) => ["cabinets", "countertops"].includes(category)).map(({ name }) => name)].sort((left, right) => right.length - left.length);
/** Words that are not Spanish and that our English uses all the time. */
const ENGLISH = /(?<!\p{L})(?:the|this|that|these|and|or|of|with|without|for|from|your|our|you|we|us|it|is|are|was|be|will|can|not|to|in|on|at|by|an|all|any|one|new|more|view|image|gallery|previous|next|front|drawing|close|open|search|results?|found|add|remove|cart|order|orders|quote|request|price|sale|save|size|sizes|wide|deep|long|high|tall|wall|height|width|depth|length|choose|finish|black|white|gold|nickel|chrome|gray|grey|brown|blue|green|cabinets?|vanity|drawer|door|corner|shelf|rack|sinks?|faucets?|basin|shower|handles?|flooring|floors?|plank|waterproof|countertops?|outdoor|table|shade|set|piece|pieces|box|boxes|sq ft|feet|inches|weeks?|days?|stock|available|page|products?|showroom|visit|call|delivery|pickup|returns|contact|home|story|help|details|sample|customer|store|valley|[a-z]\+? series)(?!\p{L})/iu;

/** Everything a page says, in its tab, on screen or to a screen reader. The button that leads back to English is in English on purpose. */
async function englishOn(page: Page): Promise<string[]> {
  const said = await page.evaluate(() => {
    const lines = [document.title], skipped = "script, style, noscript, template, [lang=en]";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (!walker.currentNode.parentElement?.closest(skipped)) lines.push(walker.currentNode.textContent ?? "");
    for (const element of document.body.querySelectorAll("*")) if (!element.closest(skipped)) for (const name of ["aria-label", "aria-roledescription", "alt", "title", "placeholder"]) lines.push(element.getAttribute(name) ?? "");
    return lines.map((line) => line.replace(/\s+/g, " ").trim());
  });
  // A model number such as F-AC-RD3219S-BLACK-18G is not a word.
  return [...new Set(said)].filter((line) => ENGLISH.test(NAMES.reduce((text, name) => text.replaceAll(name, ""), line).replace(/\b[A-Z]+(?:-[A-Z0-9]+)+\b/g, "")));
}

/** What the page cuts off: choices longer than the room beside a drop-down's arrow, and the hint in a search box that is too narrow for it. */
const cutOff = (page: Page): Promise<string[]> => page.locator("select, input[type=search]").evaluateAll((fields) => (fields as (HTMLSelectElement | HTMLInputElement)[]).filter(({ clientWidth }) => clientWidth).flatMap((field) => {
  const style = getComputedStyle(field), ruler = document.createElement("canvas").getContext("2d")!;
  ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const room = field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return ("options" in field ? [...field.options].map(({ text }) => text) : [field.placeholder]).filter((text) => ruler.measureText(text).width > room);
}));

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
  await page.goto("/products/cabinets-slim-shaker-oak?size=cabinets-slim-shaker-oak.w2730");
  await page.getByRole("complementary", { name: "Comprar" }).getByRole("button", { name: /^Agregar al carrito: / }).click();
  const drawer = page.getByRole("dialog", { name: "Su carrito" });
  await expect(drawer.getByText(/está en su carrito\.$/)).toBeVisible();
  await drawer.getByRole("link", { name: "Revisar y pedir cotización" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Su carrito." })).toBeVisible();
  // The page behind takes no typing until the cart window has finished closing.
  await expect(drawer).toBeHidden();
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
  // A long Spanish name leaves its check box as big as the others.
  const extras = check.getByRole("group", { name: "¿Olvidó algo?" }).getByRole("checkbox");
  await expect(extras).toHaveCount(5);
  expect(await extras.evaluateAll((boxes) => boxes.map((box) => Math.round(box.getBoundingClientRect().width)))).toEqual(Array(5).fill(20));
});

test("the home, design, contact, privacy and quote pages read in Spanish", async ({ page, context, baseURL }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  for (const [path, heading] of [["/", "Un espacio para hacerlo suyo."], ["/about", "Un mejor hogar. Un poco más cerca."], ["/design-services", "Una visión. Un plan. Su hogar."], ["/contact", "Venga a ver. Váyase con ideas."], ["/privacy", "Privacidad, en pocas palabras."], ["/quote?type=appointment", "Un buen lugar para empezar."]]) {
    await page.goto(path);
    await expect.poll(async () => (await page.getByRole("heading", { level: 1 }).innerText()).replace(/\s+/g, " ").trim()).toBe(heading);
    expect(await page.evaluate((width) => document.documentElement.scrollWidth <= width + 1, page.viewportSize()!.width)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  }
  await expect(page.getByRole("button", { name: "Pedir una cita de diseño" })).toBeVisible();
  await expect(page.getByLabel(/^Fecha preferida/)).toBeVisible();
  await page.goto("/products/flooring-a001-luxury-vinyl-plank");
  await expect(page.getByRole("main")).toContainText("Piso de vinil de lujo en tablones, modelo A001+.");
  await expect(page.getByRole("main")).toContainText("Grosor total");
});

test("Spanish words fit in the drop-downs, the search box and the color filter", async ({ page, context, baseURL }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  const size = page.viewportSize()!;
  for (const path of ["/quote", "/report-problem", "/order", "/products"]) {
    await page.goto(path);
    await expect(page.locator("main select").first()).toBeVisible();
    // The boxes are narrowest on a small phone, on a tablet held upright or sideways, and in a narrow window on a computer.
    for (const width of [360, 600, 1024, 1180]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await cutOff(page), `${path} at ${width}`).toEqual([]);
    }
  }
  await page.setViewportSize(size);
  await page.goto("/collections/cabinets");
  const filters = page.getByRole("button", { name: /^Filtros/ });
  if (await filters.isVisible()) await filters.click();
  const colors = page.getByRole("group", { name: "Color" }).locator("label");
  await expect(colors.first()).toBeVisible();
  // Every color takes one line.
  expect(await colors.evaluateAll((labels) => labels.filter((label) => label.lastElementChild!.getBoundingClientRect().height > 30).map(({ textContent }) => textContent))).toEqual([]);
});

test("a search understands Spanish and answers in it, in the box and on its page", async ({ page, context, baseURL }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  await page.goto("/about");
  const list = page.getByRole("list", { name: "Sugerencias" }), main = page.getByRole("main");
  await page.getByRole("searchbox", { name: "Buscar en todos los productos" }).fill("llaves neg");
  await expect(list.getByRole("link").first()).toHaveText("llaves negras");
  await list.getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Resultados para “llaves negras”");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(Array(7).fill("Llave negra"));
  await page.getByRole("searchbox").fill("horario");
  await expect(list.getByRole("link").first()).toHaveText("Horario y cómo llegar");
  // A handle opens in the color that was asked for, and a question opens its page.
  await page.goto("/search?q=jaladera dorada");
  await expect(main.getByRole("link").first()).toHaveAttribute("href", /cgold$/);
  await page.goto("/search?q=horario");
  await expect(main.getByRole("link")).toHaveText(["Horario y cómo llegar"]);

  // After the switch back, the same box answers in English.
  await page.getByRole("contentinfo").getByRole("button", { name: "English" }).click();
  await page.getByRole("searchbox", { name: "Search all products" }).fill("faucet");
  await expect(page.getByRole("list", { name: "Suggestions" }).getByRole("link").first()).toHaveText("faucets");
});

test("recently viewed products keep their Spanish names", async ({ page, context, baseURL }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  await page.goto("/products/fixtures-oval-vessel-basin");
  // The page notes a product a moment after it opens. Leaving sooner would skip it.
  await page.waitForFunction((id) => localStorage.getItem("hidepot-viewed-v1")?.includes(id), "fixtures-oval-vessel-basin");
  await page.goto("/products/cabinets-white-shaker");
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expect(page.getByRole("region", { name: "Vistos recientemente" }).getByRole("link")).toHaveText(["Lavabo ovalado de sobreponer"]);
});

test("no page has English words left on it", async ({ page, context, baseURL }) => {
  test.skip(!offered || process.env.SHOP_MODE !== "quotes", "The preview also shows samples and examples that only the store reads.");
  test.setTimeout(240_000);
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  const left: string[] = [];
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    left.push(...(await englishOn(page)).map((line) => `${path}: ${line}`));
  }
  expect(left).toEqual([]);
});

test("a box left empty or filled in wrong is explained in Spanish, also on a phone set to English", async ({ page, context, baseURL }) => {
  test.skip(!offered, "Spanish is hidden in this run.");
  await context.addCookies([{ name: "hid_lang", value: "es", url: baseURL! }]);
  const main = page.getByRole("main"), box = (name: string) => main.locator(`[name=${name}]`);
  // What the browser says in the little bubble beside the box.
  const notes = async (names: string[]) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await box(name).evaluate((field: HTMLInputElement) => field.validationMessage)])));
  await page.goto("/report-problem");
  const send = main.getByRole("button", { name: "Enviar mi reporte" });
  await send.click();
  expect(await notes(["kind", "notes", "name", "email", "consent"])).toEqual({ kind: "Elija una opción de la lista.", notes: "Llene este campo.", name: "Llene este campo.", email: "Llene este campo.", consent: "Marque esta casilla para continuar." });
  await box("notes").fill("Rota");
  expect(await notes(["notes"]), "while typing").toEqual({ notes: "Escriba al menos 10 caracteres." });
  await box("email").fill("cliente@mal");
  await send.click();
  expect(await notes(["notes", "email"])).toEqual({ notes: "Escriba al menos 10 caracteres.", email: "Escriba un correo electrónico válido." });
  // Once the answers are right, no note stays behind to hold the form back.
  await box("kind").selectOption({ index: 1 });
  await box("notes").fill("La puerta llegó rota.");
  await box("name").fill("Ana");
  await box("email").fill("cliente@example.test");
  await box("consent").check();
  expect(await main.locator("form").evaluate((form: HTMLFormElement) => form.checkValidity())).toBe(true);
  await page.goto("/quote?type=appointment");
  await box("preferredDate").fill("2020-01-01");
  await main.getByRole("button", { name: "Pedir una cita de diseño" }).click();
  expect(await notes(["preferredDate"])).toEqual({ preferredDate: "Elija una fecha futura dentro del próximo año." });
});

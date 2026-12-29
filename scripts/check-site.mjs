// Checks the website the way the industry does. What each check means: docs/WEBSITE-CHECKS.md.
//   node scripts/check-site.mjs                 quick check of the live site, about a minute
//   node scripts/check-site.mjs full            everything, for reviews and big changes
//   node scripts/check-site.mjs watch 300       reload pages for 300 seconds while a version is being published
// Add an address to check a preview instead: node scripts/check-site.mjs quick http://127.0.0.1:3200
// It only opens public pages. It never sends a form, signs in, or puts load on the site.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, devices, webkit } from "@playwright/test";

const LIGHTHOUSE = "lighthouse@13.9.1";
const OBSERVATORY = "@mdn/mdn-http-observatory@1.7.2";
const PASS = { performance: 90, accessibility: 100, "best-practices": 90, seo: 90, lcp: 2500, cls: 0.1, tbt: 200 };
const KEY_PAGES = ["/", "/collections/cabinets", "/products/cabinets-gray-shaker"];
const MORE_PAGES = ["/products", "/cart", "/quote", "/contact", "/order", "/send-list", "/report-problem", "/about"];
const BROKEN = /This page couldn.t load|Application error|Internal Server Error/i;

const args = process.argv.slice(2);
const site = (args.find((arg) => /^https?:/.test(arg)) || "https://thehomeimprovementdepot.com").replace(/\/$/, "");
const mode = args.find((arg) => ["quick", "full", "watch"].includes(arg)) || "quick";
const live = site.startsWith("https://");
const run = promisify(execFile);
const folder = mkdtempSync(join(tmpdir(), "hidepot-check-"));
const started = Date.now();
let failures = 0;

function report(name, problems, good) {
  if (problems.length) failures++;
  console.log(`${problems.length ? "FAIL" : "ok  "}  ${name}: ${problems.length ? "" : good}`);
  for (const problem of problems.slice(0, 12)) console.log(`        ${problem}`);
  if (problems.length > 12) console.log(`        and ${problems.length - 12} more`);
}

async function each(items, limit, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => { while (queue.length) await work(queue.shift()); }));
}

const get = (path, options) => fetch(new URL(path, site), { signal: AbortSignal.timeout(20_000), ...options });

/** Every page in the sitemap, and every page, script, style and photo those pages point to. */
async function checkPages() {
  const sitemap = await (await get("/sitemap.xml")).text();
  const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => new URL(match[1]).pathname);
  const broken = [], search = new Map(), parts = new Set(), outside = new Set();
  const miss = (what, path) => search.set(what, [...(search.get(what) || []), path]);
  await each(pages, 6, async (path) => {
    try {
      const response = await get(path), html = await response.text();
      const text = html.replace(/<script[\s\S]*?<\/script>/g, "");
      if (response.status !== 200) return void broken.push(`${response.status} ${path}`);
      if (BROKEN.test(text)) broken.push(`error message on ${path}`);
      if (live && /samples? (price|for testing)/i.test(text)) broken.push(`sample data on ${path}`);
      const head = html.split("</head>")[0];
      if (!/<title>[^<]+<\/title>/.test(head)) miss("title missing from the page head", path);
      if (!/<meta name="description" content="[^"]+/.test(head)) miss("description missing from the page head", path);
      if ((text.match(/<h1[\s>]/g) || []).length !== 1) miss("not exactly one main heading", path);
      for (const [, json] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
        try { JSON.parse(json); } catch { miss("unreadable product data for Google", path); }
      }
      for (const [, link] of html.matchAll(/\s(?:href|src)="([^"#]+)/g)) {
        const url = new URL(link.replaceAll("&amp;", "&"), new URL(path, site));
        if (url.origin === site) { if (!url.pathname.startsWith("/api/")) parts.add(url.pathname); }
        else if (url.protocol === "https:" && !url.href.includes("thehomeimprovementdepot.com")) outside.add(url.href);
      }
    } catch (error) { broken.push(`${path}: ${error.message}`); }
  });
  for (const path of pages) parts.delete(path);
  await each(parts, 10, async (path) => {
    try {
      const response = await get(path, { method: "HEAD" });
      if (response.status >= 400) broken.push(`${response.status} ${path}`);
    } catch (error) { broken.push(`${path}: ${error.message}`); }
  });
  if (!pages.length) broken.push("the sitemap lists no pages");
  report("Pages and links", broken, `${pages.length} pages and ${parts.size} links, scripts and photos all load`);
  report("Search basics", [...search].map(([what, where]) => `${what}: ${where.length} pages, such as ${where.slice(0, 3).join(" ")}`), "every page has a title, a description and one main heading");
  return outside;
}

async function checkSecurity() {
  if (!live) return;
  const { stdout } = await run("npx", ["--yes", OBSERVATORY, new URL(site).host], { maxBuffer: 1e7 });
  const { scan } = JSON.parse(stdout);
  report("Security (Mozilla Observatory)", scan.score >= 90 ? [] : [`grade ${scan.grade}, needs A or better`], `grade ${scan.grade}`);
}

/** One Lighthouse run. Runs never overlap, because a busy computer gives false speed scores. */
async function lighthouse(path, desktop, speedOnly = false) {
  const file = join(folder, `${Math.random()}.json`);
  await run("npx", ["--yes", LIGHTHOUSE, site + path, "--quiet", "--output=json", `--output-path=${file}`, "--chrome-flags=--headless=new",
    ...(desktop ? ["--preset=desktop"] : []), ...(speedOnly ? ["--only-categories=performance"] : [])], { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, maxBuffer: 1e7 });
  const { categories, audits, runtimeError } = JSON.parse(readFileSync(file, "utf8"));
  if (runtimeError) throw new Error(runtimeError.message);
  const failed = Object.values(audits).filter((audit) => audit.score === 0 && ["accessibility", "best-practices", "seo"].some((id) => categories[id]?.auditRefs.some((ref) => ref.id === audit.id && ref.weight)));
  return { ...Object.fromEntries(Object.entries(categories).map(([id, category]) => [id, Math.round(category.score * 100)])),
    lcp: audits["largest-contentful-paint"].numericValue, cls: audits["cumulative-layout-shift"].numericValue, tbt: audits["total-blocking-time"].numericValue,
    failed: failed.map((audit) => audit.title) };
}

const SPEED = ["performance", "lcp", "cls", "tbt"];
const missed = (result) => Object.entries(PASS).filter(([id, mark]) => ["lcp", "cls", "tbt"].includes(id) ? result[id] > mark : result[id] < mark).map(([id]) => id);

async function checkLighthouse(path, desktop) {
  const name = `Lighthouse ${desktop ? "computer" : "phone"} ${path}`;
  try {
    const results = [await lighthouse(path, desktop)];
    // Speed wobbles, so a full check, or a slow result, uses the middle of three runs. The other scores do not change between runs.
    if (mode === "full" || missed(results[0]).some((id) => SPEED.includes(id))) results.push(await lighthouse(path, desktop, true), await lighthouse(path, desktop, true));
    const middle = (id) => results.map((result) => result[id]).sort((a, b) => a - b)[Math.floor(results.length / 2)];
    const result = Object.fromEntries(Object.keys(PASS).map((id) => [id, SPEED.includes(id) ? middle(id) : results[0][id]]));
    const line = `speed ${result.performance}, accessibility ${result.accessibility}, best practices ${result["best-practices"]}, search ${result.seo}; main content ${(result.lcp / 1000).toFixed(1)}s, movement ${result.cls.toFixed(2)}, blocked ${Math.round(result.tbt)}ms${results.length > 1 ? " (speed is the middle of 3 runs)" : ""}`;
    const problems = missed(result);
    const { failed } = results[0];
    report(name, problems.length ? [line, `below the mark: ${problems.join(", ")}`, ...failed] : [], line + failed.map((title) => `\n        to fix: ${title}`).join(""));
  } catch (error) { report(name, [`could not run: ${error.message.split("\n")[0]}`], ""); }
}

/** Opens each page in Chrome's and Safari's engines and runs axe, the accessibility engine, at WCAG 2.2 AA. */
async function checkBrowsers() {
  const screens = [["Chrome computer", chromium, { viewport: { width: 1440, height: 900 } }], ["Chrome phone", chromium, devices["Pixel 7"]],
    ["Safari computer", webkit, devices["Desktop Safari"]], ["Safari iPhone", webkit, devices["iPhone 15"]]];
  await Promise.all(screens.map(async ([name, engine, options]) => {
    const problems = [], pages = [...KEY_PAGES, ...MORE_PAGES];
    let browser;
    try {
      browser = await engine.launch();
      const page = await (await browser.newContext(options)).newPage();
      let path;
      page.on("pageerror", (error) => problems.push(`${path}: ${error.message}`));
      page.on("response", (response) => { if (response.status() >= 400) problems.push(`${path}: ${response.status()} ${response.url()}`); });
      for (path of pages) {
        await page.goto(site + path, { waitUntil: "load" });
        if (BROKEN.test(await page.locator("body").innerText())) problems.push(`${path}: error message on the page`);
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push(`${path}: scrolls sideways`);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        for (const violation of violations) problems.push(`${path}: ${violation.help} (${violation.nodes.length})`);
      }
    } catch (error) { problems.push(error.message.split("\n")[0]); } finally { await browser?.close(); }
    report(`Browser and accessibility, ${name}`, problems, `${pages.length} pages work, no axe problems`);
  }));
}

async function checkPackages() {
  let output;
  try { output = (await run("npm", ["audit", "--omit=dev", "--json"], { maxBuffer: 1e7 })).stdout; } catch (error) { output = error.stdout; }
  const { metadata } = JSON.parse(output), { high, critical } = metadata.vulnerabilities;
  report("Known security holes in packages", high + critical ? [`${critical} critical, ${high} high; run npm audit --omit=dev`] : [], "none high or critical");
}

async function checkOutsideLinks(links) {
  const gone = [];
  await each(links, 6, async (link) => {
    try { const { status } = await fetch(link, { signal: AbortSignal.timeout(15_000) }); if ([404, 410].includes(status)) gone.push(`${status} ${link}`); }
    catch { gone.push(`no answer: ${link}`); }
  });
  report("Links to other sites", gone, `${links.size} work`);
}

/** Catches pages that break for a moment while a new version replaces the old one. */
async function watch(seconds) {
  const browser = await chromium.launch(), problems = [], until = Date.now() + seconds * 1000;
  let rounds = 0;
  // One shopper opens pages fresh. The other keeps a page open from before and clicks on from there.
  const staying = await (await browser.newContext()).newPage();
  const note = (who, text) => problems.push(`${new Date().toLocaleTimeString()} ${who}: ${text}`);
  const listen = (page, who) => {
    page.on("response", (response) => { if (response.status() >= 400) note(who, `${response.status()} ${new URL(response.url()).pathname}`); });
    page.on("pageerror", (error) => note(who, error.message));
  };
  listen(staying, "page already open");
  await staying.goto(site, { waitUntil: "load" });
  console.log(`Watching ${site} for ${seconds} seconds.`);
  while (Date.now() < until) {
    const path = KEY_PAGES[rounds++ % KEY_PAGES.length], context = await browser.newContext(), page = await context.newPage();
    listen(page, "new visitor");
    for (const [who, open] of [["new visitor", () => page.goto(site + path, { waitUntil: "load", timeout: 15_000 })],
      ["page already open", () => staying.locator(`a[href="${rounds % 2 ? "/products" : "/"}"]:visible`).first().click({ timeout: 5_000 })]]) {
      const target = who === "new visitor" ? page : staying;
      try {
        await open();
        await target.waitForTimeout(700);
        if (BROKEN.test(await target.locator("body").innerText())) {
          note(who, `error message on ${new URL(target.url()).pathname}`);
          await target.goto(site, { waitUntil: "load" });
        }
      } catch (error) { note(who, error.message.split("\n")[0]); await target.goto(site, { waitUntil: "load" }).catch(() => {}); }
    }
    await context.close();
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  await browser.close();
  report("Pages during the publish", problems, `${rounds} rounds, nothing broke`);
}

try {
  if (mode === "watch") await watch(Number(args.find((arg) => /^\d+$/.test(arg))) || 180);
  else {
    console.log(`${mode === "full" ? "Full" : "Quick"} check of ${site}, ${new Date().toLocaleString()}`);
    // The light checks run together. Lighthouse waits for them, so nothing slows its measurements.
    const [outside] = await Promise.all([checkPages(), checkSecurity(), ...(mode === "full" ? [checkBrowsers(), checkPackages()] : [])]);
    if (mode === "full") await checkOutsideLinks(outside);
    for (const path of KEY_PAGES) await checkLighthouse(path, false);
    if (mode === "full") for (const path of KEY_PAGES) await checkLighthouse(path, true);
  }
} finally { rmSync(folder, { recursive: true, force: true }); }
console.log(`${failures ? `${failures} checks need a look.` : "Everything passed."} Took ${Math.round((Date.now() - started) / 1000)} seconds.`);
process.exitCode = failures ? 1 : 0;

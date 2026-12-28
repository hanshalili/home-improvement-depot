// Writes web-sized WebP copies of public/media into public/media/w/<width>/.
// The free Cloudflare plan serves files as they are, so resizing happens at build time.
import { mkdirSync, readdirSync, readFileSync, statSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import widths from "../data/image-widths.json" with { type: "json" };

const source = join(process.cwd(), "public/media");
const files = readdirSync(source).filter((name) => /\.(jpe?g|png|webp)$/i.test(name));
let written = 0;
let failed = 0;

async function convert(name) {
  const input = join(source, name);
  const modified = statSync(input).mtimeMs;
  for (const width of widths) {
    const output = join(source, "w", String(width), `${name}.webp`);
    if (existsSync(output) && statSync(output).mtimeMs >= modified) continue;
    await sharp(input).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toFile(output);
    written++;
  }
}

for (const width of widths) mkdirSync(join(source, "w", String(width)), { recursive: true });
const queue = [...files];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let name = queue.shift(); name; name = queue.shift()) {
    try { await convert(name); } catch (error) { failed++; console.error(`Could not resize ${name}: ${error.message}`); }
  }
}));
if (failed) process.exit(1);

// The real size of each product photo, so a page never blows up a small one until it looks blurry.
const { products } = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const sizes = {};
for (const image of [...new Set(products.flatMap((product) => product.images))].sort()) {
  const { width, height } = await sharp(join("public", image)).metadata();
  sizes[image] = [width, height];
}
const list = `${JSON.stringify(sizes, null, 0).replaceAll("],", "],\n")}\n`;
if (!existsSync("data/photo-sizes.json") || readFileSync("data/photo-sizes.json", "utf8") !== list) writeFileSync("data/photo-sizes.json", list);

console.log(`Images ready: ${files.length} originals, ${written} resized copies written.`);

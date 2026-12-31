// Writes web-sized WebP copies of public/media into public/media/w/<width>/.
// The free Cloudflare plan serves files as they are, so resizing happens at build time.
import { mkdirSync, readdirSync, readFileSync, statSync, existsSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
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

/** Whether the picture reaches its own edges, like a floor or a room, instead of floating on white. */
async function reachesEdges(input) {
  const side = 64;
  const { data } = await sharp(input).ensureAlpha().resize({ width: side, height: side, fit: "fill", kernel: "nearest" }).raw().toBuffer({ resolveWithObject: true });
  let light = 0, edge = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    if (x && y && x < side - 1 && y < side - 1) continue;
    const at = (y * side + x) * 4;
    edge++;
    if (data[at + 3] < 20 || Math.min(data[at], data[at + 1], data[at + 2]) > 232) light++;
  }
  return light / edge < .95;
}

// The real size of each product photo, so a page never blows up a small one until it looks blurry. A 1 at the end means the photo reaches its own edges.
const { products } = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const sizes = {};
for (const image of [...new Set(products.flatMap((product) => product.images))].sort()) {
  const { width, height } = await sharp(join("public", image)).metadata();
  sizes[image] = [width, height, ...(await reachesEdges(join("public", image)) ? [1] : [])];
}

// The rack of floors on the home page shows a narrow strip of each floor, so it gets a strip and not the whole photo.
mkdirSync(join(source, "w", "strip"), { recursive: true });
for (const { images: [image] } of products.filter(({ category }) => category === "flooring")) {
  const input = join("public", image), output = join(source, "w", "strip", `${basename(image)}.webp`);
  if (existsSync(output) && statSync(output).mtimeMs >= statSync(input).mtimeMs) continue;
  await sharp(input).rotate().resize({ width: 144, height: 720, fit: "cover" }).webp({ quality: 80 }).toFile(output);
  written++;
}

const list = `${JSON.stringify(sizes, null, 0).replaceAll("],", "],\n")}\n`;
if (!existsSync("data/photo-sizes.json") || readFileSync("data/photo-sizes.json", "utf8") !== list) writeFileSync("data/photo-sizes.json", list);

console.log(`Images ready: ${files.length} originals, ${written} resized copies written.`);

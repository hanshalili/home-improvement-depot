// Keeps the script and style files of earlier versions in each new publish, so a page that was
// opened just before a publish still finds its files and never says "This page couldn't load".
//
// A publish also reaches Cloudflare's servers a few seconds apart, so for a moment a new page can ask a
// server that still runs the old version for a new file. The "bridge" closes that gap: it first publishes
// the version that is live now once more, with the new files added, and only then the new version.
//
//   node scripts/keep-published-files.mjs restore   after building: put the kept files of earlier versions in
//   node scripts/keep-published-files.mjs bridge    swap in the live version with the new files added; publish it and wait a minute
//   node scripts/keep-published-files.mjs next      swap the new version back in; publish it
//   node scripts/keep-published-files.mjs save      after publishing: remember this version and its files
//
// PUBLISHED_FILES_DIR says where they are kept. It must be outside the repository.
// The whole published version is kept beside it, in a folder with "-version" added to the name.
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const built = resolve(".cloudflare/output/v1/workers/default/assets/_next/static");
const kept = resolve(process.env.PUBLISHED_FILES_DIR || ".local/published-files");
const output = resolve(".cloudflare/output"), waiting = resolve(".cloudflare/output-next"), published = `${kept}-version`;
const STATIC = "v1/workers/default/assets/_next/static";
const KEEP_DAYS = 30;
const [action] = process.argv.slice(2);
const files = (folder) => existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)) : [];

if (action !== "next" && !existsSync(built)) { console.error("Build the Cloudflare version first: npm run cloudflare:build"); process.exit(1); }
if (action === "restore") {
  let added = 0;
  for (const file of files(kept)) {
    if (Date.now() - statSync(file).mtimeMs > KEEP_DAYS * 86_400_000) { rmSync(file); continue; }
    const target = join(built, relative(kept, file));
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    cpSync(file, target);
    added++;
  }
  console.log(`Added ${added} files of earlier versions to this publish.`);
} else if (action === "save") {
  const now = new Date();
  for (const file of files(built)) {
    const target = join(kept, relative(built, file));
    mkdirSync(dirname(target), { recursive: true });
    cpSync(file, target);
    utimesSync(target, now, now);
  }
  console.log(`Remembered ${files(built).length} files for the next publish.`);
  rmSync(published, { recursive: true, force: true });
  cpSync(output, published, { recursive: true });
  console.log("Remembered the whole published version for the next bridge.");
} else if (action === "bridge") {
  if (existsSync(waiting)) { console.error("A bridge is already in place. Publish it, wait a minute, then run: next"); process.exit(1); }
  if (!existsSync(join(published, STATIC))) { console.error("The live version was not remembered, so there is nothing to bridge with. Publish without the bridge, then run: save"); process.exit(1); }
  renameSync(output, waiting);
  cpSync(published, output, { recursive: true });
  let added = 0;
  for (const file of files(join(waiting, STATIC))) {
    const target = join(output, STATIC, relative(join(waiting, STATIC), file));
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    cpSync(file, target);
    added++;
  }
  console.log(`The live version is in place with ${added} files of the new version added. Publish it, wait a minute, then run: next`);
} else if (action === "next") {
  if (!existsSync(waiting)) { console.error("No bridge is in place."); process.exit(1); }
  rmSync(output, { recursive: true, force: true });
  renameSync(waiting, output);
  console.log("The new version is back in place. Publish it, then run: save");
} else { console.error("Use: restore, bridge, next or save. The steps are in docs/CLOUDFLARE-LAUNCH.md."); process.exit(1); }

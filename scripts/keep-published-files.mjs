// Keeps the script and style files of earlier versions in each new publish, so a page that was
// opened just before a publish still finds its files and never says "This page couldn't load".
//
//   node scripts/keep-published-files.mjs restore   before publishing: put the kept files back in
//   node scripts/keep-published-files.mjs save      after publishing: remember this version's files
//
// PUBLISHED_FILES_DIR says where they are kept. It must be outside the repository.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const built = resolve(".cloudflare/output/v1/workers/default/assets/_next/static");
const kept = resolve(process.env.PUBLISHED_FILES_DIR || ".local/published-files");
const KEEP_DAYS = 30;
const [action] = process.argv.slice(2);
const files = (folder) => existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)) : [];

if (!existsSync(built)) { console.error("Build the Cloudflare version first: npm run cloudflare:build"); process.exit(1); }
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
} else { console.error("Use: restore (before publishing) or save (after publishing)."); process.exit(1); }

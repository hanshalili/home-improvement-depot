// Saved versions of the website. Each one is a git tag on GitHub, listed in VERSIONS.md.
//   node scripts/versions.mjs                     list them
//   node scripts/versions.mjs restore v1.0.0      put that version back, as a new commit (older ones are named like version-2)
// Going back never removes history, and never touches the database, sign-ins, or settings.
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
// These always stay at their newest form: the list and its pictures, this script, the database upgrades (an older copy
// would refuse to open a newer database), and the ignore list (so generated files never block a return).
const KEEP = ["VERSIONS.md", "docs/versions", "scripts/versions.mjs", "lib/server/db.ts", ".gitignore"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [action = "list", name = ""] = process.argv.slice(2);
const tags = git("tag", "--list", "version-*", "v[0-9]*", "--sort=version:refname").split("\n").filter(Boolean);

if (action === "list") {
  for (const tag of tags) console.log(`${tag}  ${git("log", "-1", "--format=%ad", "--date=short", tag)}`);
} else if (action === "restore") {
  const matches = tags.filter((tag) => tag === name || tag.startsWith(`${name}-`));
  if (!name || matches.length !== 1) fail(`Choose one of these versions:\n${tags.join("\n")}`);
  if (git("status", "--porcelain")) fail("Save or commit the current changes first, so nothing is lost.");
  const [tag] = matches;
  git("restore", `--source=${tag}`, "--staged", "--worktree", "--", ".");
  git("restore", "--source=HEAD", "--staged", "--worktree", "--", ...KEEP);
  if (!git("status", "--porcelain")) console.log(`The website already matches ${tag}.`);
  else {
    git("commit", "-m", `Go back to ${tag}`);
    console.log(`The website is back at ${tag}. Every later version is still saved.`);
  }
} else fail("Use: node scripts/versions.mjs [list | restore <version>]");

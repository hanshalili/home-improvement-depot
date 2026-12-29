# Home Improvement Depot

Website for a showroom in El Centro, California: https://thehomeimprovementdepot.com. Hans builds it with Claude and shows this repository to their boss. Hans is learning, so explain things in plain words and keep replies short. How this setup works: `docs/CLAUDE-GUIDE.md`.

@AGENTS.md

## Rules

- **Nothing goes live without Hans's yes.** A yes covers one publish of one version. Building, testing and previewing need no yes.
- **Never make up product facts.** Prices, sizes, stock, wait times and promises come from Hans, the store owner or a linked vendor page. If a fact is missing, leave it out and say so.
- **Never deploy or back up from an older branch or version.** Old code cannot open the live database, so every page would fail. Never use Cloudflare's rollback button. The oldest safe version is in the `/publish` skill.
- **This repository is public.** Never commit `.local/`, `storage/`, `.env` files, secrets, private emails, customer data, vendor price or size lists that Hans has not approved, or notes about people. Pictures use sample data only.
- **Change only what was asked,** in the simplest way that works. When Hans asks for one part to change, leave the rest of the page alone. If a request can be read two ways, say which way you read it.
- **Learn from other sites and repositories, never copy** their text, photos or code.

## Branches

- `main` matches the live site. `claude/shop-preview` holds finished work that is not live yet. Start new branches from it.
- More than one Claude may be working in this folder. Check `git status` and `git worktree list` first, and use your own worktree instead of switching the branch under someone else.

## Versions

Each finished step gets a tag `vX.Y.Z`: first number for a big change, second for something new, third for a fix. Add a row to `VERSIONS.md`, and one to three pictures of the main changes in `docs/versions/`. `node scripts/versions.mjs` lists versions and restores one.

## Checking work

- `npm run typecheck`, `npm run lint` and `npm test` for every code change.
- `npm run test:e2e -- --trace off` when pages change. It tests the preview shop. To test what customers see, put `SHOP_PREVIEW=false SHOP_MODE=quotes` in front.
- `node scripts/check-site.mjs` for every version, before Hans sees it and after publishing: Lighthouse, broken links and security, in about a minute. Add the preview's address to check a preview. Use `full` for reviews and big changes. Pass marks and the human review list are in `docs/WEBSITE-CHECKS.md`.
- For local cart checks open `http://127.0.0.1:<port>`, not `localhost`, or the cart answers 403.
- Show Hans a finished build, not `next dev`: Safari keeps old styling from the dev server.
- Look at the changed page at phone and computer size. Hans mostly uses a phone.

## GitHub

Keep the README short and in plain words, with technical detail in `docs/`. Say honestly what is live, in preview or only in test mode, and update it when a feature goes live.

## Saving tokens

Read only the files a task needs. Send wide reading, such as studying other projects, to the `market-researcher` agent.

## Publishing

When Hans says to publish, follow `.claude/skills/publish/SKILL.md` step by step.

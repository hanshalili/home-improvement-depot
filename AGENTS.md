<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Working on Home Improvement Depot

A live website for a showroom in El Centro, California: https://thehomeimprovementdepot.com. Shoppers fill a cart and ask for a quote; there is no online payment. Hans runs the project and decides what goes live. These rules are for every AI tool. They were written for this project, so they win over general habits.

## Never

- **Never publish without Hans's yes.** A yes means Hans asks, in their own words, to make that version live. Praise is not a yes. One yes covers one publish of one version. Building, testing and local previews need no yes. When you have the yes, follow `.claude/skills/publish/SKILL.md` step by step.
- **Never deploy or back up with older code.** Old code cannot open the live database, so every page fails. The publish steps name the oldest safe version. Never use Cloudflare's rollback button.
- **Never invent store facts.** Prices, sizes, stock, wait times, delivery terms and reviews come from Hans, the store owner or a vendor page you can link. If one is missing, leave it out and say so.
- **Never commit private data. This repository is public.** That means `.local/`, `storage/`, `.env` files, keys, private emails, customer details, notes about people, and vendor lists Hans has not approved. Pictures use sample data.
- **Never copy** text, photos or code from other websites or repositories. Learn from the idea and make our own.

## Before you change anything

1. Run `git status` and `git worktree list`. Other AI sessions share this folder, so work in your own worktree and never switch a branch someone else is using.
2. Start your branch from `claude/shop-preview`, which holds finished work. `main` matches the live site and changes only when a version is published.
3. Change only what was asked, in the simplest way that works. If a request can be read two ways, say which way you read it.

## Easy to get wrong

- **Database:** add new tables with `CREATE TABLE IF NOT EXISTS` in `lib/server/db.ts`, and leave the numbers in `schema_migrations` alone. A new number there, which adding a column needs, means older versions can no longer be put back, so ask Hans first.
- **Spanish:** every sentence customers see needs a Spanish version in `lib/es.ts`.
- **Previews:** run `npm run build`, then `npm start`, and open `http://127.0.0.1:3000`. On `localhost` the cart answers 403, and `next dev` leaves old styling in Safari.
- **After a build:** run `git checkout -- next-env.d.ts` so the generated change is not committed.

## Done means

Run what fits the change, and report failures as they are.

| Change | Checks |
| --- | --- |
| Any code | `npm run typecheck`, `npm run lint`, `npm test` |
| Pages or forms | Also `npm run build`, then `npm run test:e2e -- --trace off`. Then test what customers see: `SHOP_PREVIEW=false SHOP_MODE=quotes npm run test:e2e -- --trace off`. Look at the page at phone and computer size |
| A version ready for Hans | Also `node scripts/check-site.mjs quick http://127.0.0.1:3000`. Use `full` for reviews and big changes. Pass marks: `docs/WEBSITE-CHECKS.md` |

If `.github/workflows/tests.yml` is on your branch, GitHub also runs tests after each push. Check that they passed.

## Saving a version

Each finished step gets a tag `vX.Y.Z`: first number for a big change, second for something new, third for a fix, however small. Add a row to `VERSIONS.md`, and if the change can be seen, one to three pictures to `docs/versions/`. `node scripts/versions.mjs` lists versions and restores one.

Hans shows this repository to their boss. Keep the README short and in plain words, put technical detail in `docs/`, and say honestly what is live, in preview or only in test mode.

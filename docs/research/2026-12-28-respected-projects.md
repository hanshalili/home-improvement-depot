# What five respected projects do well

Studied December 28, 2026, using the instructions of the [market-researcher agent](../../.claude/agents/market-researcher.md).

**Main lesson:** good projects keep the rules for AI helpers short, and have one clear check that says "this is finished".

| Project | Why it is respected | What it does well | What we took |
| --- | --- | --- | --- |
| [Saleor Storefront](https://github.com/saleor/storefront) | Store website from the Saleor team, 1,664 stars | [One command](https://github.com/saleor/storefront/blob/HEAD/AGENTS.md) checks everything before work counts as done | `/publish` stops at the first failed check |
| [Medusa](https://github.com/medusajs/medusa) | Online store platform, 37,958 stars, updated daily | Its [CLAUDE.md](https://github.com/medusajs/medusa/blob/HEAD/CLAUDE.md) is one line pointing to a shared rules file | Each rule lives in one place |
| [Excalidraw](https://github.com/excalidraw/excalidraw) | Drawing app, 138,279 stars | A [35-line CLAUDE.md](https://github.com/excalidraw/excalidraw/blob/HEAD/CLAUDE.md), and [automatic checks](https://github.com/excalidraw/excalidraw/blob/HEAD/.github/workflows/lint.yml) on proposed changes | A one-page CLAUDE.md |
| [Astro](https://github.com/withastro/astro) | Website builder, 64,987 stars, updated daily | [Rules](https://github.com/withastro/astro/blob/HEAD/AGENTS.md): say what you assumed, keep it simple, touch only what you must | The "change only what was asked" rule |
| [Claude Code Action](https://github.com/anthropics/claude-code-action) | Made by Anthropic, 11,302 stars | Its [CLAUDE.md](https://github.com/anthropics/claude-code-action/blob/HEAD/CLAUDE.md) has a section called "Things That Will Bite You" | Our known traps, such as never publishing old code |

## Worth doing next

1. One command that runs every check.
2. Have GitHub run it automatically on every proposed change.

## Not worth copying

- Large sets of rules and helpers. They need upkeep, and this is a small project.
- Automatic release tools. [VERSIONS.md](../../VERSIONS.md) does the job in plainer words.

Ideas only: no text, files or tools were copied from these projects.

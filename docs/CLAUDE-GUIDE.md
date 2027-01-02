# How Claude is set up here

Claude Code reads a few text files in this project before it works. Anyone can open and edit them.

| Piece | What it does | How to use it |
| --- | --- | --- |
| [AGENTS.md](../AGENTS.md) | The house rules, for any AI tool: what never to do, common mistakes, and what "done" means. Next.js, the website's framework, keeps two blocks at the top. | Nothing to do. To change a rule, say "add this to AGENTS.md". |
| [CLAUDE.md](../CLAUDE.md) | A few lines only Claude needs. It pulls in AGENTS.md, so Claude reads both at the start of every session. | Nothing to do. |
| [/publish](../.claude/skills/publish/SKILL.md) | A skill: the saved steps for putting a version live, with a backup before and after. | Type `/publish v3.8.0`. That is your yes for that version. |
| [market-researcher](../.claude/agents/market-researcher.md) | An agent: a helper that reads other projects and reports back. It cannot change files. | "Use the market-researcher agent to compare how three cabinet stores show samples." |
| [Website checks](WEBSITE-CHECKS.md) | One command that runs Lighthouse and the other standard checks, with pass marks. | "Check the site", or "do a full check" before a big change. |

## Rule, skill or agent?

- **Rule in AGENTS.md:** it is true every time. Example: no made-up product facts.
- **Skill:** you repeat the same steps. Example: publishing.
- **Agent:** a side job needs a lot of reading. It reads in its own space and hands back only the answer, so your main chat stays short.

Add one only when you need it. Rules that nobody uses make the important ones easier to miss.

## Habits that help most

1. **Say what done looks like.** "Add to cart works on an iPhone" beats "make it better".
2. **Ask for proof.** A screenshot or a test result, not "it works".
3. **Ask for a plan first** when a change is big.
4. **Start a new chat for each new topic.** `/clear` does this. It also saves tokens.
5. **Correct twice, then restart.** If Claude misses the point two times, start fresh with a better request.
6. **Turn repeated corrections into a rule.** If you say the same thing twice, ask Claude to add it to AGENTS.md.

## Learn more

- [What we learned from five respected projects](research/2026-12-28-respected-projects.md)
- Anthropic's guides: [best practices](https://code.claude.com/docs/en/best-practices), [CLAUDE.md](https://code.claude.com/docs/en/memory), [skills](https://code.claude.com/docs/en/skills), [agents](https://code.claude.com/docs/en/sub-agents)

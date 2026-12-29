# How we check the website

We use the checks the industry relies on, and leave out tools that repeat each other. Every one below is free, and runs on our own computer.

Ask Claude to "check the site", or run:

| When | Command | Time |
| --- | --- | --- |
| Every version | `node scripts/check-site.mjs` | About 1 minute |
| Reviews and big changes | `node scripts/check-site.mjs full` | 2 to 3 minutes |
| While publishing | `node scripts/check-site.mjs watch 180` | 3 minutes |

To check a preview, add its address at the end. The checks open public pages and send no forms.

## What we check

| Check | Who relies on it | What it adds to Lighthouse | Pass mark |
| --- | --- | --- | --- |
| **[Lighthouse](https://developer.chrome.com/docs/lighthouse/overview)** | Google makes it, and PageSpeed Insights runs it | The starting point: speed, accessibility, technical health and search | 90, which Google calls [good](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring). We ask for 100 on accessibility |
| **[Core Web Vitals](https://web.dev/articles/vitals)** | Google's measures of speed as visitors feel it | Reads the exact times, not only a score | Main content in 2.5 seconds, movement 0.1 or less, blocked 200 ms or less |
| **[axe](https://github.com/dequelabs/axe-core)** (full) | Lighthouse uses it inside. It checks against [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/), the international accessibility standard | More pages, more rules, phone and computer | No problems |
| **[Mozilla Observatory](https://developer.mozilla.org/en-US/observatory)** | Made by Mozilla, the makers of Firefox | Protections against common attacks | [Grade A](https://developer.mozilla.org/en-US/observatory/docs/tests_and_scoring) or better |
| **Pages and links** | Our own check | Opens every page, link, script and photo. Lighthouse sees one page at a time | Nothing broken |
| **[Playwright](https://playwright.dev/docs/browsers)** (full) | Made by Microsoft | Opens pages in the engines behind Chrome and Safari | No errors, nothing cut off |
| **[npm audit](https://docs.npmjs.com/cli/commands/npm-audit)** (full) | Built into the tool that installs our code packages | Known security holes in code we use | None high or critical |

"Blocked" stands in for how fast a page reacts to a tap, which only real visitors' phones can measure.

## Latest scores

Live site, version 3.20.0, December 29, 2026, full check:

| Check | Result |
| --- | --- |
| Lighthouse, phone and computer | Speed 100, accessibility 100, best practices 100, search 92 |
| Core Web Vitals, tested | Phone: main content in 1.0 to 1.1 seconds. Computer: 0.3 seconds. No movement, nothing blocked |
| Mozilla Observatory | A+ |
| Pages and links | 143 pages and 192 links, scripts and photos all load |
| Chrome and Safari engines, phone and computer | 11 pages open without errors |
| Security holes in packages | None high or critical |

Lighthouse and the vitals cover the home page, the cabinets page and one cabinet.

**To fix:**

1. **Page titles and descriptions** reach visitors and Google after the part of the page where they belong, on all 143 pages. This is why search scores 92.
2. **Two "Add to cart" buttons on the products page** have a hidden name that differs from the words shown, so people who use their phone by voice may not be able to press them. Lighthouse missed this and axe caught it.

## What no tool can tell you

Automatic accessibility checks find only part of the problems: [57%](https://www.deque.com/automated-accessibility-coverage-report/) in a study by axe's maker, and at most [41%](https://accessibility.blog.gov.uk/2017/02/24/what-we-found-when-we-tested-tools-on-the-worlds-least-accessible-webpage/) for any one tool in a UK government test. No tool can say whether people will buy. So for a review, a person or Claude also checks:

- **Real phone:** find a cabinet, choose a size, and reach the quote form on an iPhone.
- **Keyboard only:** use Tab and Enter to do the same. You can always see where you are.
- **Buying:** a shopper can find price, sizes, delivery, returns, store hours and a way to ask. [Baymard](https://baymard.com/research) tests shops with real people and shares free articles on this.
- **Ease of use:** go through [Nielsen's 10 rules](https://www.nngroup.com/articles/ten-usability-heuristics/), the classic list for judging a design.

## Not used yet

These need Hans's yes first:

- **[Google Search Console](https://support.google.com/webmasters/answer/9128668):** free, needs a Google account. Shows what people search to find the store, and pages Google cannot list. The most useful next step.
- **[Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/about/):** free, adds a script to the site. Shows speed for real visitors.

Left out: PageSpeed Insights (runs Lighthouse again), WAVE and Pa11y (repeat axe), securityheaders.com (repeats Observatory), WebPageTest (needs an account and makes results public), and SSL Labs (its command needs registration).

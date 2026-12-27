# PO3 Playbook showcase

PO3 Playbook is a live study site for people new to futures trading: 8 modules, 43 lessons, 100 quiz questions, a trade journal with statistical analytics, and an AI study coach.

**Live site: [ict-academy-mu.vercel.app](https://ict-academy-mu.vercel.app)**. It works without an account.

![Performance analytics with sample data: expectancy, win rate with a 95% interval, drawdown, Sharpe and Sortino ratios, and an equity curve](docs/screens/analytics.png)

<sub>The analytics view with the site's built-in sample data. These trades are made up and the numbers are hypothetical.</sub>

> **Education only, not financial advice.** The site never gives trade signals, and all performance numbers shown here are hypothetical.

**The full source is private.** This repo has the part I most want people to read, the statistics engine and its tests, plus how the rest works. I'm happy to walk through the full code on request: [LinkedIn](https://www.linkedin.com/in/cedricpjb).

## The code in this repo

[`lib/quant`](lib/quant) powers the analytics view above. It uses no statistics library, so every formula is there to read, and the tests check them against known values.

| File | What it does |
| --- | --- |
| [`metrics.ts`](lib/quant/metrics.ts) | Win rate with a Wilson interval, expectancy with its standard error, Sharpe and Sortino ratios, drawdown and breakdowns |
| [`montecarlo.ts`](lib/quant/montecarlo.ts) | A seeded bootstrap simulation that estimates the range of outcomes and the risk of ruin |
| [`index.ts`](lib/quant/index.ts) | Validates and orders trades, sets safe defaults, and returns one report with its caveats |
| [`quant.test.ts`](lib/quant/quant.test.ts) | 10 tests, including edge cases such as no trades, constant results and invalid numbers |

Run it with Node 22:

```bash
npm ci
npm test
npm run typecheck
npm run bench   # times 2,000 simulated paths of 500 trades each
```

The test trades in `test/fixtures` are synthetic. The formulas and their limits are in [docs/quant.md](docs/quant.md).

![Monte Carlo view: a fan of simulated outcomes with percentile tables and a risk-of-ruin estimate](docs/screens/monte-carlo.png)

## Main technical decisions

- **Show the uncertainty, not just the number.** Ten trades with a 60% win rate could really be anywhere from about 31% to 83%. The app shows that range beside the result and warns when a sample is small.
- **Make the simulation repeatable.** The Monte Carlo uses its own seeded random generator, so the same trades always give the same answer, and tests can check it exactly.
- **Stop the AI coach before it can go wrong.** It answers only from the course and cites the lessons it used. Requests for trade signals and questions the course doesn't cover get a fixed reply without calling the model.
- **Work without an account.** Progress and the journal live in the browser by default. Signing in is optional and syncs through Supabase, with row-level security on every table.
- **Treat content as data.** Lessons, questions and account rules are validated files, checked in CI and before every build, so a broken lesson can't ship.

## Architecture

```mermaid
flowchart TD
  Browser["Browser<br/>React 19 client"]
  subgraph Vercel["Vercel: Next.js 16"]
    Pages["Pages<br/>static and cached"]
    API["API routes<br/>coach, journal"]
  end
  Quant["lib/quant<br/>statistics engine<br/>(in this repo)"]
  Content[("Course content<br/>validated files")]
  Supabase[("Supabase<br/>accounts, synced data")]
  OpenAI["OpenAI API"]
  Redis[("Upstash Redis<br/>rate limits")]
  YouTube["YouTube<br/>public feeds"]

  Browser --> Pages
  Browser --> API
  Browser --> Quant
  Pages --> Content
  Pages --> YouTube
  API --> Supabase
  API --> Content
  API --> OpenAI
  API --> Redis
```

## Testing the full app

Every pull request in the private repo runs:

- more than 500 unit tests, plus lint, strict type checks and content validation
- browser tests in Chromium with 19 screenshot comparisons, seven of them pixel-exact
- mobile Lighthouse budgets: a performance score of at least 0.85 on the landing page and 0.9 on the study app, with the best of three runs counted

## More screens

| | |
| --- | --- |
| ![Landing page](docs/screens/landing.png) | ![Course roadmap with the first module open](docs/screens/course.png) |
| ![AI study coach](docs/screens/coach.png) | <img src="docs/screens/today-phone.png" alt="Today screen on a phone" width="260"> |

## Built with

Next.js 16, React 19, strict TypeScript, Tailwind CSS 4, Motion, three.js, Supabase, zod, Vitest and Playwright. The project is AI-assisted: Claude Code builds the frontend and OpenAI Codex builds the backend, and I review every pull request.

## License

All rights reserved. Copyright (c) 2026 Cedric Piard-Jn Baptiste. See [LICENSE](LICENSE).

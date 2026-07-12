# CLAUDE.md

Personal finance dashboard for Israeli credit cards (Visa Cal, Max, Isracard). Scrapes real transaction data, categorises it, and serves a Hebrew RTL dashboard. **All data in `reports/` is real personal financial data** — fine to read locally for testing, keep it out of commits and minimise it in logs/output.

## Commands

```bash
npm run serve        # start dashboard → http://localhost:3000 (node app.js)
node --check app.js  # syntax check — there is no test suite or linter
node report.js 12    # scrape last 12 months — NEVER run during development (see below)
```

**⚠️ Never trigger the scraper while developing** — `report.js` and `POST /api/scrape` log into real bank/credit-card accounts with the credentials in `.env`. If triggered accidentally, cancel immediately with `DELETE /api/scrape`. Verify changes by syntax-checking, running the server in the background, and curling the read-only GET endpoints (`/api/transactions`, `/api/predictions`, …). When POSTing Hebrew JSON from a Windows shell, use Node `fetch` — `curl -d` mangles UTF-8.

## Architecture

- **`app.js`** — the entire backend: Express server, transaction loader, category resolution, auto payment-tagging, prediction engine, scraper process manager (SSE streaming). ES modules.
- **`public/index.html`** — the entire frontend: single-file SPA, Chart.js + Tailwind via CDN, no build step. Hebrew, `dir="rtl"`. All user-supplied strings must go through `esc()` before `innerHTML`.
- **`report.js`** — the scraper (israeli-bank-scrapers + puppeteer), writes `reports/{company}/{YYYY-MM}/raw-{card}.json`.
- **`categories.js` / `categories.json`** — keyword → category rules and bank-name aliases.

## Data flow & user-data files

`loadAllTransactions()` in app.js re-reads all `reports/**/raw-*.json` on every API call (no cache, no DB). Order matters inside it: categories are resolved from the **original** description first, then `applyAutoTags()` rewrites descriptions.

Root-level JSON files, all gitignored and auto-created on server start, all hot-reloaded per request:

| File | Keyed by | Purpose |
|---|---|---|
| `overrides.json` | **original** description (`baseDescription`, never the tagged one) | manual category fixes |
| `confirmed-patterns.json` | description as shown (tagged descriptions after tagging; legacy plain keys are inherited by tagged series) | persisted recurring patterns for predictions |
| `payment-tags.json` | description → auto tag **number** (rank) | custom tag names |

## Payment tags (see docs/payment-tags.md for behaviour)

Recurring multi-charge descriptions (e.g. an insurer billing several policies monthly) are auto-tagged by price rank per month (`1` = cheapest); `description` becomes `description-tag` everywhere, original kept in `baseDescription`, rank kept in `autoTag`. Qualification is deliberately conservative (3+ multi-charge months, distinct amounts, ≤10% rank-wise month-over-month drift) — when tuning it, test against the real data in `reports/`: the known traps are cafés/gyms (several identical small amounts per month), fuel apps and P2P transfers (variable amounts), and a provider mixing a fixed standing order with variable charges (correctly left untagged). Refunds (positive amounts) and instalments are never tagged.

User's domain rule for future work: month-over-month change ≤3% on a recurring payment = inflation drift of the same payment; >3% = variable-amount service (גז, חשמל).

## Conventions

- UI text is Hebrew; code comments and docs are English (Hebrew terms inline where they name real merchants/UI labels).
- Amounts: expenses are **negative** `chargedAmount`; always compare/rank with `Math.abs`, filter refunds with `>= 0`.
- Months are `YYYY-MM` strings compared lexicographically; helpers `_nowMonth`/`_addMonths`/`_monthDiff` in app.js.
- Docs live in `docs/` (configuration.md, payment-tags.md, predictions.md, docker.md) — update them when behaviour changes. Use **generic merchant examples** in committed docs/comments (e.g. `חברת ביטוח`), never the user's real providers.

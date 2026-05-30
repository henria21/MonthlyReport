import 'dotenv/config';
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';
import fs from 'node:fs/promises';
import { resolveCategory } from './categories.js';

const monthsBack = parseInt(process.argv[2]) || 1;
const startDate = new Date();
startDate.setMonth(startDate.getMonth() - monthsBack);
startDate.setDate(1);
startDate.setHours(0, 0, 0, 0);

const sources = [
  {
    companyId: CompanyTypes.visaCal,
    credentials: {
      username: process.env.CAL_USERNAME,
      password: process.env.CAL_PASSWORD,
    },
  },
  {
    companyId: CompanyTypes.max,
    credentials: {
      username: process.env.MAX_USERNAME,
      password: process.env.MAX_PASSWORD,
    },
  },
  {
    companyId: CompanyTypes.isracard,
    credentials: {
      id: process.env.ISRACARD_ID,
      card6Digits: process.env.ISRACARD_CARD6,
      password: process.env.ISRACARD_PASSWORD,
    },
    // additionalTransactionInformation disabled: the PirteyIska_204 calls (one per txn) trigger WAF 429
    options: { additionalTransactionInformation: false, showBrowser: false },
  },
];


// In Docker, Puppeteer uses the system Chromium (set via PUPPETEER_EXECUTABLE_PATH).
// --no-sandbox is required because Docker containers run without a user namespace.
const dockerPuppeteerConfig = process.env.PUPPETEER_EXECUTABLE_PATH
  ? { puppeteerConfig: { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-setuid-sandbox'] } }
  : {};

async function scrapeOne({ companyId, credentials, options: extraOptions = {} }) {
  const scraper = createScraper({
    companyId,
    startDate,
    combineInstallments: false,
    additionalTransactionInformation: true, // fetches bank category per transaction — used as fallback in resolveCategory
    showBrowser: !process.env.PUPPETEER_EXECUTABLE_PATH, // headless in Docker (no display)
    verbose: false,
    timeout: 120_000,
    ...dockerPuppeteerConfig,
    ...extraOptions,
  });

  const result = await scraper.scrape(credentials);
  if (!result.success) {
    console.error(`[${companyId}] failed: ${result.errorType} — ${result.errorMessage ?? ''}`);
    return { companyId, accounts: [] };
  }
  return { companyId, accounts: result.accounts };
}

function summarize(all) {
  const allTx = all.flatMap(r =>
    r.accounts.flatMap(a =>
      a.txns.map(t => ({ ...t, source: r.companyId, accountNumber: a.accountNumber }))
    )
  );

  const inMonth = allTx.filter(t => new Date(t.date) >= startDate);

  // Totals per card source
  const totalBySource = {};
  for (const t of inMonth) {
    totalBySource[t.source] = (totalBySource[t.source] ?? 0) + (t.chargedAmount ?? 0);
  }

  // Totals per currency (ILS vs foreign)
  const totalByCurrency = {};
  for (const t of inMonth) {
    const k = t.originalCurrency || 'ILS';
    totalByCurrency[k] = (totalByCurrency[k] ?? 0) + (t.originalAmount ?? 0);
  }

  // Totals per category
  const totalByCategory = {};
  for (const t of inMonth) {
    const cat = resolveCategory(t);
    totalByCategory[cat] = (totalByCategory[cat] ?? 0) + (t.chargedAmount ?? 0);
  }

  // Top merchants by spend
  const byMerchant = {};
  for (const t of inMonth) {
    const k = (t.description ?? 'Unknown').trim();
    byMerchant[k] = (byMerchant[k] ?? 0) + (t.chargedAmount ?? 0);
  }
  const topMerchants = Object.entries(byMerchant)
    .sort((a, b) => a[1] - b[1]) // most negative first
    .slice(0, 15);

  return { totalBySource, totalByCurrency, totalByCategory, topMerchants, count: inMonth.length };
}

const results = [];
for (const s of sources) {
  console.log(`Scraping ${s.companyId}...`);
  results.push(await scrapeOne(s));
}

for (const result of results) {
  for (const account of result.accounts) {
    const card = account.accountNumber;

    // Group transactions by their actual calendar month
    const byMonth = {};
    for (const txn of account.txns) {
      const month = new Date(txn.date).toISOString().slice(0, 7);
      (byMonth[month] ??= []).push(txn);
    }

    for (const [month, txns] of Object.entries(byMonth)) {
      const dir = `reports/${result.companyId}/${month}`;
      await fs.mkdir(dir, { recursive: true });

      const monthAccount = { ...account, txns };
      await fs.writeFile(`${dir}/raw-${card}.json`, JSON.stringify(monthAccount, null, 2));

      const summary = summarize([{ companyId: result.companyId, accounts: [monthAccount] }]);
      const md = [
        `# Monthly report — ${result.companyId} · ${card} — ${month}`,
        ``,
        `Transactions: **${summary.count}**`,
        ``,
        `## By category`,
        ...Object.entries(summary.totalByCategory)
          .sort((a, b) => a[1] - b[1])
          .map(([cat, v]) => `- ${cat}: ${v.toFixed(2)} ILS`),
        ``,
        `## Totals by original currency`,
        ...Object.entries(summary.totalByCurrency).map(([c, v]) => `- ${c}: ${v.toFixed(2)}`),
        ``,
        `## Top merchants`,
        ...summary.topMerchants.map(([m, v]) => `- ${m}: ${v.toFixed(2)} ILS`),
      ].join('\n');

      await fs.writeFile(`${dir}/report-${card}.md`, md);
      console.log(`Wrote ${dir}/raw-${card}.json and ${dir}/report-${card}.md`);
    }
  }
}
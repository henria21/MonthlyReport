import 'dotenv/config';
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';
import fs from 'node:fs/promises';

const monthsBack = 1;
const startDate = new Date();
startDate.setMonth(startDate.getMonth() - monthsBack);
startDate.setDate(1);
startDate.setHours(0, 0, 0, 0);

const sources = [
//   {
//     companyId: CompanyTypes.visaCal,
//     credentials: {
//       username: process.env.CAL_USERNAME,
//       password: process.env.CAL_PASSWORD,
//     },
//   },
  {
    companyId: CompanyTypes.isracard,
    credentials: {
      id: process.env.ISRACARD_ID,
      card6Digits: process.env.ISRACARD_CARD6,
      password: process.env.ISRACARD_PASSWORD,
    },
  },
];

async function scrapeOne({ companyId, credentials }) {
  const scraper = createScraper({
    companyId,
    startDate,
    combineInstallments: false,
    showBrowser: false, // set true the first time to debug
    verbose: false,
    timeout: 60_000,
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

  // Top merchants by spend
  const byMerchant = {};
  for (const t of inMonth) {
    const k = (t.description ?? 'Unknown').trim();
    byMerchant[k] = (byMerchant[k] ?? 0) + (t.chargedAmount ?? 0);
  }
  const topMerchants = Object.entries(byMerchant)
    .sort((a, b) => a[1] - b[1]) // most negative first
    .slice(0, 15);

  return { totalBySource, totalByCurrency, topMerchants, count: inMonth.length };
}

const results = [];
for (const s of sources) {
  console.log(`Scraping ${s.companyId}...`);
  results.push(await scrapeOne(s));
}

const stamp = startDate.toISOString().slice(0, 7);
await fs.writeFile(`raw-${stamp}.json`, JSON.stringify(results, null, 2));

const summary = summarize(results);
const md = [
  `# Monthly report — ${stamp}`,
  ``,
  `Transactions: **${summary.count}**`,
  ``,
  `## Totals by card`,
  ...Object.entries(summary.totalBySource).map(([c, v]) => `- ${c}: ${v.toFixed(2)} ILS`),
  ``,
  `## Totals by original currency`,
  ...Object.entries(summary.totalByCurrency).map(([c, v]) => `- ${c}: ${v.toFixed(2)}`),
  ``,
  `## Top merchants`,
  ...summary.topMerchants.map(([m, v]) => `- ${m}: ${v.toFixed(2)} ILS`),
].join('\n');

await fs.writeFile(`report-${stamp}.md`, md);
console.log(`Wrote raw-${stamp}.json and report-${stamp}.md`);
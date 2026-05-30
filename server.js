import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCategory } from './categories.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;

app.use(express.static(path.join(__dirname, 'public')));

async function loadAllTransactions() {
  const transactions = [];
  const reportsDir = path.join(__dirname, 'reports');

  let companies;
  try {
    companies = await fs.readdir(reportsDir);
  } catch {
    return [];
  }

  for (const company of companies) {
    const companyPath = path.join(reportsDir, company);
    if (!(await fs.stat(companyPath)).isDirectory()) continue;

    const months = await fs.readdir(companyPath);
    for (const month of months) {
      const monthPath = path.join(companyPath, month);
      if (!(await fs.stat(monthPath)).isDirectory()) continue;

      const files = await fs.readdir(monthPath);
      for (const file of files) {
        if (!file.startsWith('raw-') || !file.endsWith('.json')) continue;
        const card = file.replace('raw-', '').replace('.json', '');

        try {
          const filePath = path.join(monthPath, file);
          // Guard against symlink traversal out of reportsDir
          const resolved = await fs.realpath(filePath).catch(() => filePath);
          if (!resolved.startsWith(reportsDir + path.sep) && resolved !== reportsDir) continue;
          const data = JSON.parse(await fs.readFile(filePath, 'utf-8'));
          for (const txn of (data.txns ?? [])) {
            if (!txn.chargedAmount) continue;
            transactions.push({
              date: txn.date,
              description: txn.description ?? '',
              chargedAmount: txn.chargedAmount,
              originalAmount: txn.originalAmount,
              originalCurrency: txn.originalCurrency ?? 'ILS',
              category: resolveCategory(txn),
              company,
              card,
              month,
            });
          }
        } catch (e) {
          console.warn(`Skipping ${file}:`, e.message);
        }
      }
    }
  }

  return transactions;
}

app.get('/api/transactions', async (_req, res) => {
  const txns = await loadAllTransactions();
  res.json(txns);
});

app.listen(PORT, () => {
  console.log(`\n  Dashboard → http://localhost:${PORT}\n`);
});

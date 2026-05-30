import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCategory, CATEGORIES } from './categories.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;
const overridesPath = path.join(__dirname, 'overrides.json');

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Load overrides.json — exact description → category map saved by the review modal
async function loadOverrides() {
  try {
    return JSON.parse(await fs.readFile(overridesPath, 'utf-8'));
  } catch {
    return {};
  }
}

async function loadAllTransactions(overrides = {}) {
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
              category: resolveCategory(txn, overrides),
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
  const overrides = await loadOverrides();
  const txns = await loadAllTransactions(overrides);
  res.json(txns);
});

// ── Category tools ────────────────────────────────────────────────────────────

// Known category names (from keyword rules in categories.json)
app.get('/api/categories', (_req, res) => {
  res.json(Object.keys(CATEGORIES).sort());
});

// Unique אחר descriptions with occurrence counts
app.get('/api/unknown-categories', async (_req, res) => {
  const overrides = await loadOverrides();
  const txns = await loadAllTransactions(overrides);
  const byDesc = {};
  for (const t of txns.filter(t => t.category === 'אחר')) {
    byDesc[t.description] = (byDesc[t.description] ?? 0) + 1;
  }
  res.json(
    Object.entries(byDesc)
      .sort((a, b) => b[1] - a[1])
      .map(([description, count]) => ({ description, count }))
  );
});

// Ask OpenAI to suggest a category for each description
app.post('/api/suggest-categories', async (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'OPENAI_API_KEY לא מוגדר ב-.env' });

  const { descriptions } = req.body;
  if (!Array.isArray(descriptions) || descriptions.length === 0)
    return res.status(400).json({ error: 'descriptions array required' });

  const categoryList = Object.keys(CATEGORIES).sort();
  const prompt =
    `You are categorizing Israeli credit card transaction descriptions.\n\n` +
    `Pick the best category for each merchant from this exact list:\n` +
    categoryList.map(c => `- ${c}`).join('\n') +
    `\n\nIf none fit well, use "אחר".\n\n` +
    `Merchant descriptions to categorize:\n` +
    descriptions.map((d, i) => `${i + 1}. ${d}`).join('\n') +
    `\n\nReply ONLY with a JSON object where each key is the exact description and value is the chosen category:\n{"description": "category", ...}`;

  try {
    const oaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
        temperature: 0.1,
      }),
    });
    if (!oaiRes.ok) {
      const err = await oaiRes.text();
      return res.status(502).json({ error: `OpenAI ${oaiRes.status}: ${err.slice(0, 200)}` });
    }
    const raw = JSON.parse((await oaiRes.json()).choices[0].message.content);
    const validCats = new Set([...categoryList, 'אחר']);
    // Map results; fill in missing descriptions with 'אחר'
    const suggestions = descriptions.map(description => ({
      description,
      suggested: validCats.has(raw[description]) ? raw[description] : 'אחר',
    }));
    res.json({ suggestions });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Save approved mappings to overrides.json
app.post('/api/apply-categories', async (req, res) => {
  const { approved } = req.body;
  if (!Array.isArray(approved) || approved.length === 0)
    return res.status(400).json({ error: 'approved array required' });

  const existing = await loadOverrides();
  let saved = 0;
  for (const { description, category } of approved) {
    if (typeof description === 'string' && typeof category === 'string') {
      existing[description] = category;
      saved++;
    }
  }
  await fs.writeFile(overridesPath, JSON.stringify(existing, null, 2), 'utf-8');
  res.json({ saved });
});

app.listen(PORT, () => {
  console.log(`\n  Dashboard → http://localhost:${PORT}\n`);
});

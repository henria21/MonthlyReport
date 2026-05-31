import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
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
              ...(txn.installments ? { installments: txn.installments } : {}),
              ...(txn.memo        ? { memo: txn.memo }                  : {}),
              ...(txn.type        ? { txnType: txn.type }               : {}),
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

// ── Prediction engine ─────────────────────────────────────────────────────────

const confirmedPatternsPath = path.join(__dirname, 'confirmed-patterns.json');

function _nowMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function _addMonths(yyyymm, n) {
  const [y, m] = yyyymm.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function _monthDiff(from, to) {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

async function loadConfirmedPatterns() {
  try { return JSON.parse(await fs.readFile(confirmedPatternsPath, 'utf-8')); }
  catch { return {}; }
}

function generatePredictions(allTxns, confirmed = {}) {
  const now     = _nowMonth();
  const horizon = _addMonths(now, 2);
  // Key includes rounded amount so multiple same-description transactions with different
  // amounts (e.g. 6 הפניקס policies) are tracked independently.
  const realSet = new Set(allTxns.map(t => `${t.month}|${t.description}|${Math.round(t.chargedAmount)}`));

  const predictions = [];
  const patterns    = [];
  const seenDescs   = new Set();

  // Push a prediction only if that exact (month, description, amount) isn't already real.
  // Adds to realSet afterwards to prevent duplicate predictions for the same slot.
  const pushPred = (t, predMonth, extra = {}) => {
    if (predMonth < now || predMonth > horizon) return;
    const key = `${predMonth}|${t.description}|${Math.round(t.chargedAmount)}`;
    if (realSet.has(key)) return;
    realSet.add(key);
    predictions.push({
      date: `${predMonth}-15T12:00:00.000Z`,
      description: t.description,
      chargedAmount: t.chargedAmount,
      originalAmount: t.originalAmount || t.chargedAmount,
      originalCurrency: t.originalCurrency || 'ILS',
      category: t.category,
      company: t.company,
      card: t.card,
      month: predMonth,
      predicted: true,
      ...extra,
    });
  };

  // ── 1. Installment projections ────────────────────────────────────────────
  // Key: description + per-instalment amount — keeps highest instalment number seen
  const installMap = new Map();
  for (const t of allTxns) {
    if (!t.installments || t.installments.total <= 1) continue;
    const key  = `${t.description}|${Math.round(t.chargedAmount)}`;
    const prev = installMap.get(key);
    if (!prev || t.installments.number > prev.installments.number) installMap.set(key, t);
  }
  for (const [, latest] of installMap) {
    const remaining = latest.installments.total - latest.installments.number;
    if (remaining <= 0) continue;
    seenDescs.add(latest.description);
    patterns.push({
      type: 'installment', description: latest.description,
      amount: latest.chargedAmount, current: latest.installments.number,
      total: latest.installments.total, remaining, category: latest.category,
      confirmed: !!confirmed[latest.description],
    });
    for (let i = 1; i <= Math.min(remaining, 2); i++)
      pushPred(latest, _addMonths(latest.month, i), {
        predictionType: 'installment',
        installments: { number: latest.installments.number + i, total: latest.installments.total },
      });
  }

  // ── 2. Recurring detection — grouped by DESCRIPTION ONLY ─────────────────
  // Amount-agnostic: insurance/utilities drift in price but are still recurring.
  // Uses most-recent transaction amount for the prediction.
  const byDesc = {};
  for (const t of allTxns) {
    if (t.installments && t.installments.total > 1) continue;
    if (!byDesc[t.description]) byDesc[t.description] = { months: new Set() };
    byDesc[t.description].months.add(t.month);
  }

  for (const [desc, { months: mSet }] of Object.entries(byDesc)) {
    if (seenDescs.has(desc)) continue; // already covered by installments
    const months = [...mSet].sort();
    if (months.length < 3) continue;

    const last3       = months.slice(-3);
    const isMonthly   = _addMonths(last3[0], 1) === last3[1] && _addMonths(last3[1], 1) === last3[2];
    const isBiMonthly = !isMonthly &&
      _addMonths(last3[0], 2) === last3[1] && _addMonths(last3[1], 2) === last3[2];

    if (!isMonthly && !isBiMonthly) continue;

    const interval    = isBiMonthly ? 2 : 1;
    const latestMonth = months[months.length - 1];
    if (_monthDiff(latestMonth, now) > interval + 1) continue; // pattern went stale

    // All individual lines in the latest month — each gets its own prediction.
    // This handles merchants with multiple products (e.g. 6 הפניקס policies).
    const latestTxns = allTxns.filter(t =>
      t.description === desc && t.month === latestMonth &&
      !(t.installments && t.installments.total > 1)
    );
    if (!latestTxns.length) continue;

    const type        = isBiMonthly ? 'bimonthly' : 'recurring';
    const totalAmount = latestTxns.reduce((s, t) => s + t.chargedAmount, 0);
    seenDescs.add(desc);
    patterns.push({
      type, description: desc,
      amount: totalAmount,        // total monthly outgoing for this merchant
      count: latestTxns.length,   // number of separate lines per month
      occurrences: months.length, lastSeen: latestMonth,
      category: latestTxns[0].category,
      confirmed: !!confirmed[desc],
    });

    for (const txn of latestTxns) {
      for (let i = 1, added = 0; added < Math.ceil(2 / interval); i++) {
        const predMonth = _addMonths(latestMonth, interval * i);
        if (predMonth > horizon) break;
        pushPred(txn, predMonth, { predictionType: type });
        added++;
      }
    }
  }

  // ── 3. Confirmed patterns not caught by algorithm ─────────────────────────
  for (const [desc, cp] of Object.entries(confirmed)) {
    if (seenDescs.has(desc)) continue;
    const interval    = cp.type === 'bimonthly' ? 2 : 1;
    const latestMonth = [...new Set(allTxns.filter(t => t.description === desc).map(t => t.month))].sort().pop();
    if (!latestMonth) continue;
    const latestTxns  = allTxns.filter(t => t.description === desc && t.month === latestMonth);
    const totalAmount = latestTxns.reduce((s, t) => s + t.chargedAmount, 0);
    seenDescs.add(desc);
    patterns.push({
      type: cp.type, description: desc,
      amount: totalAmount, count: latestTxns.length,
      occurrences: allTxns.filter(t => t.description === desc).length,
      lastSeen: latestMonth, category: cp.category || latestTxns[0]?.category,
      confirmed: true,
    });
    for (const txn of latestTxns) {
      for (let i = 1, added = 0; added < Math.ceil(2 / interval); i++) {
        const predMonth = _addMonths(latestMonth, interval * i);
        if (predMonth > horizon) break;
        pushPred(txn, predMonth, { predictionType: cp.type });
        added++;
      }
    }
  }

  return { predictions, patterns };
}

app.get('/api/predictions', async (_req, res) => {
  const overrides  = await loadOverrides();
  const txns       = await loadAllTransactions(overrides);
  const confirmed  = await loadConfirmedPatterns();
  res.json(generatePredictions(txns, confirmed));
});

// Save confirmed recurring patterns
app.post('/api/confirm-patterns', async (req, res) => {
  const { confirmed } = req.body; // [{description, type, category}]
  if (!Array.isArray(confirmed) || !confirmed.length)
    return res.status(400).json({ error: 'confirmed array required' });
  const existing = await loadConfirmedPatterns();
  for (const { description, type, category } of confirmed) {
    if (typeof description === 'string')
      existing[description] = { type: type || 'recurring', category: category || '' };
  }
  await fs.writeFile(confirmedPatternsPath, JSON.stringify(existing, null, 2), 'utf-8');
  res.json({ saved: confirmed.length });
});

// ── Scraper process management ────────────────────────────────────────────────

let scrapeJob = null; // { proc, lines[], listeners[], done, exitCode }

function _broadcastLine(line) {
  if (!scrapeJob) return;
  scrapeJob.lines.push(line);
  for (const fn of [...scrapeJob.listeners]) fn('log', line);
}

function _broadcastFinish(exitCode) {
  if (!scrapeJob) return;
  scrapeJob.done     = true;
  scrapeJob.exitCode = exitCode;
  const event = exitCode === 0 ? 'done' : 'fail';
  for (const fn of [...scrapeJob.listeners]) fn(event, { exitCode });
  scrapeJob.listeners = [];
}

// POST /api/scrape  { months: 1|12 }
app.post('/api/scrape', (req, res) => {
  // If process actually exited but close event hasn't fired yet, treat as done
  if (scrapeJob && !scrapeJob.done && scrapeJob.proc.exitCode !== null)
    scrapeJob.done = true;

  if (scrapeJob && !scrapeJob.done)
    return res.status(409).json({ error: 'סריקה כבר פעילה' });

  const months = Math.max(0, Math.min(24, parseInt(req.body?.months) ?? 1));

  const proc = spawn(process.execPath, ['report.js', String(months)], {
    cwd: __dirname,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  scrapeJob = { proc, lines: [], listeners: [], done: false, exitCode: null };

  const absorb = stream => stream.on('data', chunk =>
    chunk.toString().split('\n').forEach(l => { if (l.trim()) _broadcastLine(l); })
  );
  absorb(proc.stdout);
  absorb(proc.stderr);
  proc.on('close', code => _broadcastFinish(code ?? 1));

  res.json({ started: true, months });
});

// GET /api/scrape/stream  — Server-Sent Events
app.get('/api/scrape/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event, data) => {
    try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {}
  };

  if (!scrapeJob) { send('idle', {}); return res.end(); }

  // Replay buffered lines for late-connecting clients
  for (const line of scrapeJob.lines) send('log', line);

  if (scrapeJob.done) {
    send(scrapeJob.exitCode === 0 ? 'done' : 'fail', { exitCode: scrapeJob.exitCode });
    return res.end();
  }

  function listener(event, data) {
    send(event, data);
    if (event === 'done' || event === 'fail') res.end();
  }
  scrapeJob.listeners.push(listener);
  req.on('close', () => {
    if (scrapeJob) scrapeJob.listeners = scrapeJob.listeners.filter(l => l !== listener);
  });
});

// DELETE /api/scrape  — cancel running job
app.delete('/api/scrape', (req, res) => {
  if (!scrapeJob || scrapeJob.done)
    return res.status(404).json({ error: 'אין סריקה פעילה' });
  try {
    scrapeJob.proc.kill();
    _broadcastLine('[cancelled] הסריקה בוטלה');
    res.json({ cancelled: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Ensure user-data files exist on startup so git-clones work out of the box
(async () => {
  for (const [p, init] of [
    [overridesPath,          '{}'],
    [confirmedPatternsPath,  '{}'],
  ]) {
    try { await fs.access(p); }
    catch { await fs.writeFile(p, init, 'utf-8'); }
  }
})();

app.listen(PORT, () => {
  console.log(`\n  Dashboard → http://localhost:${PORT}\n`);
});

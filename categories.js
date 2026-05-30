import { createRequire } from 'module';
const _require = createRequire(import.meta.url);
const config = _require('./categories.json');

// Compile plain-string keyword arrays from JSON config into RegExp objects at startup
export const CATEGORIES = Object.fromEntries(
  Object.entries(config.rules).map(([cat, keywords]) => [
    cat,
    [new RegExp(keywords.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i')],
  ])
);

export const CATEGORY_COLORS = {
  'סופר / מזון':       '#22c55e',
  'מזון ומשקאות':      '#22c55e',
  'דלק':               '#f97316',
  'מסעדות ובתי קפה':  '#a1860a',
  'בילויים ופנאי':     '#3b82f6',
  'רפואה ובריאות':     '#3bf67d',
  'ביגוד והנעלה':      '#ec4899',
  'חינוך':             '#14b8a6',
  'תחבורה':            '#eab308',
  'רכב ותחבורה':      '#eab308',
  'בריאות ורפואה':    '#3bf67d',
  'קניות אונליין':     '#6366f1',
  'חשבונות ושירותים': '#64748b',
  'טיפוח ויופי':       '#f43f5e',
  'ריהוט ובית':        '#b45309',
  'טיסות ותיירות':     '#06104b',
  'פיננסים':           '#ec4899',
  'ביטוח ופיננסים':   '#2b0311',
  'עירייה וממשלה':    '#481f01',
  'אחר':               '#d1d5db',
};

// Aliases loaded from categories.json — maps any variant name to its canonical
const ALIASES = config.aliases ?? {};
const normalize = cat => ALIASES[cat] ?? cat;

// overrides: optional {description → category} map (loaded from overrides.json)
export function resolveCategory(t, overrides = {}) {
  const desc = (t.description ?? '').trim();
  // 1. Manual overrides (exact match) take top priority
  if (overrides[desc]) return overrides[desc];
  // 2. Keyword rules from categories.json
  for (const [cat, patterns] of Object.entries(CATEGORIES)) {
    if (patterns.some(p => p.test(desc))) return normalize(cat);
  }
  // 3. Bank-supplied category as fallback
  const bankCat = t.category?.trim();
  if (bankCat) return normalize(bankCat);
  return 'אחר';
}

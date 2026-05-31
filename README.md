# MonthlyReport 💳

Personal finance scraper and dashboard for Israeli credit cards (Visa Cal, Max, Isracard).  
Scrapes transactions, organises them by month/card, categorises spending, and serves a local Hebrew RTL dashboard with charts, filters, and spending predictions.

---

## Requirements

- **Node.js 18+**
- Puppeteer downloads Chromium automatically on first `npm install`

---

## Installation

```bash
# 1. Clone the repo
git clone <repo-url>
cd MonthlyReport

# 2. Install dependencies
npm install

# 3. Create your credentials file
cp .env.example .env
# then edit .env with your real credentials
```

---

## Credentials — `.env`

Create a `.env` file in the project root (gitignored). Only fill in the cards you actually use:

```env
# Visa Cal
CAL_USERNAME=your_id_or_email
CAL_PASSWORD=your_password

# Max (Leumi Card)
MAX_USERNAME=your_email
MAX_PASSWORD=your_password

# Isracard
ISRACARD_ID=your_id_number
ISRACARD_CARD6=last_6_digits_of_card
ISRACARD_PASSWORD=your_password

# OpenAI — optional, only needed for the AI category suggestions feature
# Get a key at https://platform.openai.com/api-keys
OPENAI_API_KEY=sk-...
```

---

## Usage

### Launch the dashboard

```bash
node app.js
# open http://localhost:3000
```

Or via npm:

```bash
npm run serve
```

### Scrape transactions (command line)

```bash
# Current month only (+ any future charges the bank already knows about)
node report.js 0

# Last 1 month (default)
node report.js

# Last N months
node report.js 12
```

Output files are written to `reports/{company}/{YYYY-MM}/`:
- `raw-{card}.json` — raw transaction data
- `report-{card}.md` — human-readable markdown summary

Scraping **overwrites** existing files for the same month — you always get the latest data.

---

## Dashboard features

### Filters

- **Company** — filter by card issuer
- **Month / range** — individual months, last 3/6/12 months, or range shortcuts
- **Future months** — months where the billing hasn't happened yet are labelled **(עתידי)** in the dropdown
- **Card number**, **Category**, **Free-text search**

### Transaction table

- Installment transactions show a **`2/12`** badge (current payment / total)
- Hover the description to see the full bank memo (e.g. "2 מתוך 12 - סכום העסקה ₪2,144")
- Predicted transactions (see below) appear in purple with a 🔮 indicator

---

## Scraping from the dashboard

Click **⚡ משיכת נתונים** in the header to open the scraper modal — no terminal needed.

| Option | What it does |
|---|---|
| **החודש הנוכחי** | Fetches from the start of last month (catches late-posted transactions) |
| **12 חודשים אחרונים** | Full 12-month history |
| **2 חודשים קדימה** | Fetches current month only; future charges the bank has already approved are returned automatically |

The log pane streams output in real time, colour-coded:
- 🟢 Green — success lines
- 🔴 Red — errors / failures
- 🟡 Yellow — warnings / retries

**✕ בטל** cancels the running scrape. Data already written to `reports/` is kept.  
When the scrape completes, the dashboard reloads and charts update automatically.

All scrapers run **headless** (no visible browser window).

---

## Payment predictions — 🔮 תחזית

Click **🔮 תחזית** in the header to activate predictions. The button fetches `/api/predictions` on first click (no background computation).

### What gets predicted

**Installments (תשלומים)** — detected automatically from `installments.number / total` fields.  
Each remaining payment is projected into the next 2 months.

**Recurring monthly charges** — any merchant that appears with the same description in 3+ consecutive months is predicted to recur. Amount can vary (insurance premiums, utilities with interest) — the most recent amount is used.

**Bi-monthly charges (דו-חודשי)** — same logic, but for merchants appearing every 2 months.

De-duplication: if the bank has already returned a future transaction for a given month, no duplicate prediction is added.

### Confirming patterns

The **תבניות חיוב שזוהו** panel (shown when predictions are active) has three sections:

| Section | Description |
|---|---|
| **✅ תבניות מאושרות** | Patterns you have confirmed — shown with monthly/bi-monthly badge and total monthly cost |
| **תשלומים (אוטומטי)** | Installment series — auto-detected, no confirmation needed |
| **תבניות שזוהו — לאישור** | Newly detected recurring patterns — check the ones you want to keep and click **✅ אשר נבחרים** |

Confirmed patterns are saved to **`confirmed-patterns.json`** (gitignored) and persist across restarts. They continue to generate predictions even if the algorithm would miss them (e.g. fewer than 3 months of history).

### Summary cards

Two stat cards at the top of the panel:

- **הוצאות חוזרות (חודשי משוקלל)** — effective monthly outgoing: recurring × 1 + bi-monthly × 0.5 + installments × 1
- **תשלומים — סה"כ נותר** — total remaining across all active installment series, plus next-month cost

---

## AI category suggestions — 🔍 לא ידועות

The header button **🔍 לא ידועות (N)** shows how many transactions are still categorised as "אחר" (Other).

Click it → a modal lists all unique uncategorised descriptions → click **✨ הצע עם OpenAI** to send them all in one batch to `gpt-4o-mini` → review suggestions with dropdowns → **✅ שמור נבחרים** saves to `overrides.json`.

Requires `OPENAI_API_KEY` in `.env`. If missing, the button shows a Hebrew error when clicked.

### `overrides.json` — manual category mappings

Approved suggestions (and any manual edits) are stored in `overrides.json`:

```json
{
  "שוורמה אבו-חסן": "מסעדות ובתי קפה",
  "עמלת העברה":      "פיננסים"
}
```

- Overrides are checked **before** keyword rules — highest priority
- Hot-reloaded on every `/api/transactions` request — no restart needed
- Edit manually to fix or remove a mapping
- Matches the **exact** description string (unlike keyword rules which match substrings)

---

## Categories — `categories.json`

All category configuration lives in **`categories.json`**. Two sections:

### `rules` — keyword matching

```json
{
  "rules": {
    "מסעדות ובתי קפה": ["קפה", "cafe", "coffee", "רולדין"],
    "רכב ותחבורה":     ["גט", "gett", "uber", "חניה", "parking"]
  }
}
```

Any transaction whose description contains a keyword (case-insensitive) is assigned that category. To add a merchant, append its name to the array. To add a new category, add a new key.

After editing, add the new category's colour in `categories.js` under `CATEGORY_COLORS`.

### `aliases` — bank category normalisation

Banks return their own category names (e.g. `"מסעדות, קפה וברים"`). Aliases map these to your canonical names:

```json
{
  "aliases": {
    "מסעדות, קפה וברים": "מסעדות ובתי קפה",
    "תחבורה ורכבים":      "רכב ותחבורה",
    "פנאי ובילוי":        "בילויים ופנאי"
  }
}
```

Add a self-mapping for every canonical name (`"רכב ותחבורה": "רכב ותחבורה"`) so it survives normalisation.

After editing `categories.json`, **restart the server** (`Ctrl+C` → `node app.js`). No re-scraping needed.

---

## Enabling / disabling card sources

Edit the `sources` array in `report.js`:

```js
const sources = [
  { companyId: CompanyTypes.visaCal, credentials: { ... } },
  // { companyId: CompanyTypes.max, credentials: { ... } },  ← skip
  { companyId: CompanyTypes.isracard, credentials: { ... } },
];
```

---

## Docker

Docker bundles Node.js + Chromium — no local install needed except Docker itself.

```bash
# Copy and fill in credentials first
cp .env.example .env

# Start the dashboard on http://localhost:3000
docker compose up -d dashboard

# Scrape (runs once then exits)
docker compose run --rm scraper

# Scrape last 12 months
docker compose run --rm scraper node report.js 12
```

`reports/` is mounted from the host — data persists across container restarts and is shared between dashboard and scraper containers.

---

## Project structure

```
MonthlyReport/
├── app.js                   # Express server — API + static serving, port 3000
├── report.js                # Scraper — fetches from bank APIs, writes reports/
├── categories.js            # Category logic — compiles JSON rules into RegExp, resolves overrides
├── categories.json          # ← EDIT THIS — keyword rules and bank aliases
├── overrides.json           # Manual description → category mappings (gitignored, auto-created)
├── confirmed-patterns.json  # User-confirmed recurring billing patterns (gitignored, auto-created)
├── public/
│   └── index.html           # Dashboard SPA (Chart.js + Tailwind, no build step)
├── reports/                 # Scraped data (gitignored)
│   └── {company}/
│       └── {YYYY-MM}/
│           ├── raw-{card}.json
│           └── report-{card}.md
├── .env                     # Your credentials (gitignored)
├── .env.example             # Template
├── Dockerfile
├── docker-compose.yml
└── package.json
```

`overrides.json` and `confirmed-patterns.json` are created automatically on first server start if they don't exist.

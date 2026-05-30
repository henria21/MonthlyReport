# MonthlyReport 💳

Personal finance scraper and dashboard for Israeli credit cards (Visa Cal, Max, Isracard).  
Scrapes transactions, organises them by month/card, categorises spending, and serves a local Hebrew RTL dashboard with charts and filters.

---

## Requirements

- **Node.js 18+**
- A Chromium-compatible browser (Puppeteer downloads one automatically on first install)

---

## Installation

```bash
# 1. Clone the repo
git clone <repo-url>
cd MonthlyReport

# 2. Install dependencies
npm install

# 3. Create your credentials file (see section below)
cp .env.example .env
# then edit .env with your real credentials
```

---

## Credentials — `.env`

Create a `.env` file in the project root (it is gitignored).  
Only fill in the cards you actually use:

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
```

---

## Usage

### Scrape transactions

```bash
# Scrape the last 1 month (default)
node report.js

# Scrape the last N months
node report.js 12
```

Output files are written to `reports/{company}/{YYYY-MM}/`:
- `raw-{card}.json` — raw transaction data
- `report-{card}.md` — human-readable markdown summary

### Launch the dashboard

```bash
node server.js
# then open http://localhost:3000
```

The dashboard auto-reads all files under `reports/` and shows:
- Spending totals (net of refunds)
- Category donut chart
- Monthly bar chart
- Top merchants
- Filterable transaction table (by company, month/range, card, category, search)

---

## Docker

Docker bundles Node.js + Chromium so you don't need to install anything locally except Docker.

### Build & start the dashboard

```bash
# Copy and fill in credentials first
cp .env.example .env
# edit .env …

# Build the image and start the dashboard on http://localhost:3000
docker compose up -d dashboard
```

### Run the scraper

The scraper runs as a one-off container that writes to the shared `reports/` folder and then exits:

```bash
# Scrape the last 1 month
docker compose run --rm scraper

# Scrape the last 12 months
docker compose run --rm scraper node report.js 12
```

The `reports/` directory is mounted from the host, so data persists across container restarts and is readable by both the scraper and the dashboard containers.

### Notes for Docker

- The browser runs **headless** inside Docker (no visible window).  
  Bot-detection-sensitive scrapers (Visa Cal, Max) may be more likely to hit WAF blocks without a visible browser — run those locally if you see 429 errors.
- Isracard already uses headless mode and is unaffected.

---

## Enabling / disabling card sources

Edit the `sources` array in `report.js` — comment out the cards you don't want to scrape:

```js
const sources = [
  { companyId: CompanyTypes.visaCal, credentials: { ... } },
  // { companyId: CompanyTypes.max, credentials: { ... } },   ← commented out = skipped
  { companyId: CompanyTypes.isracard, credentials: { ... } },
];
```

---

## Categories — `categories.json`

All category configuration lives in **`categories.json`**. There are two sections:

### `rules` — keyword matching

Each category has an array of keywords. Any transaction whose description contains one of the keywords (case-insensitive) is assigned that category.

```json
{
  "rules": {
    "מסעדות ובתי קפה": [
      "קפה", "cafe", "coffee", "restaurant", "רולדין", "סביח"
    ],
    "תחבורה": [
      "גט", "gett", "uber", "חניה", "parking"
    ]
  }
}
```

**To add a merchant to a category** — just append its name (or a distinctive part of it) to the array:

```json
"מסעדות ובתי קפה": [
  "קפה", "cafe", "coffee", "restaurant", "רולדין", "סביח",
  "השף הסודי"
]
```

**To add a new category** — add a new key with its keywords:

```json
"חיות מחמד": [
  "pet", "ksp", "קל קן", "ספיר וטרינר"
]
```

Then add its color in `categories.js` under `CATEGORY_COLORS` and in `public/index.html`.

---

### `aliases` — bank category normalisation

Banks return their own category names per transaction (e.g. `"מסעדות, קפה וברים"`).  
Aliases map these bank names (and any other variants) to your canonical category name.

```json
{
  "aliases": {
    "מסעדות, קפה וברים": "מסעדות ובתי קפה",
    "מזון מהיר":          "מסעדות ובתי קפה",
    "תחבורה ורכבים":      "רכב ותחבורה",
    "פנאי ובילוי":        "בילויים ופנאי"
  }
}
```

**Rules for aliases:**
- The **key** is the name coming from the bank (or any variant you want to merge).
- The **value** is the canonical name you want to display.
- Add a self-mapping for every canonical name so it survives the normalisation step:
  ```json
  "רכב ותחבורה": "רכב ותחבורה"
  ```
- Aliases apply to **both** keyword-matched categories and bank-provided categories — no need to duplicate entries.

After editing `categories.json`, **restart the server** (`Ctrl+C` → `node server.js`) for changes to take effect. No re-scraping needed.

---

## Project structure

```
MonthlyReport/
├── report.js            # Scraper — runs against bank APIs, writes reports/
├── server.js            # Express server — serves the dashboard on port 3000
├── categories.js        # Category logic — compiles JSON config into RegExp, normalises names
├── categories.json      # ← EDIT THIS — keyword rules and bank aliases
├── public/
│   └── index.html       # Dashboard SPA (Chart.js + Tailwind, no build step)
├── reports/             # Generated output (gitignored)
│   └── {company}/
│       └── {YYYY-MM}/
│           ├── raw-{card}.json
│           └── report-{card}.md
├── .env                 # Your credentials (gitignored)
├── .env.example         # Template — copy to .env and fill in
└── package.json
```

# MonthlyReport 💳

---

**דוח הוצאות חודשי** — כלי אישי לניטור הוצאות כרטיסי אשראי ישראליים.
מושך נתוני עסקאות מויזה כאל, מקס וישראכרט, מסווג אוטומטית לפי קטגוריות בסיוע **AI (GPT-4o-mini)**, ומציג לוח בקרה מקומי בעברית עם גרפים, סינונים ותחזיות תשלומים עתידיים.
**רץ לחלוטין על המחשב שלך** — פרטי הכניסה לכרטיסי האשראי לעולם אינם נחשפים לרשת.
הקוד פתוח לשימוש אישי — קחו, שנו, והתאימו לצרכים שלכם. רעיונות לשיפורים? פתחו Issue או PR.

---

Personal finance scraper and local dashboard for Israeli credit cards (Visa Cal, Max, Isracard).  
Pulls transaction data, uses **AI (GPT-4o-mini)** to auto-categorise transactions, detects recurring billing patterns, and serves a Hebrew RTL dashboard with charts, filters, instalment tracking, and upcoming-payment predictions.  
**Runs entirely on your own machine** — your bank credentials and financial data are never exposed to the web.  
Free to use and adapt for your own needs — pull requests and feature suggestions are welcome.

![Dashboard preview](docs/MonthlyReport.png)

---

## אבטחה ופרטיות / Security & Privacy

<div dir="rtl">

**עברית**
1. **פרטי התחברות** — כדי למשוך נתוני עסקאות נדרשים פרטי כניסה עם סיסמה קבועה לאתרי חברות האשראי (כאל, מקס, ישראכרט). אלו אותם פרטים שבהם משתמשים באתר חברת האשראי.
2. **חיבור חד-פעמי** — כל לחיצה על "משיכת נתונים" פותחת חיבור חדש לחברת האשראי, מושכת את הנתונים, ומתנתקת מיד לאחר מכן. אין חיבור רקע קבוע.
3. **פרטיות כרטיס** — בשום שלב לא נשמרים ולא מוצגים מספרי כרטיסי אשראי מלאים. המידע הנמשך מחברות האשראי כולל אך ורק רשימת עסקאות שבוצעו (תאריך, סכום, שם בית עסק) — לא פרטי כרטיס.

</div>

> **English**
> 1. **Login credentials required** — scraping requires the same username and fixed password you use to log in to each credit company's website (Cal, Max, Isracard). No special API keys or tokens are needed.
> 2. **One-time connection** — each "Pull data" click opens a fresh session with the credit provider, fetches the transaction list, and immediately disconnects. There is no persistent background connection.
> 3. **Card privacy** — full card numbers are never stored or displayed. The only data pulled from the credit companies is the transaction list (date, amount, merchant name) — no card details.

---

## Quick Start

```bash
# 1. Clone & install
git clone <repo-url> && cd MonthlyReport
npm install

# 2. Create credentials file
cp .env.example .env
# fill in your bank credentials (see Credentials below)

# 3. Start the dashboard
npm run serve
# open http://localhost:3000

# 4. Scrape transactions (or use the ⚡ button in the dashboard)
node report.js        # last month
node report.js 12     # last 12 months
```

---

## Credentials — `.env`

Copy `.env.example` to `.env` (gitignored) and fill in the cards you use:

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

# OpenAI — optional, for AI category suggestions
OPENAI_API_KEY=sk-...
```

---

## Dashboard

Open `http://localhost:3000` after starting `node app.js`.

### Header buttons

| Button | What it does |
|---|---|
| **⚡ משיכת נתונים** | Scrape from the browser — streams live log output. Options: current month, 12 months, 2 months ahead |
| **🔮 תחזית** | Predict upcoming payments — installments, monthly/bi-monthly recurring charges |
| **🔍 לא ידועות** | AI-powered category suggestions for uncategorised transactions (requires `OPENAI_API_KEY`) |

### Filters

- Company, card number, category, free-text search
- Month ranges: last 3 / 6 / 12 months
- Future months are labelled **(עתידי)** — current month onwards, since billing happens the following month

### Transaction table

- **Installments**: `2/12` badge on instalment transactions; hover for full bank memo
- **Predictions**: shown in purple with 🔮 — de-duplicated against real scraper data
- **Payment tags**: a provider that bills several separate recurring charges under one description (e.g. an insurer charging multiple policies every month) is split automatically into `description-1`, `description-2`, … ranked cheapest → most expensive. Click the **✏️** next to a tagged row to give the tag a meaningful name (e.g. `חברת ביטוח-ביטוח רכב`). See [docs/payment-tags.md](docs/payment-tags.md)
- Refunds shown in green; expenses in red

### Scraping from the dashboard

The **⚡ משיכת נתונים** modal streams scraper output in real time (colour-coded green/yellow/red).  
A **✕ בטל** button cancels the process; partial data already written is kept.  
On completion the dashboard reloads automatically.

All scrapers run **headless** (no visible browser window).

---

## Scrape modes

```bash
node report.js 0     # current month only (+ future charges the bank already knows about)
node report.js       # last 1 month (default)
node report.js 12    # last 12 months
```

Scraping **overwrites** existing files for the same month — you always get the latest bank state.

---

## Enabling / disabling card sources

Edit the `sources` array in `report.js`:

```js
const sources = [
  { companyId: CompanyTypes.visaCal, credentials: { ... } },
  // { companyId: CompanyTypes.max, credentials: { ... } },  ← commented out = skipped
  { companyId: CompanyTypes.isracard, credentials: { ... } },
];
```

---

## Detailed documentation

| File | What it covers |
|---|---|
| [docs/configuration.md](docs/configuration.md) | How transactions get their category: keyword rules, bank-name aliases, manual overrides, and the AI suggestion tool |
| [docs/payment-tags.md](docs/payment-tags.md) | Telling apart multiple recurring charges billed under one description: auto-tagging rules, renaming tags, limitations |
| [docs/predictions.md](docs/predictions.md) | The 🔮 prediction engine: instalment projections, recurring/bi-monthly detection, confirming patterns |
| [docs/docker.md](docs/docker.md) | Running the dashboard and scraper in Docker: setup, commands, security details |

---

## Project structure

```
MonthlyReport/
├── app.js                   # Express server — API + static, port 3000
├── report.js                # Scraper — fetches from bank APIs, writes reports/
├── categories.js            # Category logic (rules → RegExp, alias normalisation, overrides)
├── categories.json          # ← EDIT THIS — keyword rules and aliases
├── overrides.json           # Manual description → category mappings (gitignored, auto-created)
├── confirmed-patterns.json  # Confirmed recurring billing patterns (gitignored, auto-created)
├── payment-tags.json        # Custom names for auto payment tags (gitignored, auto-created)
├── public/
│   └── index.html           # Dashboard SPA (Chart.js + Tailwind, no build step)
├── reports/                 # Scraped data — gitignored
│   └── {company}/
│       └── {YYYY-MM}/
│           ├── raw-{card}.json
│           └── report-{card}.md
├── docs/
│   ├── configuration.md     # Categories, aliases, overrides, AI suggestions
│   ├── payment-tags.md      # Auto-tagging of multi-charge recurring providers
│   ├── predictions.md       # Prediction engine & confirmed patterns
│   └── docker.md            # Docker setup
├── .env                     # Credentials — gitignored
├── .env.example             # Template
├── Dockerfile
├── docker-compose.yml
└── package.json
```

`overrides.json`, `confirmed-patterns.json` and `payment-tags.json` are created automatically on first server start.

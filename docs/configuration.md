# Configuration — categories

How transactions get their category, and how to correct the mapping. For telling apart multiple recurring charges that share one description, see [payment-tags.md](payment-tags.md).

- [Categories — keyword rules](#categories--keyword-rules)
- [Aliases — bank name normalisation](#aliases--bank-name-normalisation)
- [Overrides — manual mappings](#overrides--manual-mappings)
- [AI category suggestions](#ai-category-suggestions)

---

## Categories — keyword rules

All category configuration lives in **`categories.json`** at the project root.

Each category has an array of keywords. Any transaction whose description contains one of the keywords (case-insensitive substring match) is assigned that category.

```json
{
  "rules": {
    "מסעדות ובתי קפה": ["קפה", "cafe", "coffee", "restaurant", "רולדין", "סביח"],
    "רכב ותחבורה":     ["גט", "gett", "uber", "חניה", "parking"],
    "מזון ומשקאות":    ["שופרסל", "רמי לוי", "מגה", "shufersal"]
  }
}
```

### Adding a merchant to an existing category

Append its name (or any distinctive substring) to the keyword array:

```json
"מסעדות ובתי קפה": [
  "קפה", "cafe", "coffee", "restaurant", "רולדין",
  "השף הסודי"
]
```

### Adding a new category

Add a new key with its keywords, then add its colour in `categories.js` under `CATEGORY_COLORS`:

```json
"חיות מחמד": ["pet", "ksp", "קל קן", "ספיר וטרינר"]
```

```js
// categories.js
CATEGORY_COLORS = {
  ...
  'חיות מחמד': '#f59e0b',
};
```

### Category resolution order

1. **`overrides.json`** — exact description match (highest priority)
2. **`categories.json` rules** — keyword match
3. **Bank-supplied category** — fallback from the transaction data
4. **"אחר"** — if nothing matched

After editing `categories.json`, **restart the server** (`Ctrl+C` → `node app.js`). No re-scraping needed.

---

## Aliases — bank name normalisation

Banks return their own category names per transaction (e.g. `"מסעדות, קפה וברים"`). Aliases map these to your canonical category names so the dashboard stays consistent.

```json
{
  "aliases": {
    "מסעדות, קפה וברים": "מסעדות ובתי קפה",
    "מזון מהיר":          "מסעדות ובתי קפה",
    "תחבורה ורכבים":      "רכב ותחבורה",
    "פנאי ובילוי":        "בילויים ופנאי",
    "סופר / מזון":        "מזון ומשקאות"
  }
}
```

**Rules:**
- The **key** is the name the bank sends (or any variant you want to merge).
- The **value** is the canonical display name.
- Add a **self-mapping** for every canonical name so it survives the normalisation step:
  ```json
  "רכב ותחבורה": "רכב ותחבורה"
  ```
- Aliases apply to both keyword-matched and bank-provided categories — no duplication needed.

---

## Overrides — manual mappings

`overrides.json` stores **exact description → category** mappings. It is gitignored and auto-created on first server start.

```json
{
  "שוורמה אבו-חסן": "מסעדות ובתי קפה",
  "עמלת העברה":      "פיננסים",
  "OPENAI":          "קניות אונליין"
}
```

**Behaviour:**
- Checked before keyword rules — highest priority.
- Hot-reloaded on every `/api/transactions` call — no restart needed after editing.
- Matches the **exact** description string (unlike keyword rules which match substrings).
- Edit manually to fix or remove a mapping.

The easiest way to populate `overrides.json` is via the **🔍 לא ידועות** AI suggestions tool (see below), but you can also edit the file directly.

---

## AI category suggestions

The **🔍 לא ידועות (N)** button in the dashboard header shows how many transactions are still in the "אחר" category. Requires `OPENAI_API_KEY` in `.env`.

```env
# .env
OPENAI_API_KEY=sk-...
```

### How to use

1. Click **🔍 לא ידועות** — a modal lists all unique uncategorised descriptions with occurrence counts.
2. Click **✨ הצע עם OpenAI** — all descriptions are sent in one batch to `gpt-4o-mini` using your category list as the allowed values.
3. Review the suggestions:
   - Rows where the AI fell back to "אחר" are highlighted **yellow** and pre-unchecked.
   - Each row has a dropdown to override the suggestion before saving.
   - **בחר הכל** selects/deselects all.
4. Click **✅ שמור נבחרים** — approved mappings are written to `overrides.json`.
5. The dashboard reloads and the badge count drops.

Only your known categories are sent to OpenAI — the model cannot invent new ones.  
If the key is missing the button still appears but shows a Hebrew error when clicked.

---

**Related:** payment tags (splitting multiple recurring charges that share one description) are documented separately in [payment-tags.md](payment-tags.md). Categories and tags are independent — categories are always resolved from the original description, so one category override covers all of a provider's tagged charges.

# Payment Predictions

How the 🔮 button projects upcoming payments — instalments, monthly and bi-monthly recurring charges — from your transaction history.

- [Overview](#overview)
- [What gets predicted](#what-gets-predicted)
- [Activating predictions](#activating-predictions)
- [Confirming patterns](#confirming-patterns)
- [confirmed-patterns.json](#confirmed-patternsjson)
- [Summary cards](#summary-cards)

---

## Overview

The prediction engine analyses your scraped transaction history to project upcoming payments. Predictions appear in the main transaction table (purple, 🔮 badge) and are de-duplicated against real data already returned by your banks.

Predictions are computed **on demand** — click **🔮 תחזית** in the dashboard header. No background processing runs automatically.

---

## What gets predicted

### Installments (תשלומים)

Detected automatically from `installments.number / total` fields in the transaction data. Each remaining payment is projected into the next 2 months using the same per-instalment amount.

Example: a transaction with `installments: { number: 3, total: 12 }` generates predictions for months 4/12 and 5/12.

Installment transactions show a **`3/12`** badge in the table. Hover the description to see the full bank memo (e.g. "3 מתוך 12 - סכום העסקה ₪2,144").

### Monthly recurring charges

Any merchant that appears with the same description in **3+ consecutive months** is predicted to recur in the next 2 months. Amount variation is allowed — insurance premiums, utilities with interest, and other charges that drift slightly are still recognised. The most recent amount is used for the prediction.

If a merchant has **multiple products** with the same description (e.g. several insurance policies billed separately), the auto payment tags split them into `description-1`, `description-2`, … (see [payment-tags.md](payment-tags.md)), and each tagged series is detected, confirmed and predicted **independently**. A pattern that was confirmed before tagging existed is inherited automatically by all its tagged series.

### Bi-monthly charges (דו-חודשי)

Same logic as monthly, but the pattern requires 3+ occurrences each exactly 2 months apart. Predictions are generated for the next cycle.

### De-duplication

If the bank has already returned a transaction for a future month (e.g. Isracard sometimes pre-reports upcoming charges), no duplicate prediction is added for that same description + amount + month combination.

---

## Activating predictions

1. Click **🔮 תחזית** in the header.
2. First click fetches `/api/predictions` (spinner while computing) and activates the overlay.
3. The transaction table now shows predicted rows mixed in, purple-tinted with a 🔮 indicator.
4. The **תבניות חיוב שזוהו** panel appears below the transaction table.
5. Click **🙈 הסתר תחזית** to deactivate — predicted rows disappear and the panel is hidden.

The footer of the transaction table shows `"מציג X עסקאות + Y תחזיות"` when predictions are active.

---

## Confirming patterns

The **תבניות חיוב שזוהו** panel has three sections:

### ✅ תבניות מאושרות

Patterns you have previously confirmed. Shown with:
- A green background
- A type badge: **חודשי** (monthly) or **דו-חודשי** (bi-monthly)
- Occurrence count and number of lines per month (e.g. "5 חודשים · **6** שורות" for 6 policies)
- Approximate monthly total (`~₪ X`)

### תשלומים (אוטומטי)

Active instalment series — auto-detected from the data, no confirmation needed.  
Shows current/total payments and remaining count.

### תבניות שזוהו — לאישור

Newly detected recurring/bi-monthly patterns waiting for your approval. Check the ones you want to keep and click **✅ אשר נבחרים**.

**Why confirm?** Confirmed patterns are persisted in `confirmed-patterns.json` and will continue generating predictions even if the algorithm would miss them later (e.g. fewer than 3 months of data, or a month was skipped).

Unconfirmed patterns still generate predictions — confirmation is for persistence and clean summary display.

---

## confirmed-patterns.json

Stored at the project root, **gitignored**, auto-created on first server start.

```json
{
  "חברת ביטוח-ביטוח רכב": {
    "type": "recurring",
    "category": "ביטוח ופיננסים"
  },
  "עירייה - ארנונה": {
    "type": "bimonthly",
    "category": "חשבונות ושירותים"
  }
}
```

Keys are descriptions as they appear in the dashboard — for tagged charges that means the combined `description-tag` form (see [payment-tags.md](payment-tags.md)).

- **`type`**: `"recurring"` (monthly) or `"bimonthly"`
- **`category`**: used for display in the confirmed patterns section
- Edit manually to correct or remove a pattern
- Changes take effect on the next **🔮 תחזית** click (predictions are re-fetched)

---

## Summary cards

Two stat cards appear at the top of the predictions panel:

| Card | Formula |
|---|---|
| **הוצאות חוזרות (חודשי משוקלל)** | Confirmed recurring × 1 + bi-monthly × 0.5 + confirmed installments × 1 |
| **תשלומים — סה"כ נותר** | Sum of (remaining payments × amount) across all active installment series |

The sub-line under each card shows the breakdown (e.g. "5 חודשי · 3 דו-חודשי · 2 תשלומים") and next-month instalment cost.

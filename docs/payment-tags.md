# Payment Tags

- [The problem](#the-problem)
- [How auto-tagging works](#how-auto-tagging-works)
- [What qualifies for tagging](#what-qualifies-for-tagging)
- [Renaming tags](#renaming-tags)
- [payment-tags.json](#payment-tagsjson)
- [How tags interact with other features](#how-tags-interact-with-other-features)
- [Limitations](#limitations)

---

## The problem

Some providers bill **several separate recurring charges under a single description**. A typical example is an insurance company charging multiple policies every month:

```
חברת ביטוח   ‑254 ₪
חברת ביטוח   ‑380 ₪
חברת ביטוח   ‑645 ₪
```

Without tags these are indistinguishable in every view — you can't follow one policy's price over time, and the merchants chart lumps them into one bar.

## How auto-tagging works

The server detects such descriptions automatically and tags each charge by its **price rank within the month**: the cheapest charge gets tag `1`, the next `2`, and so on. Because each payment keeps its price rank as prices drift slowly upward (inflation), **tag N follows the same payment across months**.

Each tagged transaction carries three extra fields:

| Field | Example | Meaning |
|---|---|---|
| `tag` | `"2"` or `"ביטוח רכב"` | the display tag — auto number or your custom name |
| `autoTag` | `"2"` | the permanent rank number (renames are keyed to this) |
| `baseDescription` | `חברת ביטוח` | the original description |

The transaction's `description` is rewritten to **`<description>-<tag>`** (e.g. `חברת ביטוח-2`), and that combined description is what every view uses — the table, search, filters, charts and predictions all tell the charges apart with no extra logic.

## What qualifies for tagging

Tagging is deliberately conservative — it only fires on things that look like a bundle of **fixed recurring payments**:

1. **Recurring multi-charge** — at least 3 months contain 2+ charges of the description, and at least half of its months do. An occasional double purchase at the same shop doesn't qualify.
2. **Distinct amounts** — several identical amounts inside a month (e.g. three 8 ₪ coffees) are repeated purchases, not separate payments; rank tags would be meaningless, so this disqualifies.
3. **Stable prices** — rank-wise amounts must repeat month-over-month within ~10 %. Small drift is inflation; big jumps mean variable spending (fuel apps, money transfers), which stays untagged.

Refunds (positive amounts) and instalment lines are never tagged.

## Renaming tags

**From the dashboard (easiest):** every tagged row in the transaction table has a small **✏️** button next to the description. Click it, type a name, save — the name appears immediately in every view:

```
חברת ביטוח-2   →   חברת ביטוח-ביטוח רכב
```

- **↩ חזרה למספר** resets a renamed tag back to its number.
- Digit-only names are rejected (naming tag 1 "2" would collide with the real tag 2).

**Or edit [`payment-tags.json`](#payment-tagsjson) directly** — see below.

## payment-tags.json

Stored at the project root, **gitignored**, auto-created on first server start, hot-reloaded on every request (edit → refresh, no restart).

```json
{
  "חברת ביטוח": {
    "1": "ביטוח חיים",
    "2": "ביטוח רכב"
  }
}
```

- Outer key — the **original** description.
- Inner key — the **auto tag number** (price rank, `1` = cheapest). Renames stay keyed to the rank, so they survive further price drift.
- Value — the display name.
- Tags you don't rename stay numeric; renamed and numeric tags mix freely.

## How tags interact with other features

- **Categories & overrides** — categories are resolved from the *original* description before tagging, and the 🔍 review modal saves overrides under `baseDescription`. One override covers all of a provider's tagged charges.
- **Predictions** — each tagged series is detected, confirmed and predicted **independently** (see [predictions.md](predictions.md)). A pattern confirmed before tagging existed is inherited automatically by all of its tagged series.
- **Charts & filters** — nothing special: they use the rewritten description, so tagged series appear as separate merchants/rows automatically.

## Limitations

- **Rank shifts** — if a *cheaper* payment is added or one in the middle is cancelled, the ranks above it shift and tag numbers change meaning. Custom names are keyed to rank numbers, so review them after a provider adds/removes a charge. (A *more expensive* addition is safe — it takes the next free number.)
- **Partial months** — in a month where only one of the charges appears, it is ranked `1` regardless of which payment it actually is.
- **Mixed providers** — a description mixing a fixed standing order with a variable charge (e.g. a health fund billing a fixed fee plus varying pharmacy purchases) fails the stability check and stays untagged on purpose: a wrong tag is worse than none.

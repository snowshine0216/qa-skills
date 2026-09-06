# Prototype 12 — UX fixes (throwaway)

**Question:** How should the Manager page and Overlay clerk change so a manager can read customer ranking and calendar lead time, and a clerk can stamp 900+ tickets without reading each one?

**Not the product.** Open via `http://127.0.0.1:4321/` (see below). Synthetic names only. No ServiceNow ids.

**Locked (operator 2026-09-05):** variant **A**, with B’s chronological lead-time trend, C’s Volume / Fix lead time / Regression tabs on Calendar-shaped Defect Release, and **no Standing Defect Release section**. Implementation copies that page exactly.

## Run

```bash
python3 -m http.server 4321
```

from this directory, then:

| Page | URL |
|---|---|
| Manager A (**locked**) | http://127.0.0.1:4321/?variant=A |
| Manager B (calendar as one time series) | http://127.0.0.1:4321/?variant=B |
| Manager C (tabbed full-width charts) | http://127.0.0.1:4321/?variant=C |
| Overlay (same variant) | http://127.0.0.1:4321/overlay.html?variant=A |

Arrow keys and the bottom bar cycle A/B/C. Variant is kept when you jump Manager ↔ Overlay.

## Variants

| Key | Name | What is structurally different |
|---|---|---|
| **A** | Ticket 11 + trend + tabs (**locked**) | Light paper, Iowan/Avenir. Log customer ranking with `{Name}` labels. Calendar-shaped: **B’s chronological lead-time trend** always on, then **C’s tabs** (Volume / Fix lead time / Regression). **No Standing Defect Release.** |
| **B** | Calendar trend line | Dark foundry kept. Customer log ranking. Calendar lead time is **one chronological line**, not 29 paired range marks in a third of the page. |
| **C** | Tabbed stamp desk | Volume / Lead / Regression as **tabs** (one full-width chart). Overlay groups by customer by default and shows LLM rationale + a correction box. |

## What this prototype is asserting

1. Fonts change (A restores ticket 11; B/C are alternates).
2. Customer label is the text inside `{…}`, not the comma-split wreckage (`}`, `Inc. -`).
3. Customer bars use log scale (and full row width, not a 160px cap).
4. Calendar-shaped tabs switch **both** the chronological trend and the detail chart. Trend has Y/X axis values and labels; click a point for a tooltip. RCA mix counts open the bucket list. No Standing section.
5. Bucket list has a Summary column.
6. Overlay queue and work pane scroll independently. Latest Jira **status**, **summary**, and **customer** are on the ticket. Group-by-customer is a toggle (default on in C).
7. Every overlay field is prefilled from an LLM draft. Stamp is one click. Editing a field and stamping writes a judger-feedback example (shown in the state pane).

## Drift this prototype is correcting

Ticket 11 `.release-grid` is a **single column**. Production set `grid-template-columns: repeat(3, minmax(0, 1fr))` and `max-width: 160px` on bars. That is why calendar lead time has no visible trend.

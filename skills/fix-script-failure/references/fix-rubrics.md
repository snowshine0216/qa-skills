# Fix Rubrics

Heuristic guidance for `wdio-fix-planner`. These are patterns to reason from, not an exhaustive enum.

## Error Pattern → Diagnosis Table

| Error Pattern | Likely Cause | Approach | Escalate If |
|---|---|---|---|
| `element ('...') not displayed after Nms` | Selector/label changed | Browser-verify new value, update selector | DOM element absent entirely from page |
| `Expected: X Received: Y` | Text/value changed (may be intentional product update) | Browser-confirm value is stable, update assertion | Received value is null, undefined, or error state |
| `regex .test() === false` | String format changed | Match actual format seen in browser, loosen pattern if variable | No consistent format across 3 browser refreshes |
| `Cannot read properties of undefined (reading '...')` | Helper element returned null / page structure changed | Inspect element hierarchy + add guard or update selector | Critical structural element (table, panel) is missing |
| `Timeout waiting for selector` | Page load slow, element moved, or service degraded | Check page state in browser, update wait target or timeout | Service returns 4xx/5xx HTTP status |
| `Expected element to have text '...'` | UI label or content renamed | Check current text in browser, update assertion | Text is empty or contains error message |
| `element is not clickable at point` | Element obscured or moved | Check for overlay, update click target or add scroll | Element not present in DOM at all |
| Any other error | Unknown root cause | Full browser inspection, reason from evidence in spec block | Confidence < 0.6 after browser inspection |

## Decision Tree

```
Error received
  ↓
Is it a service/network error (ECONNREFUSED, 503)?
  → Yes: SERVICE_UNAVAILABLE (do not fix, report to user)
  ↓
Open browser, navigate to failing state
  ↓
Is the target DOM element present on page?
  → No: POSSIBLE_PROD_ISSUE (do not patch, report evidence)
  → Yes: ↓
Does element have a different value/text than expected?
  → Yes: Update assertion/selector to match actual value
  → No (same value): Check for timing/state issue, add wait or adjust approach
```

## Confidence Thresholds

- **≥ 0.85**: High confidence — apply fix directly in Phase 3 (no extra caution needed)
- **0.70–0.84**: Moderate confidence — apply fix but note in rationale that verification is important
- **< 0.70**: Low confidence — note that manual review may be needed after Phase 3 browser inspection; consider escalating after 3 iterations

## Sentinel Usage

Use sentinels when you cannot determine the correct value without browser access:

- `<VERIFY_IN_BROWSER>` — Phase 3 agent will observe the actual UI and fill in the correct value
- `<INSPECT_IN_BROWSER: <hint>>` — Phase 3 agent needs to inspect element attributes/structure

Never guess at values when you're uncertain — use sentinels to signal that browser confirmation is required.

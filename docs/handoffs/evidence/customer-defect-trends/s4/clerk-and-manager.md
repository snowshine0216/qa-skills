# Stage 4 E1–E2 — Overlay clerk and manager after accept

Captured 2026-09-05 during Stage 4 close. Playwright fixture keys only (`BCFR-A001`, `BCFR-V001`, `BCFR-Z001`). No live Jira. Planted `INC0012345` / `Acme Fixture Co` are stripped from the source pane.

**Good looks like:** `/overlay` is a queue-first clerk (Attention set labeled, then Rest); no Manager charts; no raw `INC` in sanitized source. After stamp, `/` shows the accepted Delivery surface / Capability tokens in ranking; unlabeled rates drop only for accepted overlays; no accept chrome on `/`.

## Commands

A1: `npx vitest run skills/customer-defect-trends/scripts/test/sanitize` — 25 passed.

A2: `npx vitest run skills/customer-defect-trends/scripts/test/overlay` — 24 passed.

A3: `npx vitest run skills/customer-defect-trends/scripts/test/overlay/spawn.test.mjs` — 4 passed.

A4: `npx vitest run skills/customer-defect-trends/scripts/test/http` — 32 passed.

A5:

```bash
PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-trends/s4/results.json \
  npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs \
  --project=chromium --reporter=list --output=output/playwright/customer-defect-trends/s4
```

12 passed (9 Stage 3 manager journeys + 3 clerk). Operator confirmed eyeball 2026-09-05.

## Screenshots

| Plan | File |
|---|---|
| E1 clerk queue at 1440 | [clerk.png](clerk.png) |
| E2 manager after accept | [manager-after-accept.png](manager-after-accept.png) |

Same bytes also under `output/playwright/customer-defect-trends/s4/` (worktree scratch).

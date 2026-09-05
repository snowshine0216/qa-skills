# Stage 3 E1–E3 — Manager page

Captured 2026-09-04 during Stage 3 implementation. Playwright fixture keys only (`BCFR-C0001` …). No customer names, ServiceNow ids, or live Jira.

**Good looks like:** strip on one screen; rankings then calendar (29 exact-name buckets × three charts) then standing (Never first, empty last); RCA mix seven rows, Unknown as a rate; split default Escalated; no Customer ranking; no overlay-accept chrome; 0-labeled start is empty rankings + `0 labeled; unlabeled 100%` with volume still drawn.

## Commands

A1/A3: `npx vitest run skills/customer-defect-trends/scripts/test/http` — 19 passed.

A2:

```bash
PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-trends/s3/results.json \
  npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs \
  --project=chromium --reporter=json --output=output/playwright/customer-defect-trends/s3
```

9 passed. Bind default `0.0.0.0:4320`. CSP `style-src 'self'` (no `unsafe-inline`). `GET /overlay` 404. Chart routes do not call Jira.

## Screenshots

| Plan | File |
|---|---|
| E1 desktop majority-labeled | [manager-desktop.png](manager-desktop.png) |
| E2 drawer 1440 / 390 | [drawer-desktop.png](drawer-desktop.png), [drawer-mobile.png](drawer-mobile.png) |
| E3 0-labeled | [unlabeled.png](unlabeled.png) |

Same bytes also under `output/playwright/customer-defect-trends/s3/` (worktree scratch).

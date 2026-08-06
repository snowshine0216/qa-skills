# Stage 3 dashboard review

Reviewed the live `v5-pilot-1` record at `http://127.0.0.1:4317/` on 2026-08-05.

The run card exposes the experiment (`qpo-dynamic-boilerplate-v5`), arm, trial, workflow, source snapshot SHA-256, template SHA-256, four-call budget and usage, elapsed time, estimated token totals, per-stage route decisions, artifacts, validation history, and final completeness gate. The source and template digests are visible in the Run record panel rather than only in raw JSON.

Browser evidence:

- `output/playwright/qpo-dynamic-template-v5/pilot-dashboard.png`
- `output/playwright/qpo-dynamic-template-v5/pilot-run-record.png`
- `output/playwright/qpo-dynamic-template-v5/pilot-dashboard-mobile-fixed.png`

The 390 px review initially exposed a one-character-per-line stage identifier. The root cause was the mobile chip column squeezing the stage column. The responsive layout now gives chips their own row; the focused structural regression and fresh browser capture both pass.

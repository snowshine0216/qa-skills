# Review fix report: initial evaluation promotions

Date: 2026-08-06

## Root cause

Successful `api.evaluationPromotions()` results are promotion arrays. `optionalState` previously read `.promotions` from that array, and `load` then read `.promotions` again from the normalized array, so healthy initial promotion data was discarded.

## Change

- Preserve the successful promotion array in `optionalState`.
- Assign the normalized `evaluationPromotions` array directly in `load`.
- Add an initial successful-load regression test.
- Update the existing retry fixture to use the verified array response shape.

Only these files were changed:

- `tools/knowledge-dashboard/static/dashboardJobsController.js`
- `tools/knowledge-dashboard/test/dashboardJobsController.test.mjs`
- `.superpowers/sdd/2026-08-06-knowledge-dashboard-regression-recovery/task-review-fix-report.md`

## TDD evidence

- RED: the new initial-load test failed on the pre-fix code with `expected undefined to deeply equal [{ promotion_id: 'promotion-1' }]`.
- GREEN: the focused controller and app-startup tests passed after the minimal fix.

## Verification

```text
$ npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs
Test Files  2 passed (2)
Tests       6 passed (6)
Exit: 0

$ git diff --check
Exit: 0
```

Vitest emitted the existing non-fatal jsdom warning about `--localstorage-file` lacking a valid path.

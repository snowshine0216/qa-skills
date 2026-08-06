# Home resilience P1 fix report

## Scope

Implemented only the Home optional-read resilience changes in:

- `tools/knowledge-dashboard/static/dashboardJobsController.js`
- `tools/knowledge-dashboard/test/dashboardJobsController.test.mjs`

## Changes

- Added an injectable `optionalTimeoutMs` with a 5-second production default. Each optional summary, releases, and evaluation-promotions read now has its own deadline; expiry follows the existing diagnostic and retry path.
- Added fulfilled-response validation for summary roots, releases arrays, and promotion arrays/envelopes. Invalid responses remain visible as retryable diagnostics and force degraded confidence.
- Preserved promotion normalization, required inventory state, retry generation guards, the real promotion envelope test, and the stale-retry regression.

## TDD and verification evidence

RED: the new never-resolving summary regression left `controller.load()` pending on the pre-fix controller; the focused Vitest run did not reach a test summary.

GREEN:

```text
$ npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs
Test Files  1 passed (1)
Tests       9 passed (9)

$ npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs
Test Files  2 passed (2)
Tests       12 passed (12)
```

The app test run emitted the existing non-fatal jsdom `--localstorage-file` warning. `git diff --check` passed.


# Stage 1 Evidence — Home Resilience and Glossary

**Status:** Final review-fix evidence captured
**Base SHA:** `183e67bca342a79803092654747d5d5f4d0f0ed9`
**Branch:** `codex/knowledge-dashboard-regression-s1`
**Application head at final evidence capture:** `4e108a462995633d43e759b9ecb9ae2d9643c75d`
**URL:** `http://127.0.0.1:4319/`
**Headed browser session:** `regression4319s1` (available and used)
**QA runner:** `output/playwright/qa-run-XXa9Cw/qa-cli`
**Tracked manifest:** this file (`docs/stage-evidence/knowledge-dashboard-regression/stage-1.md`)

## Review-fix coverage

- Home keeps the existing inventory visible when optional summary, release, or evaluation-promotion diagnostics fail.
- Home exposes `Retry unavailable data`; the action travels through the app event listener and controller, retries only failed optional reads, and preserves inventory during the retry.
- `countConfidence` is explicit in controller state and renders as `count complete` or `count degraded/incomplete`.
- Server-side fail-closed promotion validation was not changed.
- Glossary remains a first-class route and survives direct `#/glossary` reload.

## Automated verification

| Command | Exit | Output |
|---|---:|---|
| `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs` (RED before implementation) | 1 | `1 failed` — missing `countConfidence` and `retryOptionalDiagnostics` |
| `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs` | 0 | `2 files passed; 5 tests passed` |
| `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/glossaryApi.test.mjs tools/knowledge-dashboard/test/glossaryStore.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs` | 0 | Prior Stage 1 evidence: `8 files passed; 54 tests passed` |
| `git diff --check` | 0 | no output |

The Vitest commands emitted the existing non-fatal jsdom warning: `--localstorage-file was provided without a valid path`.

## Headed browser verification

All commands below used fresh snapshot references and the existing runner. Each command exited `0`.

```text
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 goto http://127.0.0.1:4319/#/inventory
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 resize 1440 1000
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 snapshot --filename=../../knowledge-dashboard-regression/stage-1/home-final-review-fix.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 screenshot --filename=../../knowledge-dashboard-regression/stage-1/home-final-review-fix.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 click f6e159
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 snapshot --filename=../../knowledge-dashboard-regression/stage-1/home-retry-final-review-fix.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 screenshot --filename=../../knowledge-dashboard-regression/stage-1/home-retry-final-review-fix.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 goto http://127.0.0.1:4319/#/glossary
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 reload
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 snapshot --filename=../../knowledge-dashboard-regression/stage-1/glossary-reload-final-review-fix.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 screenshot --filename=../../knowledge-dashboard-regression/stage-1/glossary-reload-final-review-fix.png
```

Observed final state:

- Home retry-final snapshot URL: `http://127.0.0.1:4319/#/inventory`; heading `Knowledge inventory`; 74 operator artifacts; visible `Retry unavailable data`; count text `74 operator artifacts · count degraded/incomplete`. Retrying the intentionally unavailable diagnostic leaves inventory visible and correctly remains degraded.
- Glossary reload snapshot URL: `http://127.0.0.1:4319/#/glossary`; heading `Company glossary`; seeded `DA`, `DDA`, `ICS`, `NA`, `NDE`, and `PS`; Update/Archive controls present.
- Screenshots were opened and visually inspected at 1440×1000 CSS pixels. No clipping or horizontal overflow was observed.
- Console expectation: a fresh dashboard load reports exactly `1` error and `0` warnings—the intentionally fail-closed `GET /api/evaluation-promotions` HTTP 500. After pressing retry once in the same page, the cumulative console count is exactly `2` errors and `0` warnings, one expected HTTP 500 for each request. A fresh Glossary reload again reports `1` error and `0` warnings. No other errors or warnings were observed.

## Final evidence files and SHA-256

| File | SHA-256 |
|---|---|
| `output/playwright/knowledge-dashboard-regression/stage-1/home-retry-final-review-fix.png` | `629a0f491315e6df72190e564c6b5541cde4c920b39b02ef95bf29282db4d647` |
| `output/playwright/knowledge-dashboard-regression/stage-1/home-retry-final-review-fix.yml` | `157b3b036c15c41239f0db1f4f16c3ad10a37d650da36eaa6e7c4f9f2e2107d6` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-reload-final-review-fix.png` | `429efd450f4df476f47c53b6ab613133f361fc4c4914d421845c6da3d52d618c` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-reload-final-review-fix.yml` | `edebfb0dedc477e1b0f91f5c0df3239e8d57bca4739097a748b01b1339fe24a6` |

## Concerns

- The promotion endpoint remains intentionally fail-closed and currently returns HTTP 500 for the corrupt historical packet; this is the expected degraded diagnostic, not a server-side validation bypass. No server or validation code changed in application commit `4e108a462995633d43e759b9ecb9ae2d9643c75d`.
- The complete-count state is covered by the controller retry regression and app-visible retry regression; the live fixture remains degraded because the server endpoint is intentionally failing.

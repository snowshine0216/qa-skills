# Stage 1 Evidence — Home Resilience and Glossary

**Status:** Merge-ready final review-fix wave
**Base SHA:** `183e67bca342a79803092654747d5d5f4d0f0ed9`
**Branch:** `codex/knowledge-dashboard-regression-s1`
**Branch head at final evidence capture:** `b09c5f0915666920c827904f7da8169d3498f4ed`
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
| `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/glossaryApi.test.mjs tools/knowledge-dashboard/test/glossaryStore.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs` | 0 | `8 files passed; 54 tests passed` |
| `git diff --check` | 0 | no output |

The Vitest commands emitted the existing non-fatal jsdom warning: `--localstorage-file was provided without a valid path`.

## Headed browser verification

All commands below used fresh snapshot references and the existing runner. Each command exited `0`.

```text
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 goto http://127.0.0.1:4319/#/inventory
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 resize 1440 1000
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 click f6e23
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 snapshot --filename=home-final.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 screenshot --filename=home-final.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 goto http://127.0.0.1:4319/#/glossary
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 snapshot --filename=glossary-final.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 screenshot --filename=glossary-final.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 reload
output/playwright/qa-run-XXa9Cw/qa-cli -s=regression4319s1 snapshot --filename=glossary-reload-final.yml
```

Observed final state:

- Home snapshot URL: `http://127.0.0.1:4319/#/inventory`; heading `Knowledge inventory`; 74 operator artifacts; visible `Retry unavailable data`; count text `74 operator artifacts · count degraded/incomplete`.
- Glossary direct snapshot and reload URL: `http://127.0.0.1:4319/#/glossary`; heading `Company glossary`; seeded `DA`, `DDA`, `ICS`, `NA`, `NDE`, and `PS`; Update/Archive controls present.
- Screenshots were opened and visually inspected at 1440×1000 CSS pixels. No clipping or horizontal overflow was observed.
- Console result: `Total messages: 1 (Errors: 1, Warnings: 0)`. The one expected error is the intentionally corrupt `GET /api/evaluation-promotions` response: HTTP 500. No unexpected browser console errors or warnings were observed.

## Final evidence files and SHA-256

| File | SHA-256 |
|---|---|
| `output/playwright/knowledge-dashboard-regression/stage-1/home-final.png` | `a99056595f997ab260f70e57fd955689fe3acfa5ab6cbc351a7e8cffd13446fd` |
| `output/playwright/knowledge-dashboard-regression/stage-1/home-final.yml` | `4dbf18ea5ef36a98f5d2ca2af5cdad4a1a9e33f906943f87528c069d2309aec4` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-direct-final.png` | `429efd450f4df476f47c53b6ab613133f361fc4c4914d421845c6da3d52d618c` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-direct-final.yml` | `3aead3945a5621650ab6b43d02216fa355cd85ac1985c61e353555f10fa5849c` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-reload-final.yml` | `b083a445e20692ea7aa2048dd7b96079b67fe012ad0ba9c611d2e27aa9d44a70` |
| `output/playwright/knowledge-dashboard-regression/stage-1/console.log` | `c4fc10e0b40f8f8ca7c0b5c3d86a7a4e8cb7ac65577f3d5b1a9b8f5e292d67e9` |

## Concerns

- The promotion endpoint remains intentionally fail-closed and currently returns HTTP 500 for the corrupt historical packet; this is the expected degraded diagnostic, not a server-side validation bypass.
- The complete-count state is covered by the controller retry regression and app-visible retry regression; the live fixture remains degraded because the server endpoint is intentionally failing.

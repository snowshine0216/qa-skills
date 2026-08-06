# Stage 1 Evidence — Home Resilience and Glossary

**Status:** Post-merge evidence captured
**Base SHA:** `183e67bca342a79803092654747d5d5f4d0f0ed9`
**Branch:** `codex/knowledge-dashboard-regression-s1`
**Application head at final evidence capture:** `6a8291c67cdd32ec008a19129b7e64b743588ec8`
**Fetched merge SHA:** `f3627a81ee2d03d2303d137ba7f1e8388b32e054`
**URL:** `http://127.0.0.1:4319/`
**Headed browser session:** `regressionfinal4` (available and used)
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
| `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/glossaryApi.test.mjs tools/knowledge-dashboard/test/glossaryStore.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs` | 0 | Final Stage 1 evidence: `8 files passed; 66 tests passed` |
| `git diff --check` | 0 | no output |

The Vitest commands emitted the existing non-fatal jsdom warning: `--localstorage-file was provided without a valid path`.

## Headed browser verification

All commands below used fresh snapshot references and the existing runner. Each command exited `0`.

```text
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 goto http://127.0.0.1:4319/#/inventory
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 resize 1440 1000
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 snapshot --filename=../../knowledge-dashboard-regression/stage-1/home-final-final.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 screenshot --filename=../../knowledge-dashboard-regression/stage-1/home-final-final.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 click e37
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 snapshot --filename=../../knowledge-dashboard-regression/stage-1/home-retry-final-final.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 screenshot --filename=../../knowledge-dashboard-regression/stage-1/home-retry-final-final.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 goto http://127.0.0.1:4319/#/glossary
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 snapshot --filename=../../knowledge-dashboard-regression/stage-1/glossary-final-final.yml
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 screenshot --filename=../../knowledge-dashboard-regression/stage-1/glossary-final-final.png
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 reload
output/playwright/qa-run-XXa9Cw/qa-cli -s=regressionfinal3 snapshot --filename=../../knowledge-dashboard-regression/stage-1/glossary-reload-final-final.yml
```

Observed final state:

- Home retry-final snapshot URL: `http://127.0.0.1:4319/#/inventory`; heading `Knowledge inventory`; 74 operator artifacts; visible `Retry unavailable data`; count text `74 operator artifacts · count degraded/incomplete`. Retrying the intentionally unavailable diagnostic leaves inventory visible and correctly remains degraded.
- Glossary direct-navigation and reload snapshot URLs: `http://127.0.0.1:4319/#/glossary`; heading `Company glossary`; seeded `DA`, `DDA`, `ICS`, `NA`, `NDE`, and `PS`; Update/Archive controls present.
- Same-document navigation from `#/inventory` to `#/glossary` updates the visible route without a full reload.
- Screenshots were opened and visually inspected at 1440×1000 CSS pixels. No clipping or horizontal overflow was observed.
- Console expectation: the final headed session reports exactly `3` expected errors and `0` warnings—the intentionally fail-closed `GET /api/evaluation-promotions` HTTP 500 on Home load, retry, and Glossary navigation. A fresh Glossary reload reports exactly `1` expected error and `0` warnings. No other errors or warnings were observed.

## Final evidence files and SHA-256

| File | SHA-256 |
|---|---|
| `output/playwright/knowledge-dashboard-regression/stage-1/home-final-final.png` | `c5f989bdd7f964b59d8bf3e8577b0dacb31ec118a4b718be5ab0acba82c4a554` |
| `output/playwright/knowledge-dashboard-regression/stage-1/home-final-final.yml` | `3d9ee0d76e39ff5dab8afc4286d22774ef1a0e6d160deaed01540adcda39e060` |
| `output/playwright/knowledge-dashboard-regression/stage-1/home-retry-final-final.png` | `0505841364bca3ea843f43635a4b4e6da900e1e1545a6f68bbb904e98c205268` |
| `output/playwright/knowledge-dashboard-regression/stage-1/home-retry-final-final.yml` | `9a4a7de75ab1e13316978cd896ef2400872ef71ba4e653c117e3b0160388a14f` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-final-final.png` | `5dbc581e43a15dbe08e969fdd8cb8c15ed5f84bc4dc7020c89f35a0b9218cbf5` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-final-final.yml` | `38e92be79d2b8f27c422c63a10c10c1bc5cbb2491f64be69c02d525b80590bba` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-reload-final-final.yml` | `9393fdb695190453125943b13e603bd5672bbd78892658739e880e3b296e6351` |
| `output/playwright/qa-run-XXa9Cw/evidence/.playwright-cli/console-2026-08-06T16-35-51-422Z.log` | `8a2db64e9e57661c09901a9ff05415a658094bc534a77fe2af8e3ddd7a19b8bb` |
| `output/playwright/qa-run-XXa9Cw/evidence/.playwright-cli/console-2026-08-06T16-36-11-853Z.log` | `7e90b9f2fa6db23d3fd53c54951762407b3061ce37bb56a50c1eacc69017c14b` |

## Concerns

## Post-review P2 evidence refresh

- Commit `6a8291c67cdd32ec008a19129b7e64b743588ec8` now returns required inventory state before optional diagnostics settle; the controller regression covers the latency boundary.
- A fresh headed Home capture at `#/inventory` still shows `Knowledge inventory`, 74 operator artifacts, and the expected degraded diagnostic state. A fresh Glossary navigation at `#/glossary` still shows `Company glossary`.
- The fresh Home capture reported exactly one expected HTTP 500 console error from the fail-closed evaluation-promotions endpoint and zero warnings.

| File | SHA-256 |
|---|---|
| `output/playwright/knowledge-dashboard-regression/stage-1/home-postfix.png` | `1f81bc07b556e4753efeef1bebe069f5f3176255333892f8693834bbf3e49572` |
| `output/playwright/knowledge-dashboard-regression/stage-1/home-postfix.yml` | `3d9ee0d76e39ff5dab8afc4286d22774ef1a0e6d160deaed01540adcda39e060` |
| `output/playwright/knowledge-dashboard-regression/stage-1/glossary-postfix.yml` | `432ee6e2b26acca03c59ad6ae3021a5e698b537c063f5f63d6488f7e195e38aa` |
| `output/playwright/qa-run-XXa9Cw/evidence/.playwright-cli/console-2026-08-06T16-55-01-632Z.log` | `e8fc457a97e5d738f2179291409e2ce1887e334fb45862a1469f67c3abf4380c` |

- The promotion endpoint remains intentionally fail-closed and currently returns HTTP 500 for the corrupt historical packet; this is the expected degraded diagnostic, not a server-side validation bypass. No server or validation code changed in application commit `4e108a462995633d43e759b9ecb9ae2d9643c75d`.
- The complete-count state is covered by the controller retry regression and app-visible retry regression; the live fixture remains degraded because the server endpoint is intentionally failing.

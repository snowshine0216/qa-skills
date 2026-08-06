# Stage 4 Task 3 — Golden Plans frontend report

## Outcome

Implemented a dedicated Golden Plans destination after Evaluations. The page lists every manifest case independently of admission status, renders skipped sources as non-interactive records, and opens an accessible case-detail modal backed only by the Golden catalog APIs. Golden Plans remain separate from retrieval suites and evaluation cases.

The detail presents deterministic origin fields, fixed used-for/not-used-for semantics, an explicitly unavailable comparison placeholder with a disabled button and no comparison API action, seven expanded component disclosures, and a nested exact-component viewer capped at 524,288 bytes.

## Strict TDD evidence

Tests were added before production changes.

- Static RED:
  `npx vitest run tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs`
  reported 2 failed and 1 passed: the detail renderer import was missing and both new static renderer assets returned 404. Eight pre-existing assertions in those files remained green.
- Browser RED:
  `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1 --grep "Golden Plans lists every manifest case" --reporter=line --timeout=5000`
  failed while locating the absent Golden Plans destination.

The first complete post-implementation matrix attempt was interrupted and superseded. A later diagnostic matrix exposed a startup redraw race: 145 tests passed, 8 failed with detached/layout-changed elements, and 1 was interrupted before the remainder ran. Startup was changed to render once after both dashboard data and the Golden catalog settle. The six formerly failing focused contracts then passed, followed by the clean full matrix below.

## Implementation

- Added focused renderers `static/renderGoldenPlans.js` and `static/renderGoldenPlanDetail.js`.
- Added the six-destination navigation/state contract and Golden catalog initial state.
- Added Golden list/detail API calls and extended the existing reference reader call with an optional exact length.
- Reused the existing modal stack/focus manager for case detail and the nested exact viewer. Escape closes only the top modal and restores focus to the exact-component opener, then to the catalog row.
- Classified missing, malformed JSON, and truncated previews independently so one component cannot collapse its siblings.
- Rendered missing origin values as `Unavailable`; no title-derived origin fallback was introduced.
- Added responsive and theme-aware styles for the catalog, origin facts, comparison placeholder, and component disclosures.
- Added only the two renderer filenames to the server static-asset allowlist; backend Golden catalog behavior was not changed.
- Expanded the accessibility runner to all six destinations plus artifact, evaluation, and Golden detail states.

## Verification

Fresh completion checks:

- `npx vitest run tools/knowledge-dashboard/test/api.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsContract.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.test.mjs tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs`
  — 5 files, 48 tests passed.
- `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1 --reporter=line --grep 'Golden Plans|Golden Plan|explicit themes'`
  — 15 tests passed.
- Exact required full matrix:
  `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1 --reporter=line`
  — 809 tests passed, 0 failed in 7.5 minutes.
- `node tools/knowledge-dashboard/test/run-a11y.mjs --output output/playwright/knowledge-dashboard-workflow/stage-4/a11y.json`
  — 36 states checked, 0 serious/critical violations, 0 px maximum horizontal overflow, valid true.
- `git diff --check` — passed.

The repository-wide `npm test` was started but intentionally interrupted before a result, at controller direction, because the controller owns the Stage A5 full-suite gate. It is not cited as passing evidence.

## Headed visual and interaction check

Playwright CLI was used against the actual dashboard server at desktop dark and 390×844 mobile light sizes. The catalog, case detail, exact component viewer, and Escape/focus-return states were inspected from fresh snapshots. The two inspected screenshots had coherent layout, readable wrapping, and no visible horizontal clipping. Working captures remain under `output/playwright/knowledge-dashboard-workflow/stage-4/` and are not curated or committed; Task 4 owns final evidence.

The actual non-fixture server emitted an existing 500 for `/api/evaluation-promotions` while the Golden APIs and destination remained usable. Fixture-backed Golden tests, the exact matrix, and the accessibility runner were clean; no Golden-specific console or visual defect was found.

## Review concerns handed to the controller

An independent read-only review returned after verification and identified two Important follow-ups for controller review: concurrent Golden row requests can resolve out of order and potentially stack details; and the shared nested exact-reference renderer does not visibly expose a truncated response or make its scrollable `<pre>` keyboard-focusable. The reviewer also noted that the accessibility runner currently opens Golden detail but not its nested exact viewer. Per controller direction, these concerns are recorded rather than expanded into a new post-verification implementation cycle in Task 3.

## Self-review

The diff preserves the retrieval/evaluation boundary, uses visible text in addition to status color, escapes API-provided content, keeps exact reads bounded, and adds no mutation endpoint or fabricated comparison result. The only server change is the authorized two-file static allowlist addition. No curated evidence, plan, handoff, version, changelog, or backend catalog file was modified.

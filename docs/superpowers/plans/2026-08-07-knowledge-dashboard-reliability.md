# Knowledge Dashboard Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Repair persisted evaluation promotion reads, make Inventory confidence truthful, add release-scoped/all-release idempotent sync, and render durable retrieval-feedback context inside Retrieval.

**Architecture:** Preserve every existing append-only evidence file and add version-aware read models at the boundaries. Keep pure normalization, validation, sorting, and scope selection in focused modules; leave filesystem and HTTP effects in stores and routes. The UI consumes explicit availability, sync-scope, and retrieval-feedback state rather than inferring those concerns from unrelated diagnostics.

**Tech Stack:** Node.js ESM, native filesystem/HTTP APIs, Vitest, repository Playwright suites, plain HTML/CSS/JavaScript dashboard modules.

## Global Constraints

- TDD is mandatory: add the smallest failing behavior test, run it and capture the expected failure, then write the minimal implementation and rerun to green.
- Do not rewrite historical promotion, decision, feedback, Activity, or sync-run evidence.
- New evaluation promotions use schema v2; known v1 profiles validate only through their exact historical digest rules.
- A valid required artifact response always has a complete Inventory count; optional failures never mark that count degraded.
- Inventory displays a dynamically derived confined repository-relative path, normally `knowledge/`; Help retains dynamic absolute provenance.
- Sync exposes `All releases` plus every freshly discovered release and accepts only `{ "scope": "all-releases" }` or `{ "scope": "release", "release": "<discovered>" }`.
- Every accepted sync start creates a new run; unchanged inputs produce identical resulting digests and zero writes/downloads on the later run.
- Resume/retry retains the original run ID and frozen target set.
- Retrieval feedback persists only the selected result snapshot, never the complete result set, and mirrors it to Activity exactly once.
- Keep production modules focused and near 200 lines where practical; keep functions below 50 lines and isolate I/O from pure transforms.
- Use native `fetch`; add no dependency and no GitHub Actions workflow.
- Escape every operator-controlled string at the existing render boundary.
- Do not commit secrets, runtime output, `.superpowers/`, or Playwright browser profiles.

---

## Context

The approved design is
`docs/superpowers/specs/2026-08-07-knowledge-dashboard-reliability-design.md`.
The authoritative runtime reproduces `EVALUATION_PERSISTENCE_FAILED` because
schema-v1 promotion digest semantics changed without a version bump. The sync store
already contains four `26.08` runs and one aggregate run, but
`static/renderSync.js` presents every row as an all-source parent. Retrieval feedback
stores query/result identity but has no Retrieval read model or selected-result
snapshot.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Historical promotions | Exact profile validators plus schema-v2 writer | Rewrite v1 files | High: breaks evidence bytes and digest bindings |
| Sync target identity | Encoded `source_id::release` key | Raw delimiter or random ID | Medium: persisted run compatibility |
| Sync history | Complete scope-aware ledger | All-release-only history | Medium: API/read-model consumers |
| Feedback recovery | Durable claim contains validated snapshot and both event effects | Rerun retrieval during recovery | High: could change historical evidence |
| Retrieval layout | Integrated ledger below results | Separate subview | Low: presentation only |

## Assumptions & open questions

- The approved spec resolves every scope decision; there are no implementation-blocking open questions.
- The current `createProcessMutex`, `appendDurableJsonl`, and Journey stable-event-ID behavior remain the durability primitives.
- Release discovery remains a live, read-only Confluence operation in production and a deterministic adapter in tests.
- The branch is already in a linked worktree and must remain off `main` until the final PR is merged.

## Out of scope

- Ranking changes driven by feedback.
- Knowledge publication or approval.
- Parallel sync mutations.
- A new persistence service, framework, or visual theme.
- Pagination for the bounded local ledgers; this change forbids hidden slicing and preserves deterministic complete ordering.

---

## Steps

### Task 1: Version evaluation promotions and isolate invalid persisted siblings

**Files:**
- Create: `tools/knowledge-dashboard/lib/evaluationPromotionSchemas.mjs`
- Create: `tools/knowledge-dashboard/test/fixtures/evaluation-promotions/v1-full-packet.json`
- Create: `tools/knowledge-dashboard/test/fixtures/evaluation-promotions/v1-semantic-compact.json`
- Create: `tools/knowledge-dashboard/test/fixtures/evaluation-promotions/v1-semantic-expanded.json`
- Modify: `tools/knowledge-dashboard/lib/evaluationPromotionModel.mjs`
- Modify: `tools/knowledge-dashboard/lib/evaluationPromotionValidation.mjs`
- Modify: `tools/knowledge-dashboard/lib/evaluationPromotionReaders.mjs`
- Modify: `tools/knowledge-dashboard/lib/evaluationPromotionStore.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Test: `tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**
- Produces: `validatePersistedPromotion(record, sourceId)` returning `{ packet, evidence_schema, compatibility, replay_evidence }`.
- Produces: `createPromotionDigest(packet)` for schema v2 only.
- Produces: `evaluationPromotions.listResult()` returning `{ promotions, diagnostics }` while existing internal strict reads remain fail-closed.
- Consumes: exact profile definitions from the approved spec; no heuristic migration.

- [ ] **Step 1: Add failing byte-faithful historical profile tests**

  Add table-driven tests that load each committed fixture, call
  `validatePersistedPromotion`, and assert these literal profile names:

  ```js
  const profiles = [
    ['v1-full-packet.json', 'v1-full-packet'],
    ['v1-semantic-compact.json', 'v1-semantic-compact'],
    ['v1-semantic-expanded.json', 'v1-semantic-expanded'],
  ]
  ```

  For each fixture, alter `definition_delta.proposed.query` without changing the
  digest and assert `INVALID_PERSISTED_PROMOTION`. Assert fixture bytes are unchanged
  after validation.

- [ ] **Step 2: Run the promotion test and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs
  ```

  Expected: FAIL because `evaluationPromotionSchemas.mjs` and
  `validatePersistedPromotion` do not exist.

- [ ] **Step 3: Implement exact profile validation and schema-v2 creation**

  Implement pure profile descriptors shaped as:

  ```js
  const PROFILE_VALIDATORS = Object.freeze([
    Object.freeze({ name: 'v1-full-packet', matchesShape, digest }),
    Object.freeze({ name: 'v1-semantic-compact', matchesShape, digest }),
    Object.freeze({ name: 'v1-semantic-expanded', matchesShape, digest }),
  ])
  ```

  Require exactly one structural/digest match. Return
  `AMBIGUOUS_PROMOTION_SCHEMA` for multiple matches and
  `INVALID_PERSISTED_PROMOTION` for zero. Keep v1 packets byte-identical in memory;
  attach compatibility metadata only to the public projection. Change
  `createPromotionPacket` to `schema_version: 2` and include literal version 2 in
  its digest projection.

- [ ] **Step 4: Add failing mixed valid/invalid list and route tests**

  Seed two valid fixtures and one altered sibling. Assert the API response is HTTP
  200 with two `promotions` and one diagnostic containing:

  ```js
  {
    promotion_id: null,
    source_id: 'broken-record',
    code: 'INVALID_PERSISTED_PROMOTION',
  }
  ```

  Assert an unreadable promotion directory still produces the classified store-level
  evaluation error.

- [ ] **Step 5: Run the mixed-list tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs
  ```

  Expected: FAIL because listing still fails on the first invalid packet.

- [ ] **Step 6: Implement isolated public list diagnostics**

  Add a reader that validates entries independently, projects valid packets, and
  returns record diagnostics. Keep `get`, mutation recovery, and durable-claim
  reconstruction strict. Route `GET /api/evaluation-promotions` directly to
  `listResult()` so its envelope is exactly `{ promotions, diagnostics }`.

- [ ] **Step 7: Run focused tests to GREEN and commit**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/evaluationPromotionStore.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/evaluationLifecycleController.test.mjs
  ```

  Expected: all tests pass.

  Commit:

  ```bash
  git add tools/knowledge-dashboard/lib tools/knowledge-dashboard/test tools/knowledge-dashboard/server.mjs
  git commit -m "fix: read legacy evaluation promotions safely"
  ```

### Task 2: Make Inventory confidence and knowledge-root display truthful

**Files:**
- Modify: `tools/knowledge-dashboard/lib/dashboardRoots.mjs`
- Modify: `tools/knowledge-dashboard/lib/viewModels.mjs`
- Modify: `tools/knowledge-dashboard/static/dashboardJobsController.js`
- Modify: `tools/knowledge-dashboard/static/renderInventory.js`
- Modify: `tools/knowledge-dashboard/static/render.js`
- Modify: `tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.mjs`
- Test: `tools/knowledge-dashboard/test/dashboardRoots.test.mjs`
- Test: `tools/knowledge-dashboard/test/dashboardJobsController.test.mjs`
- Test: `tools/knowledge-dashboard/test/appStartup.test.mjs`

**Interfaces:**
- Produces: `knowledgeDisplayRoot(mainRoot, knowledgeRoot)` returning a confined `/`-normalized label with a trailing slash.
- Produces: `availability` state keyed by optional job; Inventory count is complete whenever artifacts loaded.
- Consumes: promotion `diagnostics` from Task 1 without converting them into Inventory degradation.

- [ ] **Step 1: Add failing root-confinement and arbitrary-path tests**

  Cover `/repo/main/knowledge -> knowledge/`, identical roots -> `./`, lexical escape,
  symlink escape, and missing-but-lexically-confined knowledge root. Remove the
  user-specific absolute path from the browser fixture and assert its display root
  derives from the fixture's runtime roots.

- [ ] **Step 2: Run root tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/dashboardRoots.test.mjs
  ```

  Expected: FAIL because no confined relative display helper exists.

- [ ] **Step 3: Implement dynamic relative display roots**

  Add a pure confinement check around canonical paths and a filesystem adapter that
  uses `realpathSync` only when the candidate exists. Set
  `displayKnowledgeRoot` in `createDashboardRoots`; preserve absolute
  `knowledge_root` in the summary Help provenance.

- [ ] **Step 4: Change optional diagnostic tests to demand truthful Inventory**

  For summary, release, glossary, and promotion failures, assert:

  ```js
  expect(state.inventoryConfidence).toBe('complete')
  expect(state.availability.evaluationPromotions).toBe('degraded')
  expect(state.message).not.toMatch(/inventory count is degraded|degraded\/incomplete/i)
  ```

  Add an Evaluations-scoped assertion for promotion diagnostics.

- [ ] **Step 5: Run controller tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs
  ```

  Expected: FAIL because `countConfidence` is still derived from all optional jobs.

- [ ] **Step 6: Implement per-domain availability and neutral global messaging**

  Replace global count degradation with an immutable `availability` map. Inventory
  renders `count complete` after the required artifact response. Optional errors are
  kept for retry and rendered with neutral copy; Evaluations receives promotion
  record diagnostics separately.

- [ ] **Step 7: Run focused tests, scan paths, and commit**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/dashboardRoots.test.mjs tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs
  rg -n '/Users/xuyin/Documents/Repository/qa-skills/knowledge' tools/knowledge-dashboard --glob '!README.md'
  ```

  Expected: tests pass and `rg` prints no production or fixture match.

  Commit:

  ```bash
  git add tools/knowledge-dashboard
  git commit -m "fix: keep inventory confidence independent"
  ```

### Task 3: Add deterministic release targets, scoped starts, and idempotent run contracts

**Files:**
- Create: `tools/knowledge-dashboard/lib/syncTargets.mjs`
- Create: `tools/knowledge-dashboard/lib/syncRunViewModel.mjs`
- Modify: `tools/knowledge-dashboard/lib/syncRunAdapter.mjs`
- Modify: `tools/knowledge-dashboard/lib/syncRunRegistry.mjs`
- Modify: `tools/knowledge-dashboard/lib/syncRunStore.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Test: `tools/knowledge-dashboard/test/syncTargets.test.mjs`
- Test: `tools/knowledge-dashboard/test/syncRunRegistry.test.mjs`
- Test: `tools/knowledge-dashboard/test/syncAllSources.test.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**
- Produces: `targetKey({ source_id, release })`, `compareRelease(left, right)`, `normalizeDiscoveredTargets(rows)`, and `selectSyncTargets(rows, request)`.
- Produces: `classifySyncRun(run)` for legacy/new list and detail reads.
- Produces: `registry.scanAll()`, `registry.startScope(request)`, and existing resume/retry endpoints over frozen targets.

- [ ] **Step 1: Add failing pure target tests**

  Use literal tables to assert encoded identity collision safety, duplicate rejection,
  `26.9 < 26.10`, sorted `source_ids`, first-seen `changed`, one-release filtering,
  and all-release selection.

- [ ] **Step 2: Run target tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/syncTargets.test.mjs
  ```

  Expected: FAIL because `syncTargets.mjs` does not exist.

- [ ] **Step 3: Implement pure discovery normalization and scope selection**

  Use an encoded key:

  ```js
  export const targetKey = ({ source_id, release }) =>
    `${encodeURIComponent(source_id)}::${encodeURIComponent(release)}`
  ```

  Validate non-empty trimmed components up to 128 characters, reject duplicate keys,
  and return frozen, deterministic arrays. `selectSyncTargets` accepts only the two
  exact request shapes from Global Constraints.

- [ ] **Step 4: Add failing registry/API state-machine tests**

  Add table-driven parent aggregation for queued, running, interrupted,
  awaiting-review, all-failed, and every mixed terminal combination. Assert fresh
  discovery before reservation, zero-target/stale-release errors, frozen retry
  targets, retry eligibility, and exact HTTP codes. Add a two-start test with the
  same snapshot asserting two history rows, identical artifact/result digests, and
  `{ writes: 0, downloads: 0 }` on the second run.

- [ ] **Step 5: Run registry/API tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/syncAllSources.test.mjs tools/knowledge-dashboard/test/server.test.mjs
  ```

  Expected: FAIL because the registry accepts only `all-configured-sources` and its
  parent aggregation/retry model is source-oriented.

- [ ] **Step 6: Implement schema-v4 scoped parent runs and complete read models**

  Persist `scope`, `selected_release`, frozen `targets`, `target_results`,
  `completed_targets`, and `total_targets`. Drive active parent state from the latest
  attempt and terminal state from the approved total aggregation table. Keep
  `run.json` atomic and events append-only. Classify legacy aggregate and concrete
  release records without rewriting them. Sort list results by `created_at` and
  `run_id`, both descending, with no slice.

- [ ] **Step 7: Implement typed boundary errors and retry semantics**

  Map lock, discovery, duplicate, zero-target, stale-release, and no-eligible-target
  conditions to the exact codes/statuses in the spec. Resume/retry accepts `{}` only,
  keeps the original run ID/targets, and executes only eligible target keys.

- [ ] **Step 8: Run focused sync tests to GREEN and commit**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/syncTargets.test.mjs tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/syncAllSources.test.mjs tools/knowledge-dashboard/test/syncRunAdapter.test.mjs tools/knowledge-dashboard/test/server.test.mjs
  ```

  Expected: all tests pass.

  Commit:

  ```bash
  git add tools/knowledge-dashboard
  git commit -m "feat: synchronize one or all releases idempotently"
  ```

### Task 4: Render release selection and complete truthful Sync history

**Files:**
- Modify: `tools/knowledge-dashboard/static/api.js`
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/dashboardJobsController.js`
- Modify: `tools/knowledge-dashboard/static/app.js`
- Modify: `tools/knowledge-dashboard/static/renderSync.js`
- Modify: `tools/knowledge-dashboard/static/components.css`
- Modify: `tools/knowledge-dashboard/static/responsive.css`
- Test: `tools/knowledge-dashboard/test/viewState.test.mjs`
- Test: `tools/knowledge-dashboard/test/renderRegistry.test.mjs`
- Test: `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`

**Interfaces:**
- Consumes: Task 3 scan `{ releases, items }`, exact start request, and classified run read model.
- Produces: `syncScope` state (`all-releases` or a release), scope-aware action labels, filters, rows, and details.

- [ ] **Step 1: Add failing render/state tests for the approved layout**

  Assert `All releases` is first, every discovered release appears once, the button
  reads `Sync all releases` or `Sync 26.08`, all five mixed history fixtures render
  under `All scopes`, release rows never say `0/0 sources`, and scope/status pills are
  distinct.

- [ ] **Step 2: Run render tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
  ```

  Expected: FAIL because Sync has no selector or scope-aware renderer.

- [ ] **Step 3: Implement selector, start payload, history filters, and scoped detail**

  Keep `All scopes` as the default history filter and do not slice the run list.
  Preserve prior scan/history on discovery errors. Use the shared run classifier for
  both row and detail copy.

- [ ] **Step 4: Add compact status and responsive CSS**

  Add Sync-scoped rules equivalent to:

  ```css
  .sync-run-row .badge { align-self: start; justify-self: end; max-width: 100%; }
  .sync-scope-controls { display: grid; grid-template-columns: minmax(0,1fr) auto; }
  ```

  Stack controls and row metadata below the mobile breakpoint without horizontal
  overflow; do not change global badge dimensions.

- [ ] **Step 5: Run unit/browser tests and commit**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
  npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --grep 'sync|Sync'
  ```

  Expected: all selected tests pass.

  Commit:

  ```bash
  git add tools/knowledge-dashboard/static tools/knowledge-dashboard/test
  git commit -m "feat: expose release-scoped sync controls"
  ```

### Task 5: Persist retrieval feedback snapshots with exactly-once Activity recovery

**Files:**
- Create: `tools/knowledge-dashboard/lib/retrievalFeedbackModel.mjs`
- Create: `tools/knowledge-dashboard/lib/retrievalFeedbackRequestStore.mjs`
- Modify: `tools/knowledge-dashboard/lib/feedbackStore.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Test: `tools/knowledge-dashboard/test/retrievalFeedbackStore.test.mjs`
- Test: `tools/knowledge-dashboard/test/feedbackStore.test.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**
- Produces: `canonicalRetrievalFeedbackRequest(input)`, `selectedResultSnapshot(result, rank)`, and `normalizeRetrievalFeedback(events)`.
- Produces: GET/POST `/api/retrieval-feedback` exact envelopes and idempotent `request_id` recovery.
- Consumes: deterministic `retrieveInventory` output and Journey stable event IDs.

- [ ] **Step 1: Add failing request/snapshot/read-model tests**

  Cover exact keys, UUID, trimmed length limits, allowed result limits, rank bounds,
  server-derived 240-character excerpt, legacy normalization with
  `request_id: null`, descending tie-break ordering, and record diagnostics.

- [ ] **Step 2: Run retrieval-feedback tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/retrievalFeedbackStore.test.mjs
  ```

  Expected: FAIL because the model and request store do not exist.

- [ ] **Step 3: Implement pure request validation and server-derived snapshots**

  Canonical input has exactly:

  ```js
  ['request_id', 'query', 'limit', 'rank', 'result_id', 'result_digest', 'reviewer', 'note']
  ```

  For new claims, rerun retrieval with query/limit, select `rank - 1`, and require ID
  and digest equality before creating the immutable snapshot. Return
  `RETRIEVAL_RESULT_STALE` on mismatch.

- [ ] **Step 4: Add failing crash-boundary/idempotency tests**

  Inject failures after claim persistence and after feedback append. Retry the same
  request after changing the retrieval inventory and assert recovery uses the
  claimed snapshot/timestamp, produces one feedback event and one Activity event,
  and never reruns retrieval. Assert a changed note with the same UUID returns
  `REQUEST_ID_CONFLICT`.

- [ ] **Step 5: Run durability tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/retrievalFeedbackStore.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs
  ```

  Expected: FAIL because no complete claim payload/recovery path exists.

- [ ] **Step 6: Implement schema-v2 feedback hashing, complete claims, and routes**

  Preserve the historical schema-v1 hash verifier. Use recursive canonical hashing
  for schema-v2 nested snapshots. Persist the full canonical effect, selected result,
  stable timestamp, feedback event, and Activity event in the claim before either
  append. Deduplicate both effects by their stable IDs. GET returns
  `{ entries, diagnostics }` with no hidden slice.

- [ ] **Step 7: Run focused backend tests to GREEN and commit**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/retrievalFeedbackStore.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs tools/knowledge-dashboard/test/journeyJournal.test.mjs tools/knowledge-dashboard/test/server.test.mjs
  ```

  Expected: all tests pass.

  Commit:

  ```bash
  git add tools/knowledge-dashboard/lib tools/knowledge-dashboard/test tools/knowledge-dashboard/server.mjs
  git commit -m "feat: retain retrieval feedback context"
  ```

### Task 6: Add the integrated Retrieval feedback ledger and close browser/docs regressions

**Files:**
- Modify: `tools/knowledge-dashboard/static/api.js`
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/dashboardJobsController.js`
- Modify: `tools/knowledge-dashboard/static/supportModalController.js`
- Modify: `tools/knowledge-dashboard/static/renderRetrieval.js`
- Modify: `tools/knowledge-dashboard/static/components.css`
- Modify: `tools/knowledge-dashboard/static/responsive.css`
- Modify: `tools/knowledge-dashboard/README.md`
- Modify: `CHANGELOG.md`
- Test: `tools/knowledge-dashboard/test/dashboardJobsController.test.mjs`
- Test: `tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs`
- Test: `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`

**Interfaces:**
- Consumes: Task 5 `{ entries, diagnostics }` and POST disposition.
- Produces: `retrievalFeedback`, `retrievalFeedbackFilter`, and expanded-entry state.
- Preserves: Activity event rendering and the current Retrieval result list/ranking.

- [ ] **Step 1: Add failing controller/render/browser tests**

  Assert Retrieval loads existing feedback, defaults to `Current query`, can switch
  to `All feedback`, expands rank/score/title/path/ID/digest/excerpt/matches, renders
  the exact legacy limitation, and updates immediately after submit without changing
  result order. Assert reload preserves the entry and Activity contains exactly one
  mirror event.

- [ ] **Step 2: Run focused UI tests and verify RED**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
  npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1 --grep 'retrieval|feedback'
  ```

  Expected: FAIL because Retrieval has no feedback ledger state or markup.

- [ ] **Step 3: Implement the integrated ledger and submission refresh**

  Render the approved Option A directly below results. Each collapsed row contains
  note/query/reviewer/time; expanded detail contains only the persisted snapshot.
  Generate a UUID client-side, include current query/limit/rank/ID/digest, preserve
  note/focus on 400/409 errors, and insert the normalized response immediately on
  success while refreshing Activity.

- [ ] **Step 4: Add accessible responsive styles and documentation**

  Use semantic buttons with `aria-expanded`/`aria-controls`, live status for saved
  feedback, keyboard-visible focus, and mobile stacking. Update README contracts for
  versioned promotion reads, release selector/idempotence, and Retrieval feedback
  snapshots. Add an Unreleased CHANGELOG entry; the ship workflow owns the release
  version bump.

- [ ] **Step 5: Run dashboard tests and commit**

  Run:

  ```bash
  npx vitest run tools/knowledge-dashboard/test
  npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1
  ```

  Expected: all tests pass.

  Commit:

  ```bash
  git add tools/knowledge-dashboard CHANGELOG.md
  git commit -m "feat: show retrieval feedback in context"
  ```

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Focused dashboard unit/integration suite | `npx vitest run tools/knowledge-dashboard/test` | Exit 0, zero failed tests |
| A2 | Complete repository regression suite | `npm test` | Exit 0, zero failed checks |
| A3 | Dashboard browser interactions | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1` | Exit 0, zero failed tests |
| A4 | User-specific path absence | `rg -n '/Users/xuyin/Documents/Repository/qa-skills/knowledge' tools/knowledge-dashboard --glob '!README.md'` | Exit 1 with no matches |
| A5 | Authoritative promotion endpoint | Start the dashboard with `KNOWLEDGE_DASHBOARD_PORT=4337 node tools/knowledge-dashboard/server.mjs`, then run `curl -fsS http://127.0.0.1:4337/api/evaluation-promotions` | HTTP 200 with three valid promotions and no store-level error |
| A6 | Authoritative sync history | With that dashboard process running, execute `curl -fsS http://127.0.0.1:4337/api/sync-runs` | Five pre-existing runs remain readable, including four `26.08` rows |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inventory confidence/path | Open `#/inventory` at 1440×1000 and 390×844 | `knowledge/`, complete count, no promotion-error degradation, no clipping | `output/playwright/knowledge-dashboard-reliability/inventory-{desktop,mobile}.png` |
| E2 | Sync selector/history | Open `#/sync` with authoritative state | All releases plus discovered releases; all five rows visible; compact status; truthful release scope | `output/playwright/knowledge-dashboard-reliability/sync-{desktop,mobile}.png` |
| E3 | Retrieval feedback ledger | Search, submit feedback, expand saved entry | Query/note/result snapshot visible below unchanged results; Activity mirror exists | `output/playwright/knowledge-dashboard-reliability/retrieval-feedback-{desktop,mobile}.png` |

---

## Execution handoff

Use `superpowers:subagent-driven-development`. Dispatch every implementation and
task-review agent explicitly on `gpt-5.6-terra` as requested. Execute Tasks 1–6
sequentially; do not run implementers in parallel. After each task, generate a review
package and require both spec-compliance and quality approval. After Task 6, run one
whole-branch review, the full verification table, and the `ship` workflow. Merge the
PR only after required checks pass; the user has explicitly authorized the protected
branch merge for this work.

# Knowledge Dashboard Regression Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` to implement this plan task-by-task. Each task must be completed with a failing test, minimal implementation, focused verification, review, and commit. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore Home and Glossary behavior, make default Confluence sync cover every release folder under every configured root, and recheck Stage 5 with evidence.

**Architecture:** Keep Home startup resilient by treating evaluation promotions as optional diagnostics. Add Glossary back to the explicit route registry. Expand sync in two pure phases—remote release discovery and deterministic target expansion—then run existing release-scoped sync children under a durable all-release parent with source/release-partitioned output and deterministic aggregation.

**Tech Stack:** Node.js ES modules, native filesystem/HTTP APIs, Vitest, existing Confluence fixtures, vanilla JavaScript dashboard, Playwright CLI, headed browser evidence.

## Global Constraints

- Use the red-green-refactor loop for each behavior; never write the implementation before observing the focused test fail.
- Use immutable data transforms and keep I/O at module boundaries.
- Default all-source sync means every release folder beneath every configured source root.
- Explicit single-release sync remains supported and processes exactly one release target.
- Do not rewrite, delete, or migrate invalid historical promotion packets.
- Do not automatically publish newly synced data into the committed knowledge corpus.
- Store new sync output by `<source_id>/<release>` and preserve legacy read compatibility.
- Capture headed desktop and mobile browser evidence under `output/playwright/knowledge-dashboard-regression/stage-<N>/`.
- Keep each stage independently testable and ship each stage through a PR to `main` before starting the next stage.
- Implementer subagents use the cheaper `gpt-5.6-luna` model; reviewers use a model appropriate to the risk, with the final whole-branch review using the strongest available reviewer.

## File map

### Home and Glossary

- Modify `tools/knowledge-dashboard/static/app.js` for resilient startup and diagnostic rendering.
- Modify `tools/knowledge-dashboard/static/dashboardJobsController.js` to distinguish required and optional loads.
- Modify `tools/knowledge-dashboard/static/viewState.js`, `render.js`, and `renderShared.js` to register Glossary and validate destinations.
- Keep existing `tools/knowledge-dashboard/static/renderGovernance.js`, `tools/knowledge-dashboard/static/api.js`, and `tools/knowledge-dashboard/static/governanceController.js` behavior intact unless tests identify an integration gap.
- Add focused tests under `tools/knowledge-dashboard/test/` following existing naming conventions.

### Sync discovery and orchestration

- Modify `skills/strategy-knowledge/scripts/lib/confluence-sync/sourceAdapters.mjs` and `discovery.mjs` for release-folder enumeration.
- Modify `skills/strategy-knowledge/scripts/lib/confluence-sync/syncLifecycle.mjs` and `tools/knowledge-dashboard/lib/syncRunRegistry.mjs` for immutable target expansion.
- Modify `tools/knowledge-dashboard/lib/syncRunAdapter.mjs` and `tools/knowledge-dashboard/server.mjs` only where the public run contract must expose all-release targets.
- Add pure helpers beside the existing modules when a function would otherwise exceed the repository’s size/readability constraints.

### Storage and aggregation

- Modify `skills/strategy-knowledge/scripts/lib/corpus/corpusBuild.mjs` and `skills/strategy-knowledge/scripts/lib/confluence-sync/syncLifecycle.mjs` to partition output by source and release.
- Modify `tools/knowledge-dashboard/lib/releaseReader.mjs` and related API readers for new paths plus legacy fallback.
- Add aggregation tests for artifact, lineage, release, and staging indexes.

### Stage 5 and evidence

- Update `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` with the merged state and fresh evidence.
- Add a mandatory tracked evidence manifest under `docs/stage-evidence/knowledge-dashboard-regression/` for every shipped implementation stage. It must include base SHA, branch head SHA, fetched merge SHA, commands, exit codes, and SHA-256 hashes for every curated screenshot and API capture.
- Keep raw browser evidence under `output/playwright/knowledge-dashboard-regression/`.

## Stage 0 — Documentation baseline

**Milestone:** Governing spec and implementation plan are committed and available on `origin/main` before code stages begin.

### Task 0.1: Review and validate the governing documents

**Files:**

- Review: `docs/superpowers/specs/2026-08-06-knowledge-dashboard-regression-recovery.md`
- Review: `docs/superpowers/plans/2026-08-06-knowledge-dashboard-regression-recovery.md`

- [ ] Run a forbidden-marker scan against both governing documents and confirm it finds no plan/spec placeholders.
- [ ] Run `git diff --check`.
- [ ] Commit the documents with `docs: specify knowledge dashboard regression recovery`.
- [ ] Ship the documentation branch through a PR to `main`, merge it, fetch `origin/main`, and use the merge commit as the base for Stage 1.

## Stage 1 — Home resilience and Glossary restoration

**Milestone:** Home displays articles despite optional promotion-history failure, and Glossary is a working first-class destination.

**Branch:** `codex/knowledge-dashboard-regression-s1`

### Task 1.1: Make optional evaluation history non-blocking

**Files:**

- Create: `tools/knowledge-dashboard/test/dashboardJobsController.test.mjs`
- Create: `tools/knowledge-dashboard/test/appStartup.test.mjs`
- Modify: `tools/knowledge-dashboard/static/dashboardJobsController.js`
- Modify: `tools/knowledge-dashboard/static/app.js`

**Interfaces:**

- `dashboardJobsController.load()` must resolve required job data even when `api.evaluationPromotions()` rejects.
- The resolved state must include an optional diagnostic with the failed job name and message.

- [ ] Add one failing controller test where `evaluationPromotions` rejects with `EVALUATION_PERSISTENCE_FAILED` and required artifacts still resolve.
- [ ] Run `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs` and confirm the new test fails because the current `Promise.all` rejects.
- [ ] Add one failing startup test asserting the Home view contains article data and a non-blocking warning instead of the fatal startup error.
- [ ] Add one failing startup test where an ancillary release/summary reader rejects and the inventory still renders with a degraded-data diagnostic.
- [ ] Implement the smallest required/optional load split using immutable result objects; do not weaken server-side promotion validation.
- [ ] Rerun both focused tests and confirm they pass.

### Task 1.2: Restore Glossary as a route

**Files:**

- Test: `tools/knowledge-dashboard/test/viewState.test.mjs`
- Create: `tools/knowledge-dashboard/test/renderRegistry.test.mjs`
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/renderShared.js`
- Modify: `tools/knowledge-dashboard/static/render.js`
- Modify: `tools/knowledge-dashboard/static/app.js` only if route action wiring needs correction.

- [ ] Add failing tests asserting `glossary` is in the navigation IDs, has a label, and resolves to the existing Glossary renderer.
- [ ] Add a failing test proving an unknown route reports an explicit diagnostic instead of rendering Inventory.
- [ ] Run the focused Vitest files and observe failure.
- [ ] Register Glossary in the route and renderer maps, preserve current Glossary controller/API actions, and make route validation explicit.
- [ ] Add a route-state test for direct `#/glossary` reload and selected-term mutation targeting.
- [ ] Rerun focused tests and confirm they pass.

### Task 1.3: Browser smoke for Home and Glossary

**Files:**

- Test/modify: `tools/knowledge-dashboard/test/browser/` only if an existing contract test is the correct home for the regression assertion.
- Evidence: `output/playwright/knowledge-dashboard-regression/stage-1/`

- [ ] Start the dashboard on port 4319 with the existing repository command.
- [ ] Use the Playwright skill and CLI with fresh snapshots to verify Home shows articles when the promotion endpoint is unavailable.
- [ ] Navigate to Glossary and verify seeded terms plus existing preview/save/archive controls.
- [ ] Capture inspected desktop and mobile screenshots and console output under the Stage 1 evidence directory.
- [ ] Run `npm test` and `git diff --check`.
- [ ] Commit Stage 1, run the ship workflow, create the PR, merge it to `main`, fetch the merge commit, and record the PR/merge SHA in the handoff.

## Stage 2 — All-release discovery and target expansion

**Milestone:** All-source runs discover every release folder under every configured root and freeze deterministic child targets; explicit single-release runs remain exact.

**Branch:** `codex/knowledge-dashboard-regression-s2`

### Task 2.1: Add pure release-folder classification and target expansion

**Files:**

- Create: `skills/strategy-knowledge/scripts/test/confluence-sync/releaseDiscovery.test.mjs`
- Create: `skills/strategy-knowledge/scripts/lib/confluence-sync/releaseTargets.mjs`

**Interfaces:**

~~~js
export function normalizeReleaseKey(title) { /* returns stable comparable key */ }
export function selectReleaseFolders(children, releaseFolderPattern) { /* returns sorted folders */ }
export function expandAllReleaseTargets(sources, discoveredFolders) { /* returns frozen target list */ }
~~~

- [ ] Add a failing fixture test with one source containing `26.07`, `26.08`, and a non-release child; assert valid folders appear in deterministic order.
- [ ] Add a failing collision test with two matching folders that normalize to one key but have different page IDs; assert `RELEASE_KEY_COLLISION` and both page IDs are reported.
- [ ] Add a failing multi-source test proving every configured root contributes targets.
- [ ] Add a failing explicit-release test proving only the requested release target is returned.
- [ ] Implement pure normalization, matching, deduplication, and sorting without network or filesystem access.
- [ ] Rerun the focused tests and confirm they pass.

### Task 2.2: Discover all release folders from the live adapter

**Files:**

- Test: `skills/strategy-knowledge/scripts/test/confluence-sync/sourceAdapters.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/confluence-sync/sourceAdapters.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/confluence-sync/sourceAdapters.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/confluence-sync/discovery.mjs`

- [ ] Add a failing adapter test with a mocked root containing two release folders and one ordinary page; assert one remote read produces the complete folder list.
- [ ] Add a failing test for an empty root and a missing/invalid release page with a typed diagnostic.
- [ ] Add a failing test for an inaccessible configured root and assert all-source discovery fails closed without creating a partial parent run.
- [ ] Implement `listReleaseFolders` at the I/O edge and keep filtering/sorting delegated to the pure helper.
- [ ] Preserve the current `listPages(release)` behavior for explicit single-release calls.
- [ ] Rerun focused tests.

### Task 2.3: Freeze parent-run children

**Files:**

- Test: `tools/knowledge-dashboard/test/syncRunRegistry.test.mjs`
- Create: `tools/knowledge-dashboard/test/syncRunAdapter.test.mjs`
- Modify: `tools/knowledge-dashboard/lib/syncRunRegistry.mjs`
- Modify: `tools/knowledge-dashboard/lib/syncRunAdapter.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`

- [ ] Add failing registry tests asserting an all-source run creates one immutable child per discovered `(source_id, release)` target.
- [ ] Add a failing test proving later discovery changes do not mutate the active parent scope.
- [ ] Add a failing test proving explicit `release: "26.08"` creates exactly one child.
- [ ] Add a failing test proving two releases of one source use distinct `target_key` values and retry attempts do not overwrite either target.
- [ ] Document and test the public contract: `POST /api/sync-runs` with `{ scope: 'all-configured-sources' }` performs discovery, while `runConfluenceSync({ release: '26.08' })` and `cmd-sync-confluence --release 26.08` perform one explicit target.
- [ ] Implement discovery-before-run creation, deterministic target freezing, and parent aggregation without mutating input arrays.
- [ ] Rerun focused tests and then `npm test`.

### Task 2.4: Ship Stage 2

- [ ] Run fixture-backed sync tests with at least two release folders.
- [ ] Record commands and results in the handoff.
- [ ] Commit, open a PR to `main`, merge after verification, fetch `origin/main`, and record the merge SHA.

## Stage 3 — Partitioned storage and aggregated readers

**Milestone:** Processing one release cannot overwrite another release’s output, and dashboard readers expose all release results with legacy compatibility.

**Branch:** `codex/knowledge-dashboard-regression-s3`

### Task 3.1: Partition mirrors and manifests

**Files:**

- Test: `skills/strategy-knowledge/scripts/test/confluence-sync/sync-lifecycle.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/confluence-sync/syncLifecycle.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/corpus/corpusBuild.mjs`

- [ ] Add failing tests asserting two releases resolve distinct mirror, manifest, inventory, and staging paths beneath the configured output root.
- [ ] Add a failing overwrite-protection test: process `26.07`, then `26.08`, and assert both manifests and release indexes remain readable.
- [ ] Add a failing collision test proving identical page keys in two releases produce source/release-qualified records rather than overwrite.
- [ ] Add a failing partial-write test proving an incomplete new partition is an error and never falls back to the legacy `26.08` path.
- [ ] Implement source/release partitioning at the path-resolution boundary and pass explicit paths into corpus building.
- [ ] Preserve atomic write behavior and existing explicit-release output compatibility.
- [ ] Rerun focused tests.

### Task 3.2: Aggregate indexes and expose all releases

**Files:**

- Test: `tools/knowledge-dashboard/test/readers.test.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`
- Modify: `tools/knowledge-dashboard/lib/releaseReader.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`

- [ ] Add failing reader tests with two source/release partitions and one legacy `26.08` path; assert the reader returns a deterministic combined release list without duplicate artifacts.
- [ ] Add a failing reader test where the new partition directory exists but its manifest is invalid; assert a partial-write diagnostic and no legacy fallback.
- [ ] Add failing API tests for all-release summary counts and child statuses; add lifecycle tests for explicit-release filtering.
- [ ] Implement canonical new-path reads with legacy fallback only when the partitioned path is absent.
- [ ] Keep production `knowledge/` read semantics separate from sync staging; do not auto-publish.
- [ ] Rerun focused tests and `npm test`.

### Task 3.3: Ship Stage 3

- [ ] Run a fixture-backed two-release sync and inspect both manifests and index files.
- [ ] Capture API responses as evidence.
- [ ] Commit, open a PR to `main`, merge after verification, fetch `origin/main`, and record the merge SHA.

## Stage 4 — Stage 5 reconciliation and full regression QA

**Milestone:** The stale handoff is corrected, Stage 5 is rechecked from the merged state, and all regressions have automated and browser evidence.

**Branch:** `codex/knowledge-dashboard-regression-s4`

### Task 4.1: Reconcile the handoff

**Files:**

- Modify: `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md`

- [ ] Record the Stage 5 merged PR/commit from `git log` and `git remote -v` evidence.
- [ ] Replace pending-only wording with the actual post-merge state.
- [ ] Add a dated command ledger for Stage 5 smoke, including pass/fail output and evidence paths.
- [ ] Keep the publication-transaction contract blocker explicit if it remains unresolved.
- [ ] Verify the handoff contains no claim unsupported by a command or captured evidence.

### Task 4.2: Run full browser regression verification

**Files:**

- Evidence: `output/playwright/knowledge-dashboard-regression/stage-4/`
- Optional test changes: `tools/knowledge-dashboard/test/browser/`

- [ ] Follow the QA skill’s Playwright setup and use fresh snapshot references.
- [ ] Verify Home articles and non-blocking diagnostics.
- [ ] Verify Glossary navigation, term table, preview, and safe mutation controls.
- [ ] Verify all-source sync presents every fixture release target and the explicit `cmd-sync-confluence --release 26.08` path processes only that target.
- [ ] Verify failed discovery for one configured root is visible as a typed diagnostic and does not appear as a successful partial run.
- [ ] Verify responsive desktop/mobile rendering and inspect every screenshot.
- [ ] Run `npm test`, `git diff --check`, and the focused dashboard/sync test suites.

### Task 4.3: Final review and ship

- [ ] Dispatch a final whole-branch reviewer with the spec, plan, diff, test output, and evidence paths.
- [ ] Resolve any load-bearing review finding with a bounded fix and scoped re-review.
- [ ] Commit the reconciled handoff and evidence manifest.
- [ ] Run the ship workflow and merge the final PR into `main`.
- [ ] Fetch `origin/main` and verify the final merge commit contains all four regression fixes and the handoff update.

## Execution protocol

For every implementation task, the controller must:

1. Generate a task brief from this plan.
2. Record the current base SHA.
3. Dispatch one fresh implementer subagent with explicit file ownership and the cheaper implementation model.
4. Have the implementer write tests first, run the failing test, implement, rerun tests, self-review, and commit.
5. Inspect the diff and dispatch a task reviewer for spec compliance and code quality.
6. Fix findings through the documented review loop before marking the task complete.
7. Never dispatch overlapping write scopes in parallel.

The controller does not pause for a routine progress confirmation between tasks. It stops only for an unresolved blocker, an unresolvable merge conflict, a failing in-branch gate, or a required user decision not covered by this specification.

## Final acceptance commands

~~~bash
npm test
git diff --check
npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs
npx vitest run skills/strategy-knowledge/scripts/test/confluence-sync/releaseDiscovery.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sourceAdapters.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sync-lifecycle.test.mjs
npx vitest run tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/syncRunAdapter.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs
~~~

The final browser evidence must show Home with articles, Glossary restored, an all-release sync scope containing every configured-root release folder, explicit single-release scope, and the reconciled Stage 5 handoff.

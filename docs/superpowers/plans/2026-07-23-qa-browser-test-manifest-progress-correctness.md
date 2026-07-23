# qa-browser-test Manifest/Progress Correctness (A1–A3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Checklist 1 of 4 — execute first.

**Goal:** Make the frozen `coverage_execution_manifest.json` the single identity authority for v2 browser units (A1), close the fail-open v2 detection and unify serial/parallel eligibility behind one predicate with persisted machine-readable blocked reasons (A2), and version the manifest schema with tagged iteration/acceptance checks while preserving every existing frozen manifest through a genuine legacy builder path (A3).

**Architecture:** A new pure `manifestReconcile` module diagnoses missing/extra/duplicate projection IDs and materializes/quarantines; freeze-time seeds one pending `task.scenarios` entry per browser unit; all v2 denominators derive from manifest browser units. A single `eligibility` module serves serial, parallel, and (later) `prep-batch` selection, and persists blocked reasons before stage completion. `manifest_schema_version: 2` introduces the `check_kind` tagged union with content-addressed acceptance checks bound through explicit `acceptance_fixture_bindings`; resume re-derives hashes with the schema-matched builder so frozen files are never rewritten.

**Tech Stack:** Node.js 22+ ESM, Vitest, existing coverage-contract modules, `lib/canonical-json.mjs`, BCIN-8337/BCIN-8171 SHA-pinned real-plan fixtures, frozen BCIN-8194 run (temp copies only).

## Global Constraints

- All roadmap constraints apply (`2026-07-23-qa-browser-test-friction-fixes-roadmap.md`).
- Never mutate `output/qa-browser-test/BCIN-8194/` or the SHA-pinned fixtures under `test/fixtures/coverage-contract-real-plans/` (`fixtureProvenance.test.mjs` guards bytes).
- Never rewrite a frozen `coverage_execution_manifest.json`; legacy compatibility is achieved by re-deriving the legacy shape at comparison time.
- Acceptance checks must NEVER enter `activateMasterFailure`/`activateSecondaryFailure` dimension/value expansion (`scheduler.mjs:96-112`).
- The true-v1 branch must not gain typed authoring/consumption dependencies (today it has none — pin that with a regression test).

## Current Seams (verified 2026-07-23; paths under `skills/qa-browser-test/scripts`)

- IDs: `buildExecutionUnitId(sourceId, surface, mode)` = `` `${sourceId}--${surface}--${mode}` `` (`lib/coverage-contract/executionUnitId.mjs:5-7`); no parser/validator of the grammar exists.
- Checks: single untagged shape `{check_id, source_scenario_id, unit_id, dimension, value, fixture_name, coverage_depth, status_kind}`; `buildCheckId` hashes `{contractVersion, sourceId, unitId, dimension, value}` (`checkId.mjs:8-11`); zero-iteration scenarios produce units with NO checks; secondary candidates degrade to `{dimension:null, value:null}` (`manifestBuilder.mjs:93-105`).
- Freeze/compare: `freezeManifest` hashes canonical-stringified manifest minus `content_hash` (`manifestFreeze.mjs:11-24`); `assertManifestNotStale` (`runStage.mjs:795-806`) re-derives with the CURRENT builder — any schema change breaks resume of old manifests.
- v1/v2: `isCoverageContractV2(parsedPlan)` = any `Iterates:` (`runStage.mjs:705-707`); doc marker `V2_MARKER_RE = /coverage_contract_version:\s*2\b/` (`parseTestProgress.mjs:187`) activates v2 parsing independent of manifest existence; marker-without-manifest falls to the legacy eligibility branch where a v2 string `depends_on` throws `TypeError: .every is not a function` (`runStage.mjs:2187`).
- task.scenarios: rebuilt wholesale from parsed markdown at execution (`runStage.mjs:1899-1935`); `reconcileScenariosWithTask` drops task entries with no matching parsed id (`parseTestProgress.mjs:407-418`); `unit-commit/reconciler.mjs:270-282` ignores on-disk results for IDs absent from task.scenarios; `updateScenarioStatus` no-ops unknown ids (`workflowState.mjs:144-150`).
- Eligibility: pure `isUnitEligible` (`scheduler.mjs:19-37`); parallel composes `isPendingOrError && underAttemptCap && isUnblocked`, serial non-matrix uses only `isPendingOrError && underAttemptCap` — never `isUnblocked` (`runStage.mjs:2182-2204`); `selected.length === 0` completes the stage even with pending units (`:2213-2224`); blocked is synthesized only in the final report (`:2438-2455`).
- Counts: `validateCounts` emits aggregate `count_mismatch` only (`coverageValidator.mjs:59-74`); gateRouter routes it to `internalDefects` STOP.
- Evidence rendering: `formatCoverageEvidenceSection` drops entries with `dimension == null || value == null` (`finalReportBuilder.mjs:~35-52`).
- Real-plan fixture pins: BCIN-8337 `provenance.json` pins `browserUnits: 244` — the A1 regression's manifest side.

---

## Task 1: Pure manifest↔projection diagnosis and materialization (A1)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestReconcile.mjs`
- Create: `skills/qa-browser-test/scripts/test/coverage-contract/manifestReconcile.test.mjs`

**Interfaces:**
- `diagnoseProjection({ manifest, scenarios })` → `{ ok, missing: [unitId], extra: [unitId], duplicates: [unitId] }` — compares the manifest's ordered browser-unit ID set (`execution_units` where `kind === 'browser'`) against projection entry IDs. Order of `missing` follows manifest unit order.
- `materializeProjection({ manifest, scenarios })` → `{ scenarios, quarantined }` — result `scenarios` is manifest-ordered, one entry per browser unit: existing entries preserved (status/steps_pass intact), missing entries seeded `{ id, title: <from source scenario>, priority, status: 'pending' }`, duplicates collapsed to the first occurrence (later ones quarantined), extras moved to `quarantined` verbatim.
- Both pure; no I/O.

- [ ] **Step 1: Write failing unit tests** — small hand-built manifest (5 browser units + 1 unsupported): complete projection → ok, empty missing/extra/duplicates; projection missing 2 → exact IDs in manifest order; extra unknown ID → listed and quarantined; duplicated ID → reported and collapsed; unsupported units never expected in the projection; materialized output is manifest-ordered with seeded pending entries.
- [ ] **Step 2: Write the failing real-data regression (contract-mandated)** — build the manifest from the SHA-pinned BCIN-8337 fixture (`test/fixtures/coverage-contract-real-plans/BCIN-8337/qa_plan_final.md` via `parseQaPlan` + `buildManifest` + `freezeManifest`, as `coverageContractRealPlanSmoke.test.mjs` does); assert 244 browser units; construct a stale projection of exactly 190 entries by dropping a deterministic 54-unit subset; assert `diagnoseProjection` reports exactly those 54 IDs (deep-equal, ordered) and `materializeProjection` restores all 244 with the 54 seeded pending.
- [ ] **Step 3: Run to confirm red** — `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/manifestReconcile.test.mjs` → FAIL (module missing).
- [ ] **Step 4: Implement** (pure, < 50-line functions; Map-based single pass).
- [ ] **Step 5: Green.**
- [ ] **Step 6: Commit** — `git commit -m "feat(qa-browser-test): diagnose manifest-projection identity drift"`.

## Task 2: Freeze-time seeding, quarantine rejection, manifest denominators (A1)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-context/workflowState.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/parseTestProgress.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs`
- Tests: `test/run-context/workflowState.test.mjs`, `test/unit-commit/reconciler.test.mjs`, `test/runStageExecutionUsesTestProgress.test.mjs`, `test/showStatusCheckResults.test.mjs`, `test/run-reporting/finalReportBuilder.test.mjs`, new cases in `test/coverage-contract/manifestReconcile.test.mjs` consumers

**Interfaces:**
- At v2 freeze time (`generateCoverageExecutionManifest` success path, `runStage.mjs:716-783`): seed `task.scenarios` with one pending entry per browser unit via `materializeProjection`.
- v2 execution-time reconcile (`runStage.mjs:1899-1935`): replace wholesale rebuild with manifest-driven materialization; parsed markdown supplies mutable fields only. `reconcileScenariosWithTask` keeps v1 behavior byte-identical; v2 path routes through `materializeProjection`.
- Quarantine: extras persist to `<runDir>/quarantined_scenarios.json` (append-merge, atomic); mutating paths (`updateScenarioStatus`, `reconciler.mjs` scenario fold, `mark-scenario-dispatched` guard) reject quarantined/unknown v2 IDs with typed error `UNIT_NOT_IN_MANIFEST` instead of silent no-op/drop.
- Denominators: for v2 runs, `showStatus` totals, final-report totals, and reconciler summaries count over manifest browser units (materialized projection), never raw projection length.

- [ ] **Step 1: Failing tests** — (a) freeze seeds all browser units pending (subprocess or `runTestPlan` harness reuse); (b) execution-time reconcile with a truncated task.json restores missing units as pending and reports them; (c) result.json on disk for a manifest unit missing from task.scenarios is folded after materialization (today it's invisible — pin the fix in `reconciler.test.mjs`); (d) unknown-ID mutation → `UNIT_NOT_IN_MANIFEST`; (e) v1 runs byte-identical through `reconcileScenariosWithTask` (regression); (f) final report + showStatus denominators equal manifest browser-unit count when projection was stale.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green** (focused suites above).
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): make frozen manifest the unit identity authority"`.

## Task 3: v2 ID grammar + fail-closed manifest contract (A2)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/executionUnitId.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs`
- Tests: `test/coverage-contract/executionUnitId.test.mjs`, `test/runStageExecutionLegacyResume.test.mjs`, `test/progress-tracking/progressReconciler.test.mjs`

**Interfaces:**
- `parseExecutionUnitId(id)` → `{ sourceId, surface, mode } | null`; `isV2UnitId(id)` — grammar `scenario-NN--<surface>--<mode>` (`^scenario-\d+--\S+--\S+$`, round-trips `buildExecutionUnitId`).
- Fail-closed: before ANY v2 mutation (execution stage entry, progress reconcile, unit commit paths), a v2 progress marker (`V2_MARKER_RE`) or v2-shaped scenario ID without a readable frozen `coverage_execution_manifest.json` throws typed `V2_MANIFEST_REQUIRED` — replacing today's silent gate-null + latent `TypeError` at `runStage.mjs:2187`.
- True-v1 regression pin: a v1 run (no Iterates, no marker, `scenario-NN` ids) never constructs typed dependencies (assert `buildTypedDependencies` unreached / manifest absent) and still executes byte-identically.

- [ ] **Step 1: Failing tests** — grammar round-trip + rejections (`scenario-3`, `scenario-03--Library`, arbitrary tokens); marker-without-manifest → `V2_MANIFEST_REQUIRED` before any task.json/progress write (assert files byte-unchanged after the failed invocation); v2-shaped ID in progress without manifest → same; v1 unaffected.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): fail closed on v2 identity without frozen manifest"`.

## Task 4: One shared eligibility predicate for serial + parallel (A2)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs`
- Create: `skills/qa-browser-test/scripts/test/coverage-contract/eligibility.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (replace the divergent `selectFrom` composition at `:2182-2204`)
- Tests: `test/runStageExecutionParallel.test.mjs`, `test/runStageRetry.test.mjs`, `test/runStageArtifactReady.test.mjs`

**Interfaces:**
- `evaluateUnitEligibility({ scenario, dependencyView, statusById, events, setupBlocked, filters, maxSpawnAttempts })` → `{ eligible: true } | { eligible: false, reason: { code, detail } }` with reason codes exactly: `DEPENDENCY_UNMET` (names the unmet edge + producer status), `SETUP_BLOCKED` (failing setup check id), `FILTERED_OUT` (filter expression), `TERMINAL_STATE` (current status), `RETRY_EXHAUSTED` (attempt count vs cap).
- `selectEligibleUnits({ candidates, evaluate, limit })` → `{ selected, blocked: Map<unitId, reason> }` — ordered take-while like `selectUnblockedBatch`.
- Composition wraps the existing pure pieces (`isUnitEligible`, `computeSetupBlockedUnits` output, `underAttemptCap`, `isPendingOrError`, `filterByIds`) — no logic duplication; `scheduler.mjs` internals unchanged.
- Serial (`laneCount === 1`) and parallel (`laneCount > 1`) BOTH call `selectEligibleUnits`; serial takes `limit: 1`. Matrix path keeps its chapter gate but routes through the same evaluator for the common conditions.
- (Checklist 3 consumes this from `prep-batch` — keep the export surface stable.)

- [ ] **Step 1: Failing predicate tests** — one case per reason code with exact `reason` payloads; ordering preserved; limit honored; eligible unit passes all five gates.
- [ ] **Step 2: Failing parity regression** — a v2 run with an unmet `requires_pass` dependency: today serial dispatches it (missing `isUnblocked`) — assert serial now refuses exactly like parallel (this is the behavioral bug fix; document in the test name).
- [ ] **Step 3: Red → Step 4: Implement → Step 5: Green** (all execution suites).
- [ ] **Step 6: Commit** — `git commit -m "fix(qa-browser-test): share one eligibility predicate across serial and parallel"`.

## Task 5: Persist blocked reasons before stage completion (A2)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (`:2213-2224` completion path)
- Modify: `skills/qa-browser-test/scripts/lib/run-context/workflowState.mjs` (allow `blocked` in the scenario status enum + structured `status_reason`)
- Tests: `test/runStageExecutionInterimEnd.test.mjs`, `test/run-context/workflowState.test.mjs`, new `test/runStageBlockedPersistence.test.mjs`

**Interfaces:**
- When pending units remain but `selectEligibleUnits` returns none eligible: for each remaining pending unit, persist `{ status: 'blocked', status_reason: { code, detail } }` (the evaluator's exact reason) into task.scenarios AND the v2 progress store (runtime actor mutation), then complete the stage.
- Reasons are machine-readable JSON, not prose; final report consumes them verbatim (no more report-time synthesis of `'no result.json produced'` for these units).
- Re-entry: a later resume where the dependency is now satisfied flips `blocked` back to eligible (blocked-with-reason is not terminal for scheduling).

- [ ] **Step 1: Failing tests** — pending unit with unmet dependency at stage end → task.json + progress show blocked with `DEPENDENCY_UNMET` payload; resume after producer passes re-dispatches it; retry-exhausted unit persists `RETRY_EXHAUSTED` and is NOT re-dispatched; stage completion event still emitted.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): persist machine-readable blocked reasons"`.

## Task 6: Manifest schema versioning + genuine legacy freeze path (A3)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestFreeze.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (`assertManifestNotStale`, `:795-806`)
- Tests: `test/coverage-contract/manifestBuilder.test.mjs`, `test/coverage-contract/manifestFreeze.test.mjs`, new `test/coverage-contract/manifestSchemaCompat.test.mjs`

**Interfaces:**
- `resolveManifestSchemaVersion(manifest)` → `manifest.manifest_schema_version ?? 1` (missing = legacy v1).
- `buildManifest(...)` emits `manifest_schema_version: 2` on all NEW manifests; `buildManifestLegacy(...)` preserves today's exact output (no version field, untagged checks) — extract, don't fork-drift: both share the unit/fixture helpers; only check generation differs.
- Resume: `assertManifestNotStale` re-derives with the builder matching the ON-DISK schema version (v1 → `buildManifestLegacy`) before hash comparison; frozen bytes never rewritten; a v1 manifest resumes with zero staleness report.
- Commit a frozen legacy-manifest fixture (built from `coverage-contract-v2/inline_qa_plan.md` at the pre-change builder output, with provenance note) so the legacy path is pinned against future drift — today no frozen manifest fixture exists.

- [ ] **Step 1: Failing tests** — new build carries version 2; legacy builder output deep-equals the committed pre-change fixture, hash-stable; resume against the legacy fixture passes staleness with the current code; version-2 manifest resumed by the version-2 path.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Run the BCIN-8194 temp-copy compatibility check now** (its manifest has no `manifest_schema_version`): resume reports no staleness; `content_hash` byte-identical.
- [ ] **Step 6: Commit** — `git commit -m "feat(qa-browser-test): version manifest schema with legacy freeze path"`.

## Task 7: Tagged check union + acceptance generation + bindings (A3)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/checkId.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/fixtureCoverage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierBuilder.mjs` (+ both `qa-dep-classifier.agent.md` mirrors)
- Tests: `test/coverage-contract/checkId.test.mjs`, `test/coverage-contract/manifestBuilder.test.mjs`, `test/coverage-contract/fixtureCoverage.test.mjs`, `test/depClassifierBuilderAudit.test.mjs`

**Interfaces:**
- Schema-2 checks: iteration checks gain `check_kind: 'iteration'` (fields otherwise unchanged); acceptance checks are `{ check_id, check_kind: 'acceptance', source_scenario_id, unit_id, action, expected, fixture_name, coverage_depth, status_kind: 'required' }`.
- Generation: for each ZERO-iteration source scenario, one acceptance check per expected-bearing source step (`steps[].expected` non-empty — `parseQaPlan.mjs:77-122` already folds level-6 expected into the owning action) per browser unit. Setup-only steps (empty expected) remain setup instructions — no check.
- `buildAcceptanceCheckId({ contractVersion, unitId, action, expected })` — SHA-256 over canonical JSON of `{ check_kind: 'acceptance', contractVersion, unitId, action, expected }`. NEVER `<unit-id>--ac`.
- `acceptance_fixture_bindings[]` in objects_to_create: `{ source_scenario_id, action_fingerprint?, fixture_name, surface? }` — explicit, optionally surface-scoped, resolved by the same surface-scoped-wins rule as `iteration_fixture_bindings` (`fixtureCoverage.mjs:118-122`); fixture identity is NEVER inferred from Common Setup prose. `validateFixtureCoverage` extends to acceptance bindings (missing/dangling symmetry).
- Legacy builder (Task 6) remains untagged — untouched.

- [ ] **Step 1: Failing tests** — tagged union on schema-2 output; zero-iteration scenario with 3 expected-bearing steps + 2 setup-only steps → exactly 3 acceptance checks per browser unit; content-addressed IDs stable/distinct (same action+expected on two units → different IDs; two identical steps in one unit → same ID collapses with dedup warning); `expected_counts.checks` includes acceptance; bindings resolution incl. surface-scoped; missing binding for an acceptance-checked scenario with a declared fixture requirement → gate violation; no binding required when the scenario names no fixture.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): add tagged acceptance checks with explicit bindings"`.

## Task 8: Consumer updates — validator, renderer, results, scheduler, reports, carry-forward (A3)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/coverageValidator.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/checkResult.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/scheduler.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestFreeze.mjs` (`carryForwardResults`)
- Modify: `skills/qa-browser-test/scripts/lib/test-plan/progressScaffold.mjs` (render acceptance checks in unit scaffolds)
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs` (evidence section must render acceptance checks instead of dropping null-dimension rows)
- Modify: `skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs`
- Tests: corresponding suites + `test/coverageContractE2E.test.mjs` end-to-end case for a zero-iteration v2 plan

**Interfaces:**
- Validator: schema-aware — v2 requires every zero-iteration browser unit to carry its acceptance checks (`missing_check` extended); legacy validation path untouched for schema-1.
- `deriveCheckResults`/`toCheckResult` carry `check_kind`, `action`, `expected`; journal/mark-check unchanged wire format (check_id-addressed).
- Scheduler: `activateMasterFailure`/`activateSecondaryFailure` filter to `check_kind === 'iteration'` — acceptance checks never expand (explicit test: failing acceptance check triggers zero `checks_activated`).
- `carryForwardResults`/`canCarryForwardCheck`: acceptance results carry forward on identical `check_id` + fixture/env/contract fingerprints, same as iteration.
- Reports: coverage evidence renders acceptance rows as `action → expected` with status; totals include both kinds.

- [ ] **Step 1: Failing tests per consumer** (validator missing-acceptance; renderer scaffold shows acceptance checks; results tagging; scheduler non-expansion; report rendering; carry-forward) + one E2E: parse→build→freeze→scaffold→journal→derive→report for a zero-iteration plan.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green** (`npx vitest run skills/qa-browser-test/scripts/test/coverage-contract test/coverageContractE2E.test.mjs` + touched suites).
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): thread tagged checks through validator, scheduler, reports"`.

## Task 9: Frozen BCIN-8194 compatibility suite + release gate

**Files:**
- Create: `skills/qa-browser-test/scripts/test/bcin8194Compat.e2e.test.mjs` (skipped-unless-fixture-present guard: resolves the frozen run at the main checkout path, copies to a Vitest temp dir)
- Modify: `CHANGELOG.md`, `VERSION`
- Modify: `skills/qa-browser-test/SKILL.md` + `reference/cli-flags.md` (schema versioning + blocked-reason semantics), `test/skillMdContent.test.mjs`

**Steps:**
- [ ] **Step 1: Write the compatibility suite** against a TEMP COPY of `output/qa-browser-test/BCIN-8194/`: frozen manifest bytes + `content_hash` unchanged after a full reconcile+resume pass; resume reports no schema staleness; completed statuses and check journals preserved; completed units not selected for redispatch; status totals stable before/after; original directory untouched (hash the source tree before/after).
- [ ] **Step 2: Run it → fix anything it exposes → green.**
- [ ] **Step 3: Full gate** — `npx vitest run skills/qa-browser-test/scripts/test && npm test && git diff --check`.
- [ ] **Step 4: Docs + VERSION/CHANGELOG bump; commit** — `git commit -m "feat(qa-browser-test): release manifest identity authority and tagged checks"`.

## Acceptance Checklist

- [ ] Manifest owns the ordered browser-unit ID set; task.scenarios is a projection; freeze seeds pending entries; missing materialized, extras quarantined and rejected on mutation; denominators manifest-derived; 244-vs-190 regression reports the exact 54 IDs.
- [ ] v2 marker/ID without frozen manifest fails typed before mutation; v1 gains no inferred dependencies (pinned).
- [ ] Serial and parallel share `evaluateUnitEligibility`; pending-but-ineligible persists blocked with exact machine-readable reasons before stage completion.
- [ ] `manifest_schema_version` present on new manifests; missing = legacy v1 with genuine re-derivation path; frozen files never rewritten.
- [ ] Tagged union checks; per-expected-step acceptance checks for zero-iteration scenarios; content-addressed acceptance IDs; explicit optionally-surface-scoped `acceptance_fixture_bindings`; acceptance never in failure expansion; carry-forward, renderer, validator, scheduler, reports updated.
- [ ] BCIN-8194 temp-copy suite green; `npm test` + `git diff --check` green.

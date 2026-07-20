# High-Priority Residual Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close GitHub issue #374 with a repeatably green root test gate, then resolve the remaining high-priority correctness and reliability defects recorded in `TODOS.md`.

**Architecture:** Treat issue #374 as the release blocker and deliver it first as one self-contained change. Deliver each remaining P1 workstream as a separate TDD commit so browser orchestration, durable-knowledge sync, Jenkins discovery, and EKS capture behavior cannot obscure one another. Preserve the repository's functional core / imperative shell split: selection, classification, and reporting decisions stay pure; filesystem, process, and cluster effects remain at existing boundaries.

**Tech Stack:** Node.js 22+, ESM, Vitest 4.1.10, Bash, Bats, native `fetch`, npm lockfiles.

## Global Constraints

- Follow `AGENTS.md` and `CLAUDE.md`: TDD is mandatory, data is immutable, and new shared mutable state is forbidden.
- Keep every module at or below 200 lines and every function at or below 50 lines. Extract pure helpers when a touched function would exceed either limit.
- Do not add GitHub Actions, new credential paths, positional webhook arguments, Axios, or duplicated environment/output/notification clients.
- Run every RED command before its implementation edit and record the expected assertion failure in the commit notes.
- Use exact dependency versions for the test-runtime fix so all three lockfiles resolve the same Vitest release.
- Do not suppress test-worker errors with `dangerouslyIgnoreUnhandledErrors`, stderr filtering, or exit-code rewriting.
- Do not close issue #374 until the three-run soak gate in Task 2 passes.

---

## Task 1: Add the issue #374 regression guards

**Files:**

- Modify: `skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs`
- Modify: `lib/tests/spawn-timeout-budget.test.mjs`

### 1.1 Prove the nested subprocess budget is unsafe

- [ ] Add a repository-specific regression to `lib/tests/spawn-timeout-budget.test.mjs` that reads `skills/strategy-knowledge/scripts/test/run-sh.test.mjs` and fails when its module-level helper timeout multiplied by the two calls in the idempotency test exceeds Vitest's 30-second default. Keep this narrowly scoped; expanding the general parser to follow arbitrary module-level helpers remains a separate P2 item.

The assertion should name the file and show both budgets:

```js
expect(violations).toEqual([
  expect.objectContaining({
    file: 'skills/strategy-knowledge/scripts/test/run-sh.test.mjs',
    testTimeoutMs: 30_000,
    sequentialSpawnBudgetMs: 60_000,
  }),
])
```

- [ ] Run the RED test:

```bash
npx vitest run lib/tests/spawn-timeout-budget.test.mjs
```

Expected: FAIL because the current module-level `run()` helper has a 30,000 ms timeout and the re-run test invokes it twice.

### 1.2 Guard the Vitest 4 configuration shape

- [ ] Update `skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs` to require a top-level `maxWorkers: 6` in both root and orchestrator configs.
- [ ] Add negative assertions that neither config contains `poolOptions` or `dangerouslyIgnoreUnhandledErrors`.
- [ ] Add a root dependency assertion for exact `vitest: "4.1.10"`, and parity assertions for the orchestrator and gap-miner package manifests.

Use a result shape that produces actionable diffs:

```js
expect(readVitestPolicy(rootConfig)).toEqual({
  maxWorkers: 6,
  hasPoolOptions: false,
  ignoresUnhandledErrors: false,
})
```

- [ ] Run the RED test:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs
```

Expected: FAIL on the current Vitest 3 `poolOptions.threads.maxThreads` configuration and version mismatch.

### 1.3 Commit only the failing guards

- [ ] Commit:

```bash
git add lib/tests/spawn-timeout-budget.test.mjs skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs
git commit -m "test: guard issue 374 worker and subprocess budgets"
```

---

## Task 2: Close the issue #374 residual

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `vitest.config.js`
- Modify: `skills/qa-plan-orchestrator/package.json`
- Modify: `skills/qa-plan-orchestrator/package-lock.json`
- Modify: `skills/qa-plan-orchestrator/vitest.config.js`
- Modify: `skills/qa-plan-gap-miner/package.json`
- Modify: `skills/qa-plan-gap-miner/package-lock.json`
- Modify: `skills/strategy-knowledge/scripts/test/run-sh.test.mjs`
- Modify: `TODOS.md`

### 2.1 Make the strategy-knowledge subprocess fixture hermetic

- [ ] Create one empty temporary home for this test module, delete it after the module, and force all `run.sh` subprocesses to use it.
- [ ] Reduce the helper's per-spawn timeout from 30 seconds to 10 seconds so the two-call idempotency test has a maximum child-process budget of 20 seconds inside the 30-second Vitest budget.

Target structure:

```js
const TEST_HOME = mkdtempSync(join(tmpdir(), 'strategy-knowledge-home-'))

afterAll(() => rmSync(TEST_HOME, { recursive: true, force: true }))

function run(args, env = {}) {
  const childEnv = { ...process.env, HOME: TEST_HOME, ...env }
  delete childEnv.npm_config_prefix
  return spawnSync('bash', [RUN_SH, ...args], {
    cwd: SCRIPT_DIR,
    encoding: 'utf-8',
    timeout: 10_000,
    env: childEnv,
  })
}
```

The empty home prevents these router tests from sourcing a developer's NVM installation. Keep NVM behavior covered by `tests/bash/run-sh-help-no-nvm.bats` and npm-prefix isolation covered by `test-support/tests/npmPrefixIsolation.test.mjs`.

- [ ] Run:

```bash
npx vitest run skills/strategy-knowledge/scripts/test/run-sh.test.mjs lib/tests/spawn-timeout-budget.test.mjs test-support/tests/npmPrefixIsolation.test.mjs
bats tests/bash/run-sh-help-no-nvm.bats
```

Expected: PASS; the idempotency test completes without approaching its parent timeout.

### 2.2 Upgrade all participating Vitest runtimes

- [ ] Pin `vitest` to exact version `4.1.10` in root, qa-plan-orchestrator, and qa-plan-gap-miner `package.json` files.
- [ ] Replace legacy pool configuration in both configs:

```js
export default defineConfig({
  test: {
    maxWorkers: 6,
  },
})
```

- [ ] Refresh each lockfile from its owning directory:

```bash
npm install --package-lock-only
npm install --package-lock-only --prefix skills/qa-plan-orchestrator
npm install --package-lock-only --prefix skills/qa-plan-gap-miner
```

- [ ] Confirm all three lockfiles resolve Vitest 4.1.10:

```bash
node -e "for (const p of ['package-lock.json','skills/qa-plan-orchestrator/package-lock.json','skills/qa-plan-gap-miner/package-lock.json']) { const l=require('./'+p); console.log(p, l.packages['node_modules/vitest']?.version) }"
```

Expected: each line ends in `4.1.10`.

### 2.3 Run targeted compatibility gates

- [ ] Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs lib/tests/spawn-timeout-budget.test.mjs
npm test --prefix skills/qa-plan-orchestrator
npm test --prefix skills/qa-plan-gap-miner
```

Expected: PASS with no `onTaskUpdate`, `Channel closed`, unhandled worker error, or deprecated `poolOptions` output.

### 2.4 Run the issue closure soak

- [ ] Run the root gate three consecutive times, retaining each log:

```bash
for run in 1 2 3; do ./test-all.sh 2>&1 | tee "/tmp/qa-skills-issue-374-run-${run}.log" || exit 1; done
```

Expected for every run:

- exit code 0;
- all four `test-all.sh` gate summaries are green;
- no `[vitest-worker]: Timeout calling "onTaskUpdate"`;
- no `Channel closed` or unhandled worker error.

- [ ] Verify the retained logs:

```bash
if rg -n 'onTaskUpdate|Channel closed|Unhandled Error|unhandled worker' /tmp/qa-skills-issue-374-run-*.log; then exit 1; fi
```

Expected: no matches and exit code 0.

### 2.5 Record closure state

- [ ] Update the issue #374 section in `TODOS.md` with the pinned version, config migration, hermetic nested-timeout fix, and three-run soak evidence.
- [ ] Mark the strategy-knowledge timeout item complete only after the focused test and soak both pass.
- [ ] Leave any plan that depends on a stable root gate locked until this task's evidence is recorded.
- [ ] Commit:

```bash
git add package.json package-lock.json vitest.config.js skills/qa-plan-orchestrator/package.json skills/qa-plan-orchestrator/package-lock.json skills/qa-plan-orchestrator/vitest.config.js skills/qa-plan-gap-miner/package.json skills/qa-plan-gap-miner/package-lock.json skills/strategy-knowledge/scripts/test/run-sh.test.mjs TODOS.md
git commit -m "fix: eliminate issue 374 test worker flake"
```

### 2.6 Defined fallback if the soak still reproduces

Do not apply this fallback preemptively. If Vitest 4.1.10 still produces the worker-RPC failure:

- [ ] Add a dedicated Vitest project for subprocess-heavy specs and set only that project to `maxWorkers: 1`.
- [ ] Keep ordinary unit tests at `maxWorkers: 6`.
- [ ] Make `test-all.sh` run both projects as separate named gates and aggregate their real exit codes.
- [ ] Repeat the same three-run soak. Never hide or rewrite worker stderr.

---

## Task 3: Count Stage 6 attempts at dispatch, not manifest emission

**Files:**

- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStageMarkDispatched.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStageSubCommands.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageRetry.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
- Modify: `skills/qa-browser-test/SKILL.md`

### 3.1 Write the retry-accounting regression tests

- [ ] In `runStageRetry.test.mjs`, emit the Stage 6 execution manifest three times without calling `mark-scenario-dispatched`.
- [ ] Assert `readEvents(runDir)` contains zero `scenario_start` events and that the emitted request still has `generation: 1`.
- [ ] Add a test showing three actual dispatch marks create attempts 1, 2, and 3, while a fourth manifest build is capped because the dispatch history is exhausted.
- [ ] In `runStageMarkDispatched.test.mjs`, assert that marking the same scenario and generation twice is idempotent, while generation 2 produces a second start event.
- [ ] Run RED tests:

```bash
npx vitest run skills/qa-browser-test/scripts/test/runStageRetry.test.mjs skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```

Expected: FAIL because `runStage.mjs` currently appends `scenario_start` during manifest emission and the serial request does not carry authoritative generation metadata.

### 3.2 Move the state transition to the dispatch command

- [ ] Remove the `appendScenarioStartEvent` loop from Stage 6 manifest emission in `runStage.mjs`.
- [ ] Calculate `generation` once from recorded dispatch events and put it on every serial and parallel manifest request.
- [ ] Pass that value through `buildScenarioManifest` / `buildParallelScenarioManifest` without recomputing it.
- [ ] Require a positive `--attempt` or `--generation` for `mark-scenario-dispatched`; do not silently convert malformed input to 1.
- [ ] Keep `runStageMarkDispatched.mjs` as the sole writer of the `scenario_start` event for real dispatches.

The authoritative transition remains:

```js
await appendScenarioStartEvent(runDir, {
  stage,
  attempt: generation,
  scenario_id: unitId,
  timestamp: ts,
})
```

### 3.3 Update the orchestrator contract

- [ ] Update both serial and parallel instructions in `skills/qa-browser-test/SKILL.md`:

```text
mark-scenario-dispatched <runDir> <id> --subagent qa-scenario-executor --manifest-path <path> --attempt <request.generation>
```

- [ ] Add a content test in `skillMdV2.test.mjs` or `skillMdContent.test.mjs` proving the generation argument is present.
- [ ] Run the focused suite again; expected PASS.
- [ ] Commit:

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/lib/runStageMarkDispatched.mjs skills/qa-browser-test/scripts/lib/runStageSubCommands.mjs skills/qa-browser-test/scripts/test/runStageRetry.test.mjs skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs skills/qa-browser-test/scripts/test/skillMdV2.test.mjs skills/qa-browser-test/SKILL.md
git commit -m "fix: count scenario attempts only on dispatch"
```

---

## Task 4: Make coverage-contract failures actionable and fail closed

**Files:**

- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/checkResult.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/coverage-contract/checkResult.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/atomicUnitCommitCheck.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/coverage-contract/manifestWiring.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/reviewExhaustion.test.mjs`

### 4.1 Name missing required check IDs

- [ ] Add pure-helper tests for:

```js
pendingRequiredCheckIds(checkResults)
```

Required behavior:

- returns sorted IDs whose final status is `pending` and whose status kind is required;
- excludes conditional checks;
- returns an empty array for complete journals;
- never mutates the input.

- [ ] Add `commitUnit` integration tests that spy on `console.warn` and assert:
  - an incomplete required journal names `check-string`;
  - an omitted conditional check does not warn;
  - a complete required journal does not warn;
  - result status and exit semantics remain unchanged.
- [ ] Run RED tests:

```bash
npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/checkResult.test.mjs skills/qa-browser-test/scripts/test/atomicUnitCommitCheck.test.mjs
```

- [ ] Implement the pure helper, call it after `extendResultWithChecks`, and emit one warning:

```js
const pendingIds = pendingRequiredCheckIds(resultWithChecks.check_results)
if (pendingIds.length > 0) {
  console.warn(`[atomicUnitCommit] required checks still pending for ${unitId}: ${pendingIds.join(', ')}`)
}
```

### 4.2 Reject a v2-to-v1 source-plan downgrade

- [ ] Add a regression in `coverage-contract/manifestWiring.test.mjs`: create a v2 manifest, replace the source plan with a v1 plan, resume, and expect an actionable rejection while the existing manifest remains byte-identical.
- [ ] Change `generateCoverageExecutionManifest` to read the existing manifest before returning for a v1 plan.
- [ ] If the source now classifies as v1 while a v2 manifest exists, throw:

```text
coverage_execution_manifest: source plan downgraded from v2 to v1 while a frozen v2 manifest exists; start a fresh run dir or explicitly regenerate the coverage artifacts
```

- [ ] Run:

```bash
npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/manifestWiring.test.mjs
```

Expected: PASS, including unchanged v1 runs with no manifest.

### 4.3 Stop swallowing non-ENOENT unlink failures

- [ ] Add a review-exhaustion regression that makes result cleanup fail with a non-`ENOENT` error and asserts the stage rejects with that error.
- [ ] Replace the blanket catch with:

```js
await unlink(resultPath).catch((error) => {
  if (error.code !== 'ENOENT') throw error
})
```

- [ ] Run:

```bash
npx vitest run skills/qa-browser-test/scripts/test/reviewExhaustion.test.mjs skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs
```

- [ ] Run all focused Task 4 tests together, then commit:

```bash
git add skills/qa-browser-test/scripts/lib/coverage-contract/checkResult.mjs skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/coverage-contract/checkResult.test.mjs skills/qa-browser-test/scripts/test/atomicUnitCommitCheck.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/manifestWiring.test.mjs skills/qa-browser-test/scripts/test/reviewExhaustion.test.mjs
git commit -m "fix: fail closed on incomplete coverage state"
```

---

## Task 5: Prevent stale corrections from becoming false durable knowledge

**Files:**

- Modify: `lib/strategy-test/findingSchema.mjs`
- Modify: `lib/strategy-test/findingPromotion.mjs`
- Modify: `lib/strategy-test/consolidator.mjs`
- Modify: `lib/strategy-test/findingsSync.mjs`
- Modify: `lib/strategy-test/tests/findingSchema.test.mjs`
- Modify: `lib/strategy-test/tests/findingPromotion.test.mjs`
- Modify: `lib/strategy-test/tests/consolidator.test.mjs`
- Modify: `lib/strategy-test/tests/findingsSync.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
- Modify: `skills/strategy-test/SKILL.md`

### 5.1 Define the correction contract

- [ ] Extend the finding schema so `type: "stale"` requires `supersedes_finding_id`.
- [ ] Keep stale findings non-durable; they are control records, never rendered snippets.
- [ ] Teach the executor schema that a stale correction must identify the earlier finding it invalidates:

```json
{
  "type": "stale",
  "supersedes_finding_id": "<earlier finding_id>",
  "finding": "Why the earlier claim is no longer true",
  "evidence": "Current contradictory observation",
  "proposed_destination": "domain-skills/.../topic.md"
}
```

- [ ] Add schema and prompt RED tests, then run:

```bash
npx vitest run lib/strategy-test/tests/findingSchema.test.mjs lib/strategy-test/tests/findingPromotion.test.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```

Expected: FAIL because the relation is neither validated nor taught today.

### 5.2 Resolve stale relations before grouping or promotion

- [ ] Add a pure resolver in `findingPromotion.mjs`:

```js
resolveStaleCorrections(findings)
```

Return an immutable structure:

```js
{
  candidates,
  suppressedFindingIds,
  corrections,
  invalidCorrections,
}
```

Rules:

- a valid stale correction references exactly one earlier finding ID in the same run;
- the referenced finding and correction are both excluded from promotion;
- unrelated findings remain eligible;
- a missing, self, forward, or duplicate target is invalid and promotes neither the correction nor any ambiguously named target;
- corrections are sorted by `captured_at`, then `finding_id`, for deterministic output.

- [ ] Add unit tests for every rule and immutability.

### 5.3 Persist a review trail and sync counts

- [ ] Call the resolver in `planConsolidation` before `groupAndSort`.
- [ ] Return correction review data and suppression IDs from the plan.
- [ ] During sync, atomically write `stale_findings_review.json` in the run directory with:

```json
{
  "corrections": [],
  "invalid_corrections": [],
  "suppressed_finding_ids": []
}
```

- [ ] Extend `sync_report.json` with `stale_corrections`, `suppressed_by_stale`, and `invalid_stale_corrections` counts plus ID arrays.
- [ ] Add a warning whenever an invalid correction is present, even if unrelated findings were promoted.
- [ ] Scrub run IDs and secrets using existing promotion/redaction helpers before review data is persisted.

### 5.4 Prove the BCIN-shaped regression

- [ ] Add consolidator and sync tests with an earlier `workflow` claim followed by a valid `stale` correction. Assert neither appears in durable output and the earlier ID is in the review artifact.
- [ ] Add an unrelated durable finding and assert it still promotes.
- [ ] Add a stale record with a missing relation; assert it is review-only and cannot suppress by text similarity.
- [ ] Run:

```bash
npx vitest run lib/strategy-test/tests/findingSchema.test.mjs lib/strategy-test/tests/findingPromotion.test.mjs lib/strategy-test/tests/consolidator.test.mjs lib/strategy-test/tests/findingsSync.test.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```

- [ ] Commit:

```bash
git add lib/strategy-test/findingSchema.mjs lib/strategy-test/findingPromotion.mjs lib/strategy-test/consolidator.mjs lib/strategy-test/findingsSync.mjs lib/strategy-test/tests/findingSchema.test.mjs lib/strategy-test/tests/findingPromotion.test.mjs lib/strategy-test/tests/consolidator.test.mjs lib/strategy-test/tests/findingsSync.test.mjs skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs skills/strategy-test/SKILL.md
git commit -m "fix: suppress durable claims invalidated by stale findings"
```

---

## Task 6: Select the web-dossier Docker tag by repository identity

**Files:**

- Modify: `skills/fix-tracker/scripts/lib/discovery.mjs`
- Modify: `skills/fix-tracker/scripts/test/discovery.test.mjs`
- Add: `skills/fix-tracker/scripts/test/fixtures/docker-build-multi-repository.json`

### 6.1 Write repository-selection regressions

- [ ] Add a fixture whose first entry is an ARM/cgr image and whose second entry has `DOCKER_BUILD_REPOSITORY: "web-dossier"`.
- [ ] Add tests for:
  - exact selection of the web-dossier tag when it is not first;
  - JSON wrapped in ANSI residue/log noise;
  - valid JSON with no web-dossier entry returning the existing description/name fallback or `null`;
  - no input mutation.
- [ ] Run RED test:

```bash
npx vitest run skills/fix-tracker/scripts/test/discovery.test.mjs
```

Expected: FAIL because the current parser returns the first tag-shaped entry.

### 6.2 Implement semantic selection

- [ ] Split parsing into small pure helpers: strip ANSI/noise, parse candidate array, select the object with repository `web-dossier`, then extract its tag.
- [ ] Scope regex fallback to an object or line that also identifies `web-dossier`; never use the first generic `DOCKER_BUILD_TAG` match.
- [ ] Preserve the public interface:

```js
parseDockerTag(input) // => string | null
```

- [ ] Run the discovery test, then the fix-tracker suite that imports it:

```bash
npx vitest run skills/fix-tracker/scripts/test/discovery.test.mjs skills/fix-tracker/scripts/test/jenkins.test.mjs
```

- [ ] Commit:

```bash
git add skills/fix-tracker/scripts/lib/discovery.mjs skills/fix-tracker/scripts/test/discovery.test.mjs skills/fix-tracker/scripts/test/fixtures/docker-build-multi-repository.json
git commit -m "fix: select web-dossier tag by repository"
```

---

## Task 7: Bound EKS migration capture calls

**Files:**

- Modify: `skills/eks-env/scripts/migrate-nfs.sh`
- Modify: `skills/eks-env/scripts/test/migrate_nfs_odbcini_resolve_test.sh`
- Modify: `skills/eks-env/scripts/test/migrate_nfs_plugins_capture_test.sh`

### 7.1 Add a bounded-capture regression

- [ ] Extend the kubectl stubs with a hanging `exec` mode and run with `MIGRATE_CAPTURE_TIMEOUT_SECONDS=1`; assert the script terminates that command near one second instead of hanging.
- [ ] Add a stub mode where the ODBC probe fails with a timeout; assert the script warns, skips that artifact, and reaches the dry-run completion instead of aborting.
- [ ] Keep destructive migration calls outside this wrapper; only state-capture `exec` calls are best-effort.
- [ ] Run RED tests:

```bash
bash skills/eks-env/scripts/test/migrate_nfs_odbcini_resolve_test.sh
bash skills/eks-env/scripts/test/migrate_nfs_plugins_capture_test.sh
```

Expected: FAIL because current `kc exec` capture calls have no wall-clock bound.

### 7.2 Add one capture-only wrapper

- [ ] Document `MIGRATE_CAPTURE_TIMEOUT_SECONDS` in the script's environment block with default 30.
- [ ] Add a wrapper that validates a positive integer and uses a portable Bash watchdog around the concrete kubectl process. Do not rely on kubectl's `--request-timeout`: Kubernetes documents it as a bound on one server request, while `exec` is a streaming connection and may hang after that connection is established.

```bash
MIGRATE_CAPTURE_TIMEOUT_SECONDS="${MIGRATE_CAPTURE_TIMEOUT_SECONDS:-30}"

capture_exec() {
  [[ "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]] \
    || die "MIGRATE_CAPTURE_TIMEOUT_SECONDS must be a positive integer"

  kubectl --kubeconfig "$KUBECONFIG_PATH" -n "$NS" exec "$@" &
  local command_pid=$!
  (
    sleep "$MIGRATE_CAPTURE_TIMEOUT_SECONDS"
    kill -TERM "$command_pid" 2>/dev/null || exit 0
    sleep 1
    kill -KILL "$command_pid" 2>/dev/null || true
    exit 124
  ) &
  local watchdog_pid=$!

  wait "$command_pid"
  local command_status=$?
  if kill "$watchdog_pid" 2>/dev/null; then
    wait "$watchdog_pid" 2>/dev/null || true
    return "$command_status"
  fi
  wait "$watchdog_pid"
  local watchdog_status=$?
  [[ "$watchdog_status" -eq 124 ]] && return 124
  return "$command_status"
}
```

- [ ] Replace only the ODBC path/read, config override, plugin listing, and plugin archive `kc exec` calls with `capture_exec`.
- [ ] Preserve current best-effort outcomes: missing/timeout artifacts warn or skip, while successful capture bytes are unchanged.

### 7.3 Verify

- [ ] Run:

```bash
bash skills/eks-env/scripts/test/migrate_nfs_argparse_test.sh
bash skills/eks-env/scripts/test/migrate_nfs_odbcini_resolve_test.sh
bash skills/eks-env/scripts/test/migrate_nfs_plugins_capture_test.sh
```

Expected: PASS; stub logs prove bounded capture calls.

- [ ] Commit:

```bash
git add skills/eks-env/scripts/migrate-nfs.sh skills/eks-env/scripts/test/migrate_nfs_odbcini_resolve_test.sh skills/eks-env/scripts/test/migrate_nfs_plugins_capture_test.sh
git commit -m "fix: bound EKS migration capture exec calls"
```

---

## Task 8: Reconcile the backlog and run final gates

**Files:**

- Modify: `TODOS.md`

### 8.1 Remove stale high-priority state

- [ ] Mark each completed P0/P1 item only after its task-specific tests pass.
- [ ] Record that the agent-object-creator usage clause is already covered by `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs`.
- [ ] Record that cross-channel console collapse is covered by `captureAdapter.mjs` fixture tests.
- [ ] Record that `authToken` query redaction is covered by `defectFingerprint.mjs` tests.
- [ ] Do not reimplement those three already-landed fixes.
- [ ] Keep these P2 items explicitly deferred to a later plan: module-level timeout-parser expansion beyond the strategy-knowledge case, daily-update environment fallback, fix-tracker alias uniqueness, and seed metadata sanitization.

### 8.2 Run focused workstream gates

- [ ] Run:

```bash
npx vitest run lib/tests/spawn-timeout-budget.test.mjs skills/qa-plan-orchestrator/scripts/test/vitestConfigParity.test.mjs skills/strategy-knowledge/scripts/test/run-sh.test.mjs
npx vitest run skills/qa-browser-test/scripts/test/runStageRetry.test.mjs skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs skills/qa-browser-test/scripts/test/atomicUnitCommitCheck.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/checkResult.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/manifestWiring.test.mjs skills/qa-browser-test/scripts/test/reviewExhaustion.test.mjs
npx vitest run lib/strategy-test/tests/findingSchema.test.mjs lib/strategy-test/tests/findingPromotion.test.mjs lib/strategy-test/tests/consolidator.test.mjs lib/strategy-test/tests/findingsSync.test.mjs
npx vitest run skills/fix-tracker/scripts/test/discovery.test.mjs skills/fix-tracker/scripts/test/jenkins.test.mjs
bash skills/eks-env/scripts/test/migrate_nfs_argparse_test.sh
bash skills/eks-env/scripts/test/migrate_nfs_odbcini_resolve_test.sh
bash skills/eks-env/scripts/test/migrate_nfs_plugins_capture_test.sh
```

Expected: all commands exit 0.

### 8.3 Run repository quality gates

- [ ] Check formatting and accidental placeholders:

```bash
git diff --check
rg -n 'dangerouslyIgnoreUnhandledErrors|poolOptions' vitest.config.js skills/qa-plan-orchestrator/vitest.config.js
```

Expected: `git diff --check` exits 0; the `rg` command produces no matches and exits 1.

- [ ] Run the root suite once more after all P1 changes:

```bash
npm test
```

Expected: exit 0, all four gate summaries green, and no worker-RPC errors.

- [ ] Review the final diff for module/function size limits, secret material, unrelated edits, and lockfile scope:

```bash
git status --short
git diff --stat
git diff -- TODOS.md package.json vitest.config.js
```

- [ ] Commit the backlog reconciliation if it was not included in prior workstream commits:

```bash
git add TODOS.md
git commit -m "docs: reconcile high-priority fix status"
```

## Completion Criteria

- Issue #374 has three consecutive clean root-suite logs and can be closed with evidence.
- Strategy-knowledge router tests have a bounded nested subprocess budget and an isolated home.
- Stage 6 retries are charged only when a scenario is actually dispatched.
- Missing required checks identify their check IDs without changing result semantics.
- A frozen v2 coverage manifest cannot silently survive a v1 source-plan downgrade.
- Non-`ENOENT` review-cleanup failures surface to the caller.
- Stale corrections suppress invalid durable claims and leave an auditable review artifact.
- Docker discovery selects `web-dossier` semantically.
- EKS capture-only exec calls have an explicit request bound.
- `TODOS.md` reflects verified state, not merely merged code.

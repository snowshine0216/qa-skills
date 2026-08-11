# Task 5 report — fixture campaign integration

## Scope

Implemented only the plan-quality campaign command integration: `campaignCli.mjs`,
`run-campaign.mjs`, the exact package script, focused integration fixture/tests,
and the generated E1 fixture report.

## RED / GREEN evidence

- RED: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`
  failed because `lib/campaign/campaignCli.mjs` did not exist.
- GREEN: the same focused suite passed with 3 tests after the minimal command
  orchestration was added.

## Behavior delivered

- The six command routes are fixture-backed and fail closed outside their injected
  trusted boundaries. Fixture preparation never has a live-source adapter and the
  fixture QPO receipt explicitly records `measured_plan_generated: false`.
- Trial routes append start/terminal events, acquire/release an attempt-qualified
  lease, and use the existing QPO binding, issued parent receipt, exact evaluator,
  semantic archive, reconciler, and report builder contracts.
- Evaluation is ordered exact-before-semantic. Invalid exact evidence terminalizes
  the attempt without dispatching semantic work.
- `eval:plan-quality` is exactly
  `node skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs`.
- Fixture report written to
  `output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md` separates
  exact and semantic evidence, marks disagreement/invalid rows prominently, and
  links every evidence row.

## Fixture command evidence

All commands used `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign`:

1. `prepare --campaign golden-backtest-v1` → `INPUTS_PREPARED`
2. `verify --campaign golden-backtest-v1 --inputs-only` → `INPUTS_VALID`
3. `run --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1` → `QPO_TRIAL_COMPLETE`
4. `resume --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 2 --attempt 1` → `QPO_TRIAL_COMPLETE`
5. `evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 3 --attempt 1` → `EVALUATION_COMPLETE`
6. `report --campaign golden-backtest-v1` → `REPORT_READY`

The bare run check exits 1 and prints `explicit --case, --lane, --trial, and
--attempt are required`.

## Verification

- `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` → 18 files, 61 tests passed.
- `git diff --check` → passed.

## Review fix round 1

- Replaced fixture success literals with constructor-composed fixture flows:
  `createPrepareFlow`, `createInputLock`, `createQpoInvocation`,
  `createQpoRunBinding`, `createExactEvaluator`, `createSemanticArchive`, and
  `createReconciler`. Fixture-only source data is read from
  `PLAN_QUALITY_FIXTURES_DIR`; the live capture adapter throws
  `LIVE_BOUNDARY_CALLED`.
- Added attempt-scoped `verify`, and resume now requires persisted nonterminal
  state, skips a duplicate start event, and passes the exact `resumeIdentity`
  through `createQpoInvocation`.
- Added spawned-process acceptance covering prepare, input-only verify, run,
  same-attempt resume from persisted nonterminal state, evaluate, trial verify,
  and report using `PLAN_QUALITY_OUTPUT_ROOT` temp directories.
- Generated outputs are no longer committed. The runtime report replaces its
  temporary output-root prefix with portable relative links.
- RED/GREEN: the original CLI focused RED was the missing module import; this
  round's new behavioral acceptance test is now green with the campaign suite.
- Fresh verification: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test`
  → 18 files / 63 tests passed; `git diff --check` passed.

## Review fix round 2

The fixture `run` and `resume` paths now construct `createGeneratorWorkspace`
with the real answer-key firewall, no-follow walker, immutable frozen-knowledge
receipt, sparse-exclusion adapters, attempt-qualified path, and no-replace
knowledge-diff disposal archive. Spawned acceptance asserts the archive exists,
the generator workspace is disposed, no measured plan is issued, and all 63
campaign tests pass.

### Review fix round 2 completion

- Replaced the remaining binding, exact, semantic, and reconciliation success
  literals with a digest-manifested durable fixture tree. The runtime reads and
  hashes every fixture file before use, copies QPO discovery/sources into the
  attempt, and uses the real Task 1--4 constructors for preparation, input lock,
  QPO invocation, generator workspace, QPO binding, exact evaluation, semantic
  archive, and reconciliation.
- QPO child receipts and knowledge diffs use exclusive file copies with
  source/destination hash receipts under the attempt-qualified archive root.
  Semantic judge outputs use exclusive whole-directory archives; the archived
  result files issue the semantic receipts that the reconciler rereads. Report
  generation verifies the issued exact, semantic, and reconciliation digests.
- Frozen knowledge is verified against the durable directory digest, copied to
  a neutral per-attempt materialization, copied again by the real workspace
  constructor, and fully disposed with the generator workspace.
- Jira, GitHub, Confluence, Figma, research, QPO, and semantic live adapters are
  explicit fail-on-call tripwires. Spawned probes prove each tripwire fails, and
  the normal full sequence proves none is touched.
- `prepare` refuses to reset an unmarked nonempty custom root, marks dedicated
  fixture roots, and resets only that root. The spawned six-command sequence is
  executed twice without state contamination.

TDD evidence:

- RED: the focused subprocess suite failed 4/8. The full sequence failed because
  resume had no persisted same-attempt state; tampered fixture bytes were
  accepted (expected exit 1, received 0); live-boundary probes were ignored
  (expected exit 1, received 0); and `prepare` erased an unmarked nonempty root
  (expected exit 1, received 0).
- GREEN: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`
  passes 8/8, including four durable-source tamper cases and all seven live
  tripwires.

Fresh verification:

- All six CLI commands pass against the dedicated default fixture output and
  regenerate the ignored portable E1 report at
  `output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md`.
- Bare `run` exits 1 and names `--case`, `--lane`, `--trial`, and `--attempt`.
- `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` passes
  18 files / 66 tests.
- `npm test` passes all four repository gates: 1,644 Vitest files / 19,314 tests,
  isolation, 164 Bats tests, and 13 cleanup checks.
- `git diff --check` passes. Generated campaign output remains ignored and is not
  included in the Task 5 commit.

## Stage 3 A3 gate regression fix

- RED: the exact no-fixture subprocess command
  `run --campaign golden-backtest-v1` exited 1 with
  `PLAN_QUALITY_FIXTURES_DIR is required`; the new focused regression failed
  because stderr did not name `--case`, `--lane`, or `--trial`.
- Fix: the executable now reads the tracked campaign config and calls the
  canonical `parseCampaignArgs` once before constructing fixture runtime state.
  The validated parse result is passed through the existing CLI boundary, so
  valid fixture commands retain the same parser semantics without duplicated
  validation logic.
- GREEN: the focused campaign suite passes 9/9 and the complete plan-quality
  suite passes 18 files / 67 tests.
- Actual A3 result: exit 1 with
  `CAMPAIGN_ARGS: explicit --case, --lane, --trial, and --attempt are required`.

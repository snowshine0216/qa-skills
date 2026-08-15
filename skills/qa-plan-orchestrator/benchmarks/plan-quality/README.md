# QPO Frozen-Evidence Backtest

`golden-backtest-v1` is a frozen-evidence benchmark for the QPO plan generator.
Its approved cohort is exactly
`BCVE-6124`, `BCFR-4963`, and `BCED-5432`, and every command validates the
campaign's locked configuration before it does work.

## Operator flow

Run commands from the repository root. Production mode is the default and does
not require `PLAN_QUALITY_FIXTURES_DIR`. `prepare` emits QPO-owned capture
manifests until all captures can be immutably locked; operators relay those
manifests and repeat the same command. Stage 1 does not relay them or collect
live inputs.

Fixture mode is an explicit deterministic test seam. Set both variables only
when reproducing the Stage 3 acceptance flow:

```bash
export PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign
export PLAN_QUALITY_OUTPUT_ROOT=output/plan-quality/golden-backtest-v1-fixture
```

Start by locking the campaign inputs:

```bash
npm run eval:plan-quality -- prepare --campaign golden-backtest-v1
npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only
```

The fixture acceptance sequence uses one attempt throughout on the configured
`unified` lane. Run the commands in this order:

```bash
npm run eval:plan-quality -- run --campaign golden-backtest-v1 \
  --case BCVE-6124 --lane unified --trial 1 --attempt 1
npm run eval:plan-quality -- resume --campaign golden-backtest-v1 \
  --case BCVE-6124 --lane unified --trial 1 --attempt 1
npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 \
  --case BCVE-6124 --lane unified --trial 1 --attempt 1
npm run eval:plan-quality -- report --campaign golden-backtest-v1
```

The commands are deliberately granular: `prepare` materializes and locks
inputs; `verify --inputs-only` verifies only those locked inputs; `run` enters
the attempt and may pause on a spawn manifest; `resume` re-enters that exact
persisted nonterminal identity; `evaluate` first opens the same-attempt durable
binding and answer-key firewall, then applies exact and semantic checks; and
`report` discovers issued receipts in the requested scope. The
campaign does not accept implicit case, lane, trial, or attempt values.

The durable lifecycle records `qpo_bound` before `qpo_completed`. `qpo_bound`
means the same attempt has a verified binding and may safely finish its cleanup;
it is not an invitation to create a second attempt. Every QPO run and resume
uses attempt-local inputs materialized from the approved lock. Evaluation is
exact-before-semantic: issue and validate exact evidence first, then invoke or
consume semantic archives. Reporting uses only canonical eligible attempts;
invalid and unscored attempts remain visible but do not enter denominators.
The campaign-declared canary is discovered from its digest-bound exact receipt,
rendered as `unscored_canary`, and never becomes the canonical measured attempt.

Use `evaluate ... --exact-only` for the approved pre-judge stop. Use
`verify/report --case <case>` for feature scope. Each configured case requires
all three unified trial identities; later attempts never substitute for a
missing trial identity.

## Output tree

Production commands write to `output/plan-quality/golden-backtest-v1/` unless
`PLAN_QUALITY_OUTPUT_ROOT` overrides it. Fixture commands write to
`output/plan-quality/golden-backtest-v1-fixture/`; do not treat that fixture
tree as a measured campaign output. Treat its event log and campaign state as
append-only evidence. A trial is addressed by
`<case>/<lane>/trial-<n>/attempt-<n>`:

```text
output/plan-quality/golden-backtest-v1-fixture/
├── campaign-state.json
├── events.jsonl
├── .fixture-output.json                  # fixture-root ownership marker
├── captures.json, inputs.lock.json, frozen/
├── leases/<case>--<lane>--trial-<n>--attempt-<n>.json  # transient while held
├── trials/<case>/<lane>/trial-<n>/attempt-<n>/
│   ├── qpo-binding.json
│   └── qpo/{issued-receipt.json, discovery.json, spawn.json, child-receipts.tar, knowledge.diff}
├── qpo-archives/golden-backtest-v1/<case>/<lane>/trial-<n>/attempt-<n>/
│   ├── child-receipts.tar
│   └── knowledge.diff
├── knowledge-diffs/<case>/<lane>/trial-<n>/attempt-<n>.patch
├── evaluations/<case>/<lane>/trial-<n>/attempt-<n>/
│   ├── exact.json, semantic-receipts.json, reconciliation.json, issued-receipts.json
│   └── semantic-work/<judge>/run-<n>/result.json
├── semantic-archives/golden-backtest-v1/<case>/<lane>/trial-<n>/attempt-<n>/<judge>/run-<n>/result.json
├── semantic-judges/<case>/<lane>/trial-<n>/attempt-<n>/   # canonical helper allocation; not emitted by this fixture runner
├── reconciliation/<case>/<lane>/trial-<n>/attempt-<n>.json # canonical helper allocation; fixture receipt is under evaluations/
├── workspaces/<case>/<lane>/trial-<n>/attempt-<n>/         # transient; disposed after the knowledge diff archive
└── reports/{preliminary.md,preliminary.json,preliminary.sha256}
```

Read `evaluations/.../issued-receipts.json` and its exact, semantic, and
reconciliation receipts before relying on a report. Production reporting
discovers those receipts, validates their digests and attempt identities,
checks lane repetition completeness, and emits Markdown, JSON, and a digest.
It renders Golden and P0/P1 recall, post-cutoff defect recall,
exact-versus-semantic credit, unsupported rate, contamination, judge
disagreement and trial variance. The
fixture runner's current persisted evaluation location is `evaluations/`; the
`semantic-judges/` and `reconciliation/` lines name canonical path-helper
allocations, not additional fixture evidence to invent. Do not substitute
console output for the persisted receipt.

## Read-only error analysis

Validated attempt-local QPO runs are visible in the existing run-trace
dashboard through synthetic coordinates such as
`pq-golden-backtest-v1--BCVE-6124--unified--t1--a1`. The adapter validates the
tracked campaign, input lock, campaign-state identity, workspace binding, and
QPO run identity before listing an attempt. It never links or copies a trial
under a managed QPO `runs/` tree, and it exposes no run or resume control.

The campaign refreshes `trials/<case>/<lane>/trial-<n>/attempt-<n>/qpo/run_report.json`
after pause, halt, failure, and completion boundaries. For an older attempt
without that report, dashboard detail is reduced in memory; the read does not
write into the trial. Artifact reads remain confined to the validated QPO
directory. Dashboard annotations are the only write surface and remain under
`output/.annotations/`.

Verify one retained trial without resuming or evaluating it:

```bash
node tools/run-dashboard/scripts/verify-plan-quality-trial.mjs \
  --main-root /Users/xuyin/Documents/Repository/qa-skills \
  --campaign golden-backtest-v1 --case BCVE-6124 --lane unified \
  --trial 1 --attempt 1
```

## Stop points and Recovery

`PREPARATION_PENDING`, `QPO_PAUSED`, and `EVALUATION_PAUSED` are resumable
nonterminal states. Stop immediately if `prepare` or `verify --inputs-only` reports an invalid
lock, if a run lacks a terminal receipt, if `evaluate` returns `invalid`, or if
the report identifies a disagreement for human review. Do not change inputs,
retry under a different identity, or begin semantic evaluation to bypass an
invalid exact check.

For an interrupted QPO attempt, re-run the exact `resume` command with
the same campaign, case, lane, trial, and attempt. For an invalid lock or
tampered archive, repair the source/configuration outside the evidence tree,
then start a new approved attempt; never edit event or receipt files in place.
`EVALUATION_PAUSED` is different: complete its printed `SPAWN_MANIFEST` relay
requests, then rerun the exact same `evaluate` command (never `resume`). If a
report says `unscored`, the row is not in a score denominator. If it says
`invalid`, it is fail-closed evidence, not a zero or an eligible result.

Before resuming a paused or halted QPO attempt, the designated owner records an
operator decision receipt for that same identity and supplies it with
`--operator-decision-receipt <path>`. If relay ownership returns
`DISPATCH_UNCERTAIN`, do not redispatch: recover the lease/claim as the recorded
owner, inspect the durable relay receipt, then resume the same attempt only
after an operator decision receipt authorizes it. A capture manifest from
`prepare` is a relay request only; it never authorizes live retrieval by this
runner.

## GitHub eligibility and firewall

GitHub evidence must be complete, hash-bound, and eligible under the frozen
campaign's cutoff rules. The input lock rejects incomplete, duplicate, or
surplus GitHub dispositions; a GitHub fetch failure is not an empty result.

The answer-key firewall excludes answer material from the generator workspace.
It keeps golden candidates, defect reports, design sources, and operator
handoffs out of that workspace while preserving the named, immutable evidence
needed by evaluators. Do not copy those excluded artifacts into a trial to
debug it: that would invalidate the measurement.

## Scope boundary

The production front door can prepare live captures only when a separately
authorized Stage 2 operator relays its manifests; Stage 1 does not do so. The
campaign never infers a cohort or enables sibling-plan constraints.
The two canonical Figma source URLs remain an explicit authorized-source gap,
and must be supplied before Stage 2 can freeze those cases. Campaign status is
approval pending until the required review gates approve a measured result.

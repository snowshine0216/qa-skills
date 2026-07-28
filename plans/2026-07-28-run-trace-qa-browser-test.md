# Plan: Run trace and error analysis for qa-browser-test, a per-phase workbook, and one consolidated dashboard

Status: awaiting approval
Author: session 2026-07-28
Parent plan: [`plans/2026-07-26-run-trace-observability.md`](2026-07-26-run-trace-observability.md) (revision 3)
Parent handoffs: [`docs/handoffs/2026-07-28-run-trace-pilot.md`](../docs/handoffs/2026-07-28-run-trace-pilot.md),
[`docs/handoffs/2026-07-28-run-trace-pilot-fixes.md`](../docs/handoffs/2026-07-28-run-trace-pilot-fixes.md)
Pilot candidate: BCIN-8194

## Context (required)

The parent plan shipped S0–S6 + S10 for **qa-plan-orchestrator**, ran the 2026-07-27 BCIN-8194
pilot, and merged the pilot fixes (PR #435, merged `2026-07-28T03:04:24Z`). It put
qa-browser-test explicitly out of scope: *"Adapter interface + stub only."* This plan closes that,
adds the per-phase workbook, and consolidates both skills into one dashboard.

### What already exists, and why this is an adoption job

`lib/run-trace/` was built skill-generic from the start. [`completeness.mjs:18`](../lib/run-trace/completeness.mjs)
states the intent in the source:

> The pipeline is a PARAMETER because lib/run-trace/ is shared infrastructure: qa-plan-orchestrator
> owns PHASE_ORDER, qa-browser-test will own a different one.

| Capability | Where | Skill-generic today? |
|---|---|---|
| Main-root resolution (worktree-safe) | [`paths.mjs`](../lib/run-trace/paths.mjs) | **Yes** |
| Run-tree path algebra | [`layout.mjs`](../lib/run-trace/layout.mjs) | **Yes** — `skill` is a parameter throughout |
| Run-id minting, `EEXIST` → `-r2` | [`runRegistry.mjs:20`](../lib/run-trace/runRegistry.mjs) | **Yes** |
| Resume / refuse-ambiguity resolution | [`runResolution.mjs`](../lib/run-trace/runResolution.mjs) | **Yes** — its own test asserts a `qa-browser-test` refusal message |
| Run-dir resolver CLI | [`cli/resolveRunDir.mjs:30`](../lib/run-trace/cli/resolveRunDir.mjs) | **Yes** — `--skill <skill>` |
| Migration planner + CLI | [`migrationPlan.mjs`](../lib/run-trace/migrationPlan.mjs), [`cli/migrateRuns.mjs:18`](../lib/run-trace/cli/migrateRuns.mjs) | **Yes** — `--skill`, dry-run by default |
| Trace contract, writer, sticky flag | `schema/events/digest/writer/stickyFlag.mjs` | **Yes** |
| Completeness gate | [`completeness.mjs:73`](../lib/run-trace/completeness.mjs) | **Yes** — `pipeline` is a parameter, takes no trace argument |
| Reducer + metrics registry | [`report.mjs`](../lib/run-trace/report.mjs), `metrics/` | **Yes** |
| Run-status predicates | [`status.mjs`](../lib/run-trace/status.mjs) | Yes, **but keyed on `run.json.finalized_at`** — see gap 4 |
| LLM records + agent registry | `llm.mjs`, `agentRegistry.mjs` | **Yes** |
| Report I/O | [`reportIo.mjs:26`](../lib/run-trace/reportIo.mjs) | **No** — `COST_EVENTS_FILENAME` is a module constant; see gap 3 |

qa-plan-orchestrator's [`common.sh:74`](../skills/qa-plan-orchestrator/scripts/lib/common.sh) is a
one-line delegation to the resolver CLI. qa-browser-test's is the same call with a different
`--skill` string. **The new code in this plan is qbt-side glue, the unit grain, and the workbook —
not new infrastructure.**

### The qa-browser-test gaps (verified)

**Gap 1 — worktree stranding.** [`common.sh:5`](../skills/qa-browser-test/scripts/lib/common.sh)
is `REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"` — derived from module location, the exact
shape the parent plan named Gap 0b. Proof it is live, not theoretical: BCIN-8194's `events.jsonl`
records manifest paths under `.claude/worktrees/bcin-8194-browser-test/output/qa-browser-test/...`.

**Gap 2 — flat feature dirs, so a re-run clobbers.** `RUNS_ROOT/<ISSUE_KEY>`, one directory per
feature. **6 of the 20 directories on disk are hand-made backups** — the same visible symptom the
parent plan diagnosed for qpo:

```
BCIN-8194.bak-20260724-preregen      BCDA-9359-demo
BCED-4819-defect-driven              BCDA-9359-new-env
BCED-4819-xverify-0613b              BCIN-8211.descoped-discarded-20260626
```

**Gap 2b — there is no run key.** `run.json` is
`{run_id, strategy_test_run_dir, started_at, pw_session_name}` — `run_id` is the **Jira key**, and
there is no `run_key` of any kind. qpo at least inherited a UUID; qbt has nothing to inherit.
Executed consequence, from the migration dry run below: every directory falls to
`idSource: 'directory_name'`.

**Gap 3 — the gate's independent oracle has a different filename.** qbt writes `events.jsonl`
via [`unit-commit/eventsLogger.mjs`](../skills/qa-browser-test/scripts/lib/unit-commit/eventsLogger.mjs),
using the **same** `buildStartEvent`/`buildEndEvent` builders from `lib/cost-tracker/index.mjs` that
qpo's `cost_events.jsonl` uses. `reportIo.mjs:26` hard-codes `cost_events.jsonl`. qbt's file also
carries kinds qpo's does not — `spawn`, `scenario_start`, `scenario_end`, `progress` — which a
lifecycle reader must **ignore**, not choke on.

**Gap 4 — nothing sets `finalized_at`, so every run would read as unfinished.** `grep -rn
"finalized_at" skills/qa-browser-test` returns **zero hits — not even in tests**. Completion lives in
`task.json.status` (`in_progress` | `completed`). Verified:

```
BCIN-8194   task.status=in_progress   run.finalized_at=undefined
BCED-4819   task.status=completed     run.finalized_at=undefined
BCIN-8324   task.status=completed     run.finalized_at=undefined
```

Three consequences, all load-bearing: `classifyRunStatus` never returns `finalized`;
`checkCompleteness` returns `not_yet_evaluated` for **every** qbt run, so the gate never fires; and
`writeLatestPointer` is never called. The migration dry run confirms the last one directly —
`LATEST POINTERS (0)`.

**Gap 5 — a third, separately stranded run tree.** `run.json.strategy_test_run_dir` is the
**relative** string `output/strategy-test/runs/BCIN-8194`, so it resolves against whatever cwd the
process has. That tree carries the same variant symptom (`BCED-4819-xverify-0613b`). 45 references
across 12 production files, but the binding is centralized in
[`lib/strategy-test/runBinding.mjs`](../lib/strategy-test/runBinding.mjs) — one seam.

**Gap 6 — silent failures, counted.** In `skills/qa-browser-test/scripts/lib`: **1** empty/
comment-only catch, **5** `catch { return null }`, **1** catch-with-only-`console`. Seven sites
against qpo's twenty-eight.

### What the migration already does correctly — executed, not assumed

```
$ node lib/run-trace/cli/migrateRuns.mjs --skill qa-browser-test
run-trace migration — qa-browser-test
mode:        DRY RUN (pass --apply to migrate)

WOULD MOVE (20):
  BCDA-9359-demo                   ->  BCDA-9359/runs/legacy-BCDA-9359-demo
  BCED-4819-defect-driven          ->  BCED-4819/runs/legacy-BCED-4819-defect-driven
  BCED-4819-xverify-0613b          ->  BCED-4819/runs/legacy-BCED-4819-xverify-0613b
  BCIN-8194                        ->  BCIN-8194/runs/legacy-BCIN-8194
  BCIN-8194.bak-20260724-preregen  ->  BCIN-8194/runs/legacy-BCIN-8194.bak-20260724-preregen
  … 15 more
LATEST POINTERS (0):
```

`FEATURE_KEY_RE` at [`migrationPlan.mjs:17`](../lib/run-trace/migrationPlan.mjs) already extracts
the base key, so **all six variants group under their base feature with zero code change**, and the
suffix survives inside the run id, making each variant self-describing. This is exactly the
"variants become runs of the base feature" disposition chosen for this plan.

Two defects the dry run exposes:

1. The annotation reads `[id from directory name — no run.json]`, but BCIN-8194 **has** a
   `run.json`. The real cause is the missing `run_key` (gap 2b). A message that names the wrong
   missing field sends the next reader to the wrong file.
2. `LATEST POINTERS (0)` is gap 4 surfacing.

### What the unit grain can be derived from, without receipts

Per-unit containers already exist at `scenarios/<unit-id>/`:

```
meta.json    scenario_id, agent_name, agent_runtime, attempt, started_at, completed_at,
             fallback_used, findings_before/after, screenshots_count, result_path, usage_path
usage.json   token usage
result.json  outcome
```

So a per-unit LLM record is **derivable from files on disk**, holding the parent plan's decision 7
line: model and identity come from code and existing artifacts, never from an optional
subagent-authored receipt.

### Requirements (from the request)

- **R1** — trace + error analysis for qa-browser-test.
- **R2** — one dashboard covering **both** skills.
- **R3** — annotate and filter.
- **R4** — per-run persistence for qbt, so each backtest is preserved.
- **R5** — a per-phase workbook **first**, with room for per-phase eval later.
- **R6** — dashboard last; traceability first.

---

## Decisions likely to change (required)

| # | Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|---|
| 1 | **qbt run identity** | Mint `run_key` (`randomUUID()`) + keep `started_at` at init; run id = `formatRunId(started_at, run_key)`, `mkdir` is the uniqueness authority | Key on the Jira key + a counter; or content-hash the QA plan | **Low.** Identical to the shape qpo already runs, so one rule is implemented once. |
| 2 | **Completion signal** | Stamp `run.json.finalized_at` at `final_report` completion; `task.json.status` stays the in-pipeline signal and is **not** repurposed | Teach `status.mjs` a per-skill completion predicate reading `task.json.status` | **Low-medium.** A second predicate means two skills answer "is this run over?" differently, and the gate's verdict then depends on which skill you're looking at. Stamping the field the shared layer already reads keeps one rule. Reversible by adding the predicate later. |
| 3 | **Cost-events filename** | `readCostEvents` / `generateRunReport` gain a `costEventsFilename` parameter; qbt passes `events.jsonl` | Rename qbt's file to `cost_events.jsonl`; or write both | **Low.** Renaming breaks `eventsLogger`'s idempotency key and every existing run dir, for cosmetic symmetry. The parameter is three lines. |
| 4 | **Unit grain** | Reuse the existing `step` record kind with a `unit` field; roll up by `(stage, unit)` | A 6th record kind, `unit` | **Low-medium.** Keeps `schema_version` at 1 and keeps both reducers identical. If per-unit rollup outgrows a `step`, promoting it later is additive — the parent plan's decision 15 already says a 6th kind is cheap to add and expensive only to *rename*. |
| 5 | **strategy-test tree** | **Fold in**: `strategy_test_run_dir` becomes an **absolute** path under the qbt run dir (`<runDir>/strategy-test/`) | Give `output/strategy-test/` its own run-scoped tree; or leave it flat | **Medium.** 45 references across 12 files, but the binding is centralized in `lib/strategy-test/runBinding.mjs`. Folding in makes a run one directory — which is what makes "persist a backtest" mean copying one path. Splitting it out again later means re-threading the same seam. |
| 6 | **Post-completion stages** | `repro_report` and `suggestion_generation` are pipeline entries flagged `post_completion: true` — reserved rows the gate never calls violations when absent | Omit them; or treat them as ordinary stages | **Low.** Omitting hides two real stages; treating them as ordinary marks every run that skipped them as incomplete. |
| 7 | **Workbook grain** | Cross-run ledger: one row per `(skill, feature, run, phase)` across both skills, with reserved empty eval columns | Per-run workbook (successor to the hand-built `artifact_map_*.xlsx`); feature-scoped workbook | **Low.** The per-run workbook is derivable from the same durable records by filtering. Reserved columns mean adding eval is a populate, not a reshape. |
| 8 | **xlsx writer** | Add `exceljs` as a runtime dependency | Hand-roll on the existing `jszip`; emit CSV per sheet | **Low.** The repo has 4 runtime deps, so adding one is a real posture change — but a hand-rolled sharedStrings/styles writer is ~150 lines of someone else's solved problem that we would then own. |
| 9 | **Workbook is code, not agent** | The builder is a pure deterministic function over durable records; no LLM | Agent-generated, per CLAUDE.md's "agents generate structured reports" | **Low.** This is a data export, not a document: the parent plan's tag-derivation policy forbids LLM-derived dashboard data, and a workbook whose numbers vary run to run cannot support eval. CLAUDE.md's rule targets narrative reports. |
| 10 | **Error taxonomy boundary** | Trace errors get their own reason codes; [`defect-detection/errorCodes.mjs`](../skills/qa-browser-test/scripts/lib/defect-detection/errorCodes.mjs) is untouched | Reuse `PRODUCT_GAP` / `UI_CONTROL_ABSENT` / … for pipeline failures | **Low.** That enum describes what the **product** did. Merging the two makes "6 errors" unreadable — you cannot tell a crashed stage from a missing UI control. |
| 11 | **Scenario outcomes** | Out of the trace. Pass/fail/blocked stays in `final_report.md` and the reverification report | Fold scenario verdicts into the trace and error analysis | **Low.** Additive later. Keeping it out holds the "trace observes the pipeline" boundary and avoids a second, divergent account of what already has one. |
| 12 | **Workbook timing** | Ships after B0–B4, over both skills' records | Ship now over qpo's 4 existing runs, gain qbt rows later | **Low.** It *can* ship early and would be useful; sequencing it after B0 only because B0 is the item actively losing data. |
| 13 | **Dashboard IA delta** | Add a skill column at L0 and a skill filter; everything else follows the parent plan's mockup corrections | A per-skill dashboard each; a skill switcher instead of a filter | **Low.** One column, one chip. |

---

## Assumptions & open questions (required)

### Assumptions

1. "Phase" in the request maps to qpo's 14 `PHASE_ORDER` entries and qbt's 10 `STAGE_ORDER`
   entries plus the 2 post-completion stages. The workbook holds both vocabularies in one column
   pair (`skill`, `phase`) rather than reconciling them into a shared abstract lifecycle — the two
   pipelines are genuinely different shapes and forcing a mapping would invent equivalences.
2. Per-phase eval is **deferred**, per the request ("so that later, the eval can be added"). This
   plan only reserves the columns and keeps the join key stable.
3. BCIN-8194 is the pilot because it is the one feature with runs in **both** skills, which is what
   makes a consolidated view demonstrable rather than asserted.
4. The dashboard stays a localhost operator tool, read-only except annotations — unchanged from the
   parent plan.
5. Runs already clobbered before B0 lands are unrecoverable.

### Open

- **Nothing blocking.** The three decisions raised in design review are resolved: strategy-test
  folds in (decision 5), unit grain reuses `step` (decision 4), `exceljs` is approved (decision 8).

---

## Steps

TDD per CLAUDE.md — tests first. **B0 is urgent**: every qa-browser-test invocation between now and
B0 landing overwrites its feature directory, and the BCIN-8194 backtest would destroy the very
baseline it is meant to compare against.

### B0 — Run identity, run-scoped dirs, main-root resolution *(do first)*

**Files:** `skills/qa-browser-test/scripts/lib/common.sh`, `scripts/run.sh`,
`scripts/lib/run-context/workflowState.mjs`, `scripts/lib/pipeline/initStage.mjs`,
`lib/strategy-test/runBinding.mjs`, `lib/run-trace/migrationPlan.mjs` (message fix).

- `REPO_ROOT` → `resolveMainRepoRoot()`; add `feature_dir` / `resolve_run_dir` / `latest_run_dir`
  delegating to `lib/run-trace/cli/resolveRunDir.mjs --skill qa-browser-test`.
- Mint `run_key` at init; run dir becomes `<main-root>/output/qa-browser-test/<feature>/runs/<run-id>/`.
- `--resume <KEY>` resolves the unique unfinalized run by **state**, not by directory name; refuses
  on zero and on ambiguity; an ambiguous fresh start exits non-zero printing the resume command.
- Stamp `run.json.finalized_at` when `final_report` completes; write the `latest` pointer there
  (decision 2).
- `strategy_test_run_dir` becomes absolute, under `<runDir>/strategy-test/` (decision 5).
- Fix the migration planner's message to name the **actually** missing field
  (`run_key` / `started_at` / `run.json`), not always `run.json`.
- Run the migration with `--apply` after reviewing the dry-run mapping.

**Verify:** two fresh runs on one feature yield two run dirs with the first untouched; `--resume`
reuses; a fresh start over an unfinalized run exits non-zero with the resume command in stderr; two
unfinalized runs make `--resume` refuse and list both; from inside a linked worktree the resolved
root equals the main root; after `--apply`, `latest` exists for every feature with a completed run;
`npm test` green.

**Shippable alone:** yes. Stops clobbering and stranding without a line of trace code.

### B1 — Pipeline registry and stage instrumentation

**Files:** `scripts/lib/run-context/stagePipeline.mjs` (new), `scripts/lib/pipeline/stageDispatch.mjs`,
`scripts/run.sh`, `lib/run-trace/reportIo.mjs`.

- `TRACE_PIPELINE` for qbt: 10 `STAGE_ORDER` entries plus `repro_report` and
  `suggestion_generation` flagged `post_completion: true` (decision 6).
- `stageDispatch.mjs` is the single choke point — stage records plus declared io per branch.
- `run.sh` tees stage output to `logs/<stage>-r<n>.log`.
- `readCostEvents` / `generateRunReport` gain `costEventsFilename` (decision 3); the lifecycle
  reader ignores qbt's extra kinds rather than failing on them.

**Verify:** a `--dry-run` yields `trace.jsonl` with a stage record per dispatched stage and a
non-empty `logs/`; a fixture whose `events.jsonl` contains `spawn`/`scenario_start`/`progress` rows
reduces without error and without inventing attempts.

### B2 — Unit grain

**Files:** `scripts/lib/trace/unitTrace.mjs` (new), hooks in `scripts/lib/batch/dispatchBatch.mjs`
and `scripts/lib/unit-commit/atomicUnitCommit.mjs`; `lib/run-trace/stageRollup.mjs` (group by
`(stage, unit)`).

`step` records carrying a `unit` field, plus one `llm` record per unit folded from the existing
`scenarios/<id>/{meta,usage,result}.json` — no receipts.

**Verify:** fixture test over BCIN-8194's real `scenarios/campaign_0203fa5f:master/` producing one
complete unit row with `agent_name`, attempt and token source; an absence test asserting unsourced
fields render `unmeasurable` **with a reason**, never guessed.

### B3 — Silent failures and error analysis

**Files:** the 7 counted sites; `scripts/lib/trace/` reason codes.

Convert all three shapes. Hold the taxonomy boundary of decision 10 — `defect-detection/errorCodes.mjs`
is not touched and not reused.

**Verify:** an injected failure at each converted site produces a `step` record with
`status:"failed"` and a reason naming which path fired, and byte-identical non-fatal caller
behaviour; a test asserts no trace module imports `errorCodes.mjs`.

### B4 — Reducer wiring

**Files:** `scripts/lib/trace/runReportCli.mjs` (new, mirroring qpo's).

`run_report.json` in the run dir plus the durable record at
`runs/qa-browser-test/<feature>/<run-id>.json`.

**Verify:** same trace → byte-identical report twice; a completed run classifies `finalized` and the
gate returns `pass` or `fail` rather than `not_yet_evaluated` (the gap-4 regression test); an
unfinalized run with a stale tail classifies `abandoned`.

### X1 — The cross-run phase workbook

**Files:** `lib/run-trace/workbook/` (pure row builders + a thin exceljs writer),
`lib/run-trace/cli/exportWorkbook.mjs`, `package.json`.

Reads durable records from **both** skills. Sheets: `Runs`, `Phases`, `Units`, `LLM`, `Errors`,
`Artifacts`. `Phases` is one row per `(skill, feature, run, phase)` and carries reserved empty
`eval_score` / `eval_verdict` / `eval_rubric` / `eval_run_id` columns.

**Verify:** the builder is pure — same records → byte-identical rows twice; `Phases` contains a row
for every phase of every indexed run **including phases that never ran**; both skills appear; a run
with no durable record is absent rather than half-present; the emitted file opens in Excel.

### PILOT — BCIN-8194 through the instrumented qa-browser-test pipeline

First two-skill row set; first real consolidated comparison against its qpo sibling.

---

*After the pilot:*

### S7 — Cross-run index, two-skill

`listFeatureRuns` extended to enumerate every skill. Configurable version floor on the full dotted
tuple, as specced in the parent plan.

### S8 — Annotations

Parent plan's anchor model, with qbt's `unit` added to the `kind` vocabulary alongside
`campaign_<hash>`. Orphans detected, not re-anchored. Per the parent plan's blind spot 8, S8 is
justified only if an `lib/eval-harness` consumer is written for `feedback/`.

### S9 — Consolidated dashboard

Parent plan's S9 with its listed mockup corrections, plus a **skill column at L0 and a skill
filter** (decision 13). `POST /api/annotate` remains the only write endpoint.

---

## Verification (required)

Nothing claimed done without executed output in the same turn.

| Outcome | Exact check |
|---|---|
| qbt run boundary exists | Two fresh runs on one feature → two run dirs, first untouched; `--resume` reuses |
| Ambiguity refused | Fresh start over an unfinalized run exits non-zero with the resume command in stderr; two unfinalized runs make `--resume` refuse and list both |
| Main-root resolution | From inside a linked worktree, the resolved qbt run root equals the main worktree root |
| Migration honest | `migrateRuns.mjs --skill qa-browser-test` maps all 6 variants under their base feature; the id-source annotation names the actually-missing field |
| strategy-test folded in | `run.json.strategy_test_run_dir` is absolute and under the run dir; `npx vitest run lib/strategy-test/` green |
| Gap 4 closed | A completed qbt run classifies `finalized`; the gate returns `pass`/`fail`, not `not_yet_evaluated`; `latest` is written |
| Gate stays non-circular | Import analysis: the gate never reads `trace.jsonl` for expectations. Fixture: a stage present in `events.jsonl` and absent from the trace raises a violation |
| Extra event kinds tolerated | A fixture `events.jsonl` carrying `spawn` / `scenario_start` / `progress` reduces without error and invents no attempts |
| Logs persisted | `ls output/qa-browser-test/<feature>/runs/<id>/logs/` non-empty |
| Unit grain real | BCIN-8194's `scenarios/campaign_0203fa5f:master/` yields one complete unit row; unsourced fields render `unmeasurable` **with a reason** |
| Silent failures visible | Injected failure at each of the 7 sites → `step` `status:"failed"` naming which path fired; caller behaviour byte-identical |
| Taxonomies stay separate | No trace module imports `defect-detection/errorCodes.mjs` |
| Reducer deterministic | Same trace → byte-identical `run_report.json` twice |
| Workbook deterministic | Same durable records → byte-identical rows twice; no LLM client imported on any workbook path |
| Workbook is complete | `Phases` has a row for every phase of every indexed run **including never-run phases**; both skills present |
| Workbook opens | The emitted `.xlsx` opens in Excel without a repair prompt |
| Consolidated view | L0 lists features from both skills; the skill filter narrows to each |
| No regression | `npm test` green. Per the pilot-fixes handoff, **4 tests are red on `main` and are not ours** — `lib/tests/qaSkillDocumentationDiagrams`, `runPhase2_5`, `featureKeyedBacklink` (×2). Prove any suspected regression against a detached worktree at HEAD, never `git stash` |

---

## Out of scope (required)

- **Per-phase eval itself.** Columns reserved; no rubric, judge or scoring in this plan.
- **Scenario pass/fail in the trace.** Stays in `final_report.md` and the reverification report
  (decision 11).
- **Reworking `defect-detection/`.** Its enum and triage are untouched.
- **Run-vs-run deltas, trend lines, sparklines.** Still cut, for the parent plan's reason: no
  comparability data below the eligibility floor.
- **Any LLM-authored dashboard or workbook element.**
- **Recovering qbt runs already clobbered.** Gone.
- **Event backfill from mtimes.** Historical dirs are migrated, never reconstructed.
- **Changing what any stage computes.** Trace observes; it does not alter results.
- **Dashboard as a control plane.** Annotations are its only write path.
- **Auth / multi-user / hosting.**
- **Renaming `events.jsonl`.** It is the gate's independent oracle and must stay byte-stable.
- **A shared abstract lifecycle across the two skills.** The workbook carries both vocabularies
  side by side rather than inventing equivalences between a planning phase and a browser stage.

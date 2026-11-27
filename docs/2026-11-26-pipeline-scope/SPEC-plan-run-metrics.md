# Spec: qa-test-plan and qa-test-run task metrics, cost by feature and round — V1

Status: proposed · Modules `plan-metrics`, `run-metrics` and `feature-rounds` of the [capability map](capability-map-metrics.md) · Depends on: `contract-ext`

Original: [SPEC.md](SPEC.md) (D3 `qa-task-metrics/v1` contract, D6 scorecard reads metrics).
Builds on: [SPEC-scorecard-formal-tab](../plans/2026-11-24-formal-coverage-scorecard/SPEC-scorecard-formal-tab.md) (the TLA+/PBT cost view).

## Objective

The owner wants to see, for every feature, what planning and testing it cost, broken down by round, including
the TLA+ and PBT work and the time the owner spent reviewing. Today:

- qa-test-plan and qa-test-run write no `qa-task-metrics/v1` records (AGENTS.md rule 7), so the scorecard prices
  them from session transcripts after the fact.
- Cost is grouped per session (`featureCost.mjs`) or per plan folder (`formalCosts.mjs`), never per round.
- The owner's review minutes (`stage.mjs --close --minutes`) appear only in the Formal tab's side by side.
  The owner-review gate's wall time is shown only there too.

The change:

1. Both skills adopt the task metrics contract and write detailed cost records, each stamped with the skill version.
2. The scorecard shows cost and time per feature, and inside a feature per round. TLA+ and PBT are their own
   segments, with charts.
3. When the owner answers a review stop, qa-test-plan records the review time and the owner's decision. Both appear in the scorecard.

## Decisions taken with the owner (2026-11-26)

| Question | Decision |
|---|---|
| Plan round | One **owner-review cycle**. Round 1 is the work up to the first owner-review stop. Each later round is the revision work up to the next stop. The detailed stage starts a new round and ends at its own stop. |
| Run round | One **RUN_ID**. A new run, or a selected rerun in a new partial folder, is a new round. Each session that resumes the same RUN_ID is an attempt. |
| Scorecard view | A **feature drilldown**: a Cost by feature table that expands into per-round stacked bars, with TLA+ and PBT highlighted. |
| Review time | **Ask + gate clock.** The owner still reports minutes (`human_intervention_minutes`). The gate's open→close wall time is recorded too, and the reported minutes show first. |
| "TLB+" | Read as **TLA+**: the `model-author`, `model-run` and `coverage` steps, plus TLC machine time. |

## Assumptions (correct at approval)

1. **Feature** means the Jira key. Variant folders (`BCIN-1140-android`, `BCIN-6386-formal`) roll up under their key, and
   each round shows its folder. A PBT run with no `featureKey` (a surface run) goes in a "no feature" row.
2. The contract gains one **optional** top-level key, `steps`. The flat `context` cannot hold a per-step breakdown,
   and adoption removes the run-cost rows the Formal tab reads today (`isAdoptedUsageRow`), so the steps must
   live in the record. The key is additive: existing records stay valid, and the schema name stays `qa-task-metrics/v1`.
3. **PBT LLM cost** is the agent's cost inside a new `pbt` stage of the qa-test-plan trace: driving Bombadil, triage
   and replay. **PBT machine time** is `wallMs` from that run's `summary.json`. It is assigned to the plan round
   whose window holds the run's `startedAt`, for the same feature key.
4. **TLA+ machine time** is the sum of `wallMs` from the round's TLC run records (`run.json`) and coverage record.
5. Copilot and Codex sessions have no transcript, so their records say `llm_cost_source: "unavailable"`, as D3 already does.
6. Both skills move from `version: 0.1.0` to `0.2.0` (the record's `harness_version`).
7. qa-test-run records human effort at every owner stop (M3), not only at the finish.

## Design

### M1. Contract: optional `steps`

Moved to [SPEC-contract-ext](SPEC-contract-ext.md) C1. The effort log (C2) and own-session cost helper (C3) are there too.

### M2. qa-test-plan writes one `plan_round` record per round

- **When:** at `stage.mjs --stage owner-review --close --minutes <n> --decision <approved|changes-requested>`.
  The wrapper (`skills/qa-test-plan/scripts/stage.mjs`) runs the metrics write after the trace close, on a best-effort basis.
  A failure prints one JSON line and never blocks the plan.
  A standalone `node skills/qa-test-plan/scripts/metrics.mjs <feature-dir> [--backfill]` rewrites every round
  from the trace and receipts.
- **Round windows:** these are pure and come from `trace.jsonl` (`stepsFromTrace`). Round k runs from the end of
  gate k-1 (or the first record) to the close of gate k. An open gate means the round is still in progress,
  and no record is written yet.
- **Record fields:**
  - `task_type: "plan_round"`, `task_id: "plan_round:<folder>:r<k>"`, `run_id: <folder>`, `round_id: "<KEY>@plan-r<k>"`.
  - `agent_verdict` is the plan status offered at the stop: `skeleton` or `detailed`.
  - `reference_verdict` is the owner's `--decision` (`approved`, `changes-requested` or `rejected`, with `--reason`).
  - `human_intervention_minutes` holds the reported minutes, written to the shared effort log (activity `plan-review`, round `r<k>`). `context.gate_wall_seconds` holds the gate clock.
  - `context` also holds `jira_key`, `folder`, `stage` (`skeleton` or `detailed`), the case and question counts,
    and `has_model` (0 or 1).
  - `attempts` has one entry per session slice inside the window: kind `session`, outcome `stopped`, and the slice's cost and active time.
  - `steps` has one entry per stage, from the slices, split by the stage windows (shared lib step rollup).
    The `pbt` and TLA+ steps add their machine seconds (Assumptions 3–4).
- **Cost:** sessions are found through `<feature-dir>/receipts/` stamps, then costed with
  `costSession`/`costSessionUsage`, and split by window. No guesses.
- **New stage:** `pbt` is added to `QA_TEST_PLAN_STAGES`, and the SKILL.md stage-trace paragraph names it.
- **SKILL.md:** the owner-review close gets the `--decision` flag, a new `## Metrics` section names the contract and
  `metrics/`, and the version moves to `0.2.0`.

### M3. qa-test-run writes one `test_run` record per RUN_ID

- **When:** at step 7, on finish or pause, before the end stamp:
  `node skills/qa-test-run/scripts/metrics.mjs <runDir> [--human-minutes <n>]`. Each session on the run appends an
  attempt and rewrites the record (`metrics/versions/` keeps the old file). The write is best effort.
- **Record fields:**
  - `task_type: "test_run"`, `task_id: "test_run:<RUN_ID>"`, `run_id: <RUN_ID>`, `round_id: "<KEY>@run-<RUN_ID>"`.
  - `agent_verdict` is the run state: `finished` or `paused`.
  - `build_id` is the build recorded in `test-results.md`.
  - `context` holds `jira_key`, the pass, fail, blocked and not-run counts, the defect candidate count and the lane count.
- **Steps:** `coordinator` (group `agent`) and `lane-<n>` (group `lane`), one per lane subagent. The lane
  subagents are matched through `costSessionUsage(...).bySubagent` and their task text, and each `lane-<n>` step carries
  that subagent's cost. This makes the cost of each lane visible. qa-test-run has no stage trace, so it needs no new one.
- **Human effort (owner, 2026-11-26).** At each owner stop the coordinator asks the owner how many minutes they spent,
  then records the answer with `lib/task-metrics/cli/effort.mjs --skill qa-test-run --round <RUN_ID>` under one of these
  activities:
  - `start-approval`: the plan check and the account gate;
  - `unblock`: the owner fixes a setup blocker or an outage;
  - `candidate-review`: the owner fills in the Verdict, Reason, Approve, Jira and Spec cells;
  - `upload-confirm`: the owner answers the Jira upload question;
  - `other`.

  A two-stage trace (`owner-wait`, opened at each stop and closed when the owner answers) gives
  `context.gate_wall_seconds`. It uses the shared `lib/run-trace/cli/stage.mjs` through a new
  `skills/qa-test-run/scripts/stage.mjs`. `human_intervention_minutes` is the sum of the entries, and
  `context.human_minutes_<activity>` holds each activity's share. The optional `--human-minutes` flag is dropped.
- **SKILL.md:** a `## Metrics` section, the owner-stop effort call and the metrics call in step 7, and the version moves to `0.2.0`.

### M4. Adoption

- Both skills are added to `ADOPTED` (`lib/tests/taskMetricsAdoption.test.mjs`) and `ADOPTED_SKILLS` (scorecard).
- History is written by [SPEC-ledger-backfill](SPEC-ledger-backfill.md) before the scorecard stops reading logs ([SPEC-records-only](SPEC-records-only.md)).

### M5. Scorecard: Cost by feature → round

- The `taskmetrics` reader carries `steps`, `roundId`, `humanMinutes`, `context.gate_wall_seconds`,
  `harness_version` and the feature key into the row facts. This is pure and extends `taskMetricRow`.
- **New pure view model `ui/featureRounds.mjs`:** rows are filtered by the page filter and grouped by the feature key.
  - Each feature has the totals plan USD, run USD, author USD, TLA+ USD, PBT USD, AI time, machine time (TLA+, PBT, local and CI runs),
    owner minutes (reported) and gate wall time.
  - Each feature lists its rounds in time order (plan r1…rn, then the runs, then qa-wdio-author runs once `author-metrics` lands). A round carries its skill, skill version,
    folder, verdict and owner decision, steps, attempts, cost source and totals.
  - Unknown stays null. It is never 0.
- **API:** `/api/functions` adds a `featureRounds` block to the new-feature-test function. `status --breakdown feature`
  prints the feature totals.
- **UI** (`ui/js/render/fnFeatureRounds.js` plus a CSS file, following the formalCost pattern; inline SVG, no
  chart library):
  - A table with one row per feature, sortable by USD.
  - The chosen row expands into one stacked horizontal bar per round, one segment per step. TLA+ is
    highlighted with the existing `fv-model-*` classes, PBT gets its own colour, and lane steps alternate.
  - A **USD · tokens · AI time · machine time** toggle uses the same radio pattern as formalCost.
  - A second bar per round shows time: AI, then machine, then the owner, with the owner's reported minutes beside the gate clock.
  - A table fallback is provided for accessibility.
- **Existing views move to the records:**
  - `featureCost.mjs` reads qa-test-plan and qa-test-run cost from task-metric rows. qa-wdio-author stays session-based.
  - The Formal tab's "Where the extra goes", side by side, and `formal.cost.model-share` read `steps` from
    `plan_round` rows instead of run-cost rows. Their output shape is unchanged, so the existing UI keeps working.
- `METRICS-CATALOG.md` gets the two new task types, the `steps` field and the feature → round view, in the same change.

## Commands

```
node skills/qa-test-plan/scripts/stage.mjs --run-dir <feature-dir> --stage owner-review --close --minutes 25 --decision approved
node skills/qa-test-plan/scripts/metrics.mjs <feature-dir> [--backfill] [--dry-run]
node skills/qa-test-run/scripts/metrics.mjs <runDir> [--human-minutes <n>] [--backfill] [--dry-run]
bash skills/harness-scorecard/scripts/run.sh collect --sources taskmetrics
bash skills/harness-scorecard/scripts/run.sh status --breakdown feature
npx vitest run lib/task-metrics lib/tests/taskMetricsAdoption.test.mjs skills/qa-test-plan skills/qa-test-run skills/harness-scorecard
```

## Project structure (new or changed)

```
lib/task-metrics/schema.mjs, validate.mjs, checks.mjs       # optional steps (M1)
lib/task-metrics/rounds.mjs                                   # pure: trace + slices → round windows, step split (shared by both skills)
skills/qa-test-plan/scripts/metrics.mjs                       # CLI, I/O edge
skills/qa-test-plan/scripts/lib/metrics/{record,rounds,formalTime}.mjs   # pure builders
skills/qa-test-plan/scripts/lib/stages.mjs, stage.mjs         # pbt stage, --decision, write hook
skills/qa-test-run/scripts/metrics.mjs                        # CLI, I/O edge
skills/qa-test-run/scripts/lib/metrics/{record,lanes}.mjs     # pure builders
skills/harness-scorecard/scripts/lib/readers/taskmetrics/rows.mjs
skills/harness-scorecard/scripts/lib/readers/usage/adopted.mjs
skills/harness-scorecard/scripts/lib/ui/featureRounds.mjs, featureCost.mjs, formalCosts.mjs, formalTab.mjs
skills/harness-scorecard/ui/js/render/fnFeatureRounds.js, ui/styles/featureRounds.css
tests mirror each path under scripts/test/ or tests/
```

## Code style

Same as the automation-review and defect-verify builders: pure record builders, I/O only in the CLI.

```js
export const planRoundRecord = ({ common, round, attempts, steps, minutes, decision, now }) => ({
  schema: SCHEMA, skill: 'qa-test-plan', task_type: 'plan_round',
  task_id: `plan_round:${round.folder}:r${round.n}`, run_id: round.folder, round_id: `${round.key}@plan-r${round.n}`,
  agent_verdict: round.offered, reference_verdict: decision, human_intervention_minutes: minutes,
  ...totalsOf(attempts), attempts, steps, harness_version: common.harnessVersion, recorded_at: now, /* … */
})
```

## Testing strategy

- **Unit tests (no mocks):**
  - the steps validation, including the sum rule;
  - round windows from trace fixtures: one round, three review cycles, a session spanning two rounds, an open gate;
  - the step split;
  - lane matching;
  - each record builder against `validateTaskMetrics`;
  - `featureRounds` grouping: variant folders, a surface PBT run, unknown cost.
- **I/O tests:** real temp dirs (`mkdtempSync`) with fixture transcripts, receipts and `trace.jsonl`, plus
  `QA_SKILLS_MAIN_ROOT`. Each CLI gets a subprocess smoke test with `spawnSync`.
- **Regression:** the existing Formal tab tests (`formalApi`, `formalCosts`, `costStepsSession`) keep their
  expected output once their fixtures move from run-cost rows to `plan_round` rows.
- **Adoption guard:** both skills are added to the guard, so the guard's checks for the version, the Metrics section and the builder apply to them.
- **Live check:**
  - backfill on the primary checkout's BCIN-1140 / BCIN-6386 plan folders and one qa-test-run run;
  - `collect --sources taskmetrics`;
  - Playwright evidence of the Cost by feature table and a round drilldown at desktop and mobile, saved to
    `output/playwright/`.

## Boundaries

- **Always:**
  - TDD;
  - unknown is null, never 0;
  - cost comes only from transcripts or is `unavailable`;
  - the metrics write never blocks a plan or a run;
  - no secret goes in a record.
- **Ask first:**
  - any change to the contract other than the optional `steps`;
  - removing a Formal tab panel;
  - changing how qa-wdio-author is costed.
- **Never:**
  - shell out to a model CLI;
  - edit an approved plan;
  - write metrics into a clone's `output/`;
  - count one session's cost in two rounds.

## Success criteria

1. **Records validate:** for a plan with two review cycles plus a detailed stage, `metrics.mjs` writes three valid
   `plan_round` records. The cost of all three sums to the folder's priced session total within `SUM_TOLERANCE`.
2. **Review time is complete:** every `plan_round` record has `harness_version: "0.2.0"`, the reported owner minutes, the gate wall
   seconds, and the owner decision.
3. **Run records validate:** a qa-test-run RUN_ID resumed in two sessions has one valid `test_run` record with two attempts and one
   `lane-<n>` step per lane.
4. **TLA+ and PBT time:** the TLA+ steps carry the TLC machine seconds, and a PBT run inside a round shows up as that round's `pbt` step with
   the summary's machine seconds.
5. **Cost by feature:** the scorecard shows each feature's totals and expands into its rounds, with TLA+ and PBT segments, owner minutes
   and the skill version. The API and `status --breakdown feature` give the same numbers.
6. **Formal tab unchanged:** after adoption, the Formal tab's cost panels show the same values they did before for backfilled folders.
   The run-cost rows of these skills are gone.
7. **All green:** `npx vitest run` passes for `lib/`, the two skills and harness-scorecard, and the adoption guard covers all four skills.

## Out of scope (deferred)

- A `harness-version` breakdown dimension. The version shows on each round in V1, and filtering by version comes later.
- Owner minutes for qa-test-run beyond the optional flag. There is no new review gate in qa-test-run.
- Settling `evaluation` (outcome_correct and the others) for plan rounds. A later escape-rate link could fill it.
- qa-wdio-author adopting the contract.
- Cost forecasting and budgets per feature.

## Resolved (owner, 2026-11-26)

1. `--decision` accepts `approved`, `changes-requested` or `rejected`. `rejected` requires `--reason <text>`, which is
   stored as `context.decision_reason` (scrubbed).
2. A session that works on two runs is split by each skill's stamp window, never evenly.
3. The scope grows into the [capability map](capability-map-metrics.md): no consumer reads session logs, every
   skill writes records, and qa-test-run records human effort.

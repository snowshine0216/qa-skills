# Spec: defect-verify: per-stage records, batch-safe cost, and the Defect verify tab — V1

Status: proposed · Module `verify-metrics, verify-view` of the [capability map](capability-map-metrics.md) · Depends on: contract-ext
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

The owner wants clear records for each defect-verify stage: Jira read, build inclusion, case plan, case verify and
comment post. The scorecard must break cost down by defect, then by run, then by stage. The scorecard tab "RTT verify"
is renamed **Defect verify** to match the skill.

## What the double check found (2026-11-26, 17 runs in the primary checkout)

| # | Finding | Evidence | Effect |
|---|---|---|---|
| F1 | **Batch runs count one session's cost once per record.** `taskMetricsEnd.mjs` prices each run over its stamp window (`costSession` since/until). In batch mode every run folder carries the same session window. | 7 BCVE runs on 2026-11-21 share session 554c3eab with the same window, 02:16→06:45 | The 7 records would claim 7 × \$35.35 ≈ \$247 for a \$35.35 session. It hasn't hit data yet only because no record has been written. |
| F2 | 15 of 17 runs have **no `trace.jsonl`** (no step records), no `cost_report`, no `inclusion.json` and no `cases.json`. | Every 11-18/19/21 batch run | These runs have no stage detail and cannot get it back. Step records depend on the agent remembering them, and the batch subagents did not. |
| F3 | The Codex run (BCFR-6572) has `comment.json` and `comment-receipt.json` but no `comment` step. Its `case-list`, `approve-cases`, `approve-verdict` and `apply` are also missing. | its `trace.jsonl` | Stages ran without being traced. |
| F4 | **A skipped run writes no record.** For inclusion `AWAIT_ENV_UPGRADE` or `WAITING_FOR_BUILD` the run ends with no verdict, and `taskMetricsEnd` returns `skip: 'no verdict recorded'`. | `taskMetricsEnd.mjs:39` | The cost of reading a ticket and checking inclusion for a defect not yet in the env is lost. |
| F5 | **Pilot mode writes no record.** | `_pilot/` has no `metrics/` | Assessment cost is invisible. |
| F6 | The record has **one `verify` attempt per `read-ticket` open and no stage detail.** | `taskMetrics.mjs` | There is no per-stage cost, outcome or status. |
| F7 | Only the BCIN-10936 run has the full 9-stage trace. Its `cost_report.json` already splits cost by stage (`stepRollup`): browser-confirm \$2.53, comment \$0.50, read-ticket \$0.23, and so on. | its `cost_report.json` | The split already works when the trace exists. |

## Design: skill side (`verify-metrics`)

### V1. Stages and what each one records

Trace stage names stay the same, so nothing that reads traces breaks. The record groups them under the owner's names:

| Owner's name | Trace stage(s) | Facts in `context` (flat), read from the file the stage writes |
|---|---|---|
| Jira read | `read-ticket` | `env_slot`, `env_status` (`ready`, `slot-missing`, `unsupported` or `unknown`), `linked_prs` |
| Build inclusion | `build-inclusion` | `inclusion_next_action`, `inclusion_checks` (how many checks, re-checks included), `inclusion_build`, `install_app` (0 or 1), from `inclusion.json` |
| Case plan | `case-list`, `approve-cases` | `cases_planned`, `cases_approved`, `case_plan_revisions`, from `cases.json` |
| Case verify | `browser-confirm` | `cases_passed`, `cases_failed`, `cases_blocked` and `screenshots`, from `results.json` |
| Verdict | `verdict`, `approve-verdict` | `verdict_proposed`, `verdict_corrected` (0 or 1) |
| Comment post | `comment` | `comment_posted` (0 or 1), `comment_id`, from `comment-receipt.json` |
| Apply | `apply` | `label_applied`, `transition` (`closed`, `none` or `failed`), from `apply.json` |

- **`steps`:** one entry per trace stage. Each entry has `phase`, which is one of the owner's names above, `status` (`ok`,
  `failed`, `skipped` or `open`), cost, tokens, AI time and wall time. `approve-*` are group `gate`, `browser-confirm` is
  group `subagent` when a subagent ran it, and the rest are `agent`.
- **Contract change:** `contract-ext` C1 gains two optional step keys, `phase` and `status`.

### V2. Batch-safe cost (fixes F1)

- **Per-run cost:**
  - A run gets the cost of its own browser subagent, matched through `bySubagent` by the `RUN_DIR` in the subagent's
    task, which the batch prompt already names.
  - It also gets the orchestrator's usage inside that run's own step windows.
  - It never gets the stamp window.
- **Batch overhead:** orchestrator usage outside every run's step windows goes to one `verify_batch` record, which is
  verdictless and stored in the first run's `metrics/`. Examples are `batch-dispatch` and the single message presenting
  every case list. `context.batch_runs` lists the run folders, and `context.batch_size` gives their count.
- **No double count:** the batch's records sum to the session total within `SUM_TOLERANCE`, and a test fixture checks this.
- **Single runs:** behaviour is unchanged, apart from the step detail.

### V3. Every run writes a record (fixes F4, F5)

- **Skipped runs:** `agent_verdict` gains `SKIPPED`. A run that stops at inclusion `AWAIT_ENV_UPGRADE` or
  `WAITING_FOR_BUILD` writes its record with the stages it ran, and `context.skip_reason` holds the `nextAction`.
- **Pilot:** `pilot check` writes one `defect_assessment` record per sampled key. `agent_verdict` is `testable` or the
  category. The cost is the assessor subagent's, and the orchestrator's share goes to a `verify_batch` record for the
  pilot.

### V4. Stage records you can rely on (fixes F2, F3)

- **`step` checks the order.** It refuses to open `comment` or `apply` unless `approve-verdict` has closed, and
  `browser-confirm` unless `approve-cases` has closed. Exit 2 means refused. The step is a write gate as well as a record.
- **`end` reports gaps.** It sets `context.trace_complete` (0 or 1) and `context.stages_missing` (a count). When an
  artifact exists without its stage (`comment.json` with no `comment` step), it names the stage in a warning line.
- **`apply`** already records its own step. `comment` gets the same treatment through a new
  `run.sh comment <KEY> --run-dir … --payload comment.json` wrapper around jira-cli, which opens and closes the step and
  saves the receipt.
- **Batch prompt:** the batch subagent prompt template in SKILL.md carries the literal `run.sh step` lines for its stages.

### V5. Human effort

- At `approve-cases` and `approve-verdict`, SKILL.md asks the owner for minutes and records them with `cli/effort.mjs`.
  In batch mode the single case-list approval is recorded once, on the `verify_batch` record, with activity
  `approve-cases`.
- `context.gate_wall_seconds` comes from the two gate stages.

### V6. Version and backfill

- **Version:** `3.2.0` moves to `3.3.0`.
- **History:** the 17 historic runs are written by `ledger-backfill`:
  - BCIN-10936 gets full steps from its `cost_report.json`;
  - BCFR-6572 (Codex) gets the stages it traced, with cost `unavailable`;
  - the 15 runs with no trace get `shared_session` records for their batch sessions and stage facts from
    `results.json` and `results.md` where present. They get no stage cost.

## Design: scorecard side (`verify-view`)

- **Rename:** the function id moves from `rtt-verify` to `defect-verify` and its name becomes **Defect verify**.
  `rtt-verify` stays a read-only alias for URLs, the `/api` filter and saved state.
  - The labels change in `metrics/functions.mjs`, `catalog.mjs` FUNCTION_IDS, `ui/js/render/fnConfig.js`, `cost.js`
    (`RTT verify (strategy-test)` becomes `defect-verify`), `scorecard.js` (`Verify (RTT)`), `verifyEvidencePanel.js`,
    `fnLists.js` and `api.js`.
  - Metric ids `verify.*` keep their names, because they are stable ids. "RTT" stays only where it names the Jira queue
    (pilot filter 30581).
- **Drilldown `ui/defectVerify.mjs`** (pure) plus `ui/js/render/fnDefectVerify.js` (inline SVG, the formalCost pattern):
  - **Level 1, defects:** key, latest verdict, Jira settle, runs, total USD, AI time, owner minutes and the inclusion
    `nextAction`.
  - **Level 2, runs** (rounds) of one defect: date, mode (single, batch or pilot), verdict, cost source and trace
    completeness.
  - **Level 3, stages:** a stacked bar by the owner's stage names, with a USD · tokens · AI time · wall time toggle. A table
    gives each stage's status, cost, time and facts (for example "Build inclusion: VERIFY, 2 checks").
  - **Across defects:** the mean cost and time per stage, the failed or skipped rate per stage, and the inclusion
    `nextAction` mix.
  - Batch overhead shows as its own "Batch overhead" row, and is never spread over the defects.
- **API:** `/api/functions` adds a `defectVerify` block, and `status --breakdown defect-stage` prints the per-stage table.

## Testing

- **F1 regression:** a 3-run batch fixture where one session, one subagent per run and orchestrator gaps sum to the
  session total, with no record above its share.
- **Pure tests:** the stage-fact extraction from each artifact; `SKIPPED` and `defect_assessment` records; the `step`
  order gate; the gap warnings; the drilldown grouping; the rename alias.
- **I/O tests:** `end` on temp run folders (single, batch, skipped), plus subprocess tests for `run.sh step` (refused
  order, exit 2) and `run.sh comment --dry-run`.
- **Live check:** run the backfill on the 17 runs, then collect. Playwright captures the Defect verify tab, desktop and
  mobile, with a defect expanded down to its stages.

## Success criteria

1. A batch of N defects in one session writes N `defect_verification` records and one `verify_batch` record, whose
   costs sum to the session total.
2. Each record from a full run has 9 steps under the 7 owner names, each with a status and its facts.
3. Skipped and pilot runs have records.
4. The tab reads **Defect verify**, and an old `rtt-verify` link still opens it.
5. The drilldown goes from a defect to its runs to its stages, and its numbers match the API and `status`.

## Out of scope (deferred)

- Settling the `evaluation` fields for verify records. The Jira settle stays the reference.
- Renaming the `verify.*` metric ids.

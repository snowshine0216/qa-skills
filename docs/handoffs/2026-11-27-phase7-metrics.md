# Handoff: task metrics Phase 7, other skills write their own records (2026-11-27)

Resume from this file in a clean session. Read it, then `docs/2026-11-26-pipeline-scope/todo-metrics.md` (each task's status and proof), then run `git status` and `git log --oneline -10` on main. The earlier handoff, [2026-11-27-plan-run-metrics.md](2026-11-27-plan-run-metrics.md), covers Phases 0–6 and stays valid for its environment notes.

## Active work

- **Goal (unchanged).** Every skill writes its own `qa-task-metrics/v1` records (cost, time, rounds, steps, owner effort), stamped with the skill version, and the scorecard reads only records. Specs, plan and checklist are in `docs/2026-11-26-pipeline-scope/`.
- **Done.** Phases 0–7 and Checkpoints A–F. Phases 0–6 merged in PR #1281; Phase 7 is on branch `claude/task-metrics-phase7`, merged to main by the PR that carries this file.
- **Phase 7 commits.**
  - `84eecc084` T28 qa-wdio-author `wdio_author_run` builder; `43e36d605` T29 the record on every exit, `--human-minutes`, `run.sh metrics`, SKILL.md 0.2.0.
  - `526086f9d` T30 qa-wdio-fix-jobs `wdio_fix_run` builder (one record per approved plan digest); `bf8cafadc` T31 `record-pr` and `run.sh metrics` write the records, `begin` and `plan-review open|close` verbs, SKILL.md 0.2.0, ADR-0044 amended.
  - `dc2669550` T32 automation-review `run.sh metrics session` (session JSON → reported attempts); `0a4083e5c` T33 the `scheduled.sh` hook and the backfill of `logs/sessions`.
  - `6f0a85455` adoption guard: qa-wdio-author and qa-wdio-fix-jobs in `ADOPTED` and `RECORDS_EFFORT`. They are **not** in the scorecard's `ADOPTED_SKILLS`; that is Phase 9, after the backfill gate.
- **Owner decisions recorded 2026-11-27** (answers to the old open questions; in `todo-metrics.md` under Phase 6):
  - Q1: a feature total with unpriced rounds shows `$X+ (k of n priced)` → T27a.
  - Q2: owner-review agent cost stays a `gate` step (no change).
  - Q3: add an open-questions count to plan_round `questions` → T27b.
  - Q4: write a plan_round record on owner-review `--fail`/`--skip` → T27c.

## Evidence

- Focused run on Node 22.13 (`npx vitest run lib/task-metrics lib/tests skills/defect-verify skills/qa-test-plan skills/qa-test-run skills/qa-wdio-author skills/qa-wdio-fix-jobs skills/automation-review skills/harness-scorecard`): 10988 passed, 10 failed, 1 skipped. All 10 failures also fail on main:
  - 9 qa-test-plan model-view tests (`check-model-coverage`, `model-walks`) need Node ≥ 22.18;
  - `skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs` flags `tqmsuser` in `references/planner-task.md`.
- `bash tests/automation_review_scheduled.sh`: 110 passed. `bash tests/qa-wdio-fix-jobs-session-stamp.sh` and `-trace.sh`: pass.
- T33 real-data dry run (read-only, checksum-verified) on the primary checkout: the 5 historic scheduled sessions total $10.1444834 in the backfill and in the scorecard reader, each session equal.

## Decisions for the owner to confirm (made during Phase 7)

1. **T32, priced once:** attempts have no session id in the contract, so a record keeps `context.reported_session_ids`. A scheduled session's transcript-priced attempts, in every record of the run, are set to $0 with `cost_source: reported`, and its reported attempt carries the whole cost; per-case judge cost for that session shows $0. `normalizeCosts` now uses `costSourceOf` so later merges keep `reported`.
2. **T33, session B** runs per run folder: without `--case` its cost goes on the run's `review_run` as a `hand` attempt (spec updated). **Session D** is added after `finish-fix`/`settle-fix`; in a backfill D's case comes from the run's fix facts (`no-case` when none), untested on real D files.
3. **T31:** `run.sh begin` stamps the start of a direct run; the agent opens and closes the `plan-review` gate (no script writes `approved_at`); the metrics verb stamps the session end before writing; assertion-approval effort goes to the round in force when the owner was asked.
4. **T29:** `--human-minutes` needs `--resume` on a halted run and is saved before the run continues; it also accepts `analysis-unconfirmed`.
5. **T28:** `build_id` is `<job>#<buildNumber>`; gate steps are named by halt reason; a resume inside the same session closes the gate at the next non-io trace record.
6. **ADR-0044 amendment:** fix-jobs writes its own task metrics; the recorder route, owner review card and `eval/` projection stay banned.

## Known gaps and follow-ups

- `dims.mjs` has no feature lookup for task-metric rows (`featureRounds`/`defectVerify` filter themselves).
- `planFacts.mjs` duplicates readPlan synchronously.
- The lib index test does not assert the clip exports.
- `harnessVersionOf` is now copied in qa-test-run, qa-wdio-author and qa-wdio-fix-jobs; move it to `lib/task-metrics`.
- `skills/automation-review/scripts/test/metrics/sessionJson.test.mjs` has a parity block that imports the scorecard reader; delete it when Phase 9 removes `readers/areview/sessionLog*`.
- automation-review `merge.mjs`: zeroed transcript attempts keep their `elapsed_seconds`, so elapsed overlaps the reported attempt's wall time within `review_run`.
- Backfill inputs from the Phase 6 sandbox still hold (15 of 17 defect-verify runs have no verdict; BCIN-1140/152 runs have no qa-test-run stamps; older plan folders have no closed owner-review).
- Out of scope: automation-review owner-stop effort.

## Resume

1. **T27a–c** (owner decisions Q1, Q3, Q4). T27a is UI: desktop and mobile Playwright evidence on a sandbox root (recipe in the earlier handoff).
2. **Phase 8 (T34–T36):** ledger read and source chooser, `backfill-task-metrics.mjs` with reconciliation against the T0 snapshot, a dry run on the primary checkout → `evidence/metrics/t36-backfill-dry-run.md`.
   - **Checkpoint G is an owner gate:** no real backfill writes into the primary checkout's `output/` until the owner approves the dry-run report.
3. **Phase 9 (T37–T43):** the scorecard reads records only, adopting the 5 skills in `ADOPTED_SKILLS`.
- **Environment:** Node via nvm (`export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" >/dev/null && nvm use >/dev/null`); vitest from the repo root; never write metrics into a clone's `output/` (`QA_SKILLS_MAIN_ROOT` for a sandbox); implementer subagents with TDD, the coordinator reviews and commits.
- **Exact next action:** on a fresh branch from main, start T27b and T27c (qa-test-plan) and T27a (scorecard) in parallel, then T34.

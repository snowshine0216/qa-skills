# Handoff: task metrics after Phase 8 (backfill done), next Phase 9 (2026-11-27)

Resume from this file in a clean session. Read it, then `docs/2026-11-26-pipeline-scope/todo-metrics.md` (each task's status and proof) and
[design-backfill.md](../2026-11-26-pipeline-scope/design-backfill.md), then run `git status` and `git log --oneline -10` on main. Earlier handoffs
([phase 7](2026-11-27-phase7-metrics.md), [phases 0–6](2026-11-27-plan-run-metrics.md)) stay valid for the environment notes and the sandbox recipe;
their "Resume" sections are done.

## State

- **Phases 0–8, T27a–c and Checkpoints A–G are done and merged** (PR #1281, #1282, #1283; #1283's merge commit is `2a437d3b2`).
- Phase 8 commits: `0b2f3d320` T27a, `7b6e329a7` T27b, `ea9032770` T27c, `58fb6ffa3` T34, `6606d1ec0` T35, `9abd24f71` T36 report,
  `406d989b8` Checkpoint G, `17f8dc8aa` review fixes (`--write` all or nothing; any skipped record aborts).
- **The real backfill has run on the primary checkout (2026-11-27). Do not run it again as a migration step.** Proof:
  [t36-backfill-real.md](../2026-11-26-pipeline-scope/evidence/metrics/t36-backfill-real.md).
  - 25 backfill records (`context.backfill_from`) are in the primary checkout's `output/` under qa-test-plan, qa-test-run, qa-wdio-author,
    qa-wdio-fix-jobs and defect-verify; `collect --sources taskmetrics` loaded them into `output/harness-scorecard/ledger.sqlite` (0 retired).
  - Ledger backup from before the write: `output/harness-scorecard/ledger.pre-backfill-20261127.sqlite`.
  - A re-run of `backfill-task-metrics.mjs` is safe and idempotent (a dry run after the fixes: exit 0, nothing to write). It aborts, writing
    nothing, if a folder later holds a live record of the same skill.
- Scorecard today: plan, run, author and fix-jobs are still priced from the usage lanes (they are not in `ADOPTED_SKILLS`), so their records
  are not double counted; defect-verify (adopted) reads its records: `cost.total:defect-verify` 52.557.

## Next: Phase 9 (T37–T43), the scorecard reads records only

- **Exact next action:** on a fresh branch from main, T37: add qa-test-plan, qa-test-run, qa-wdio-author and qa-wdio-fix-jobs to `ADOPTED_SKILLS`
  (`skills/harness-scorecard/scripts/lib/readers/usage/adopted.mjs`) and move Spend and `cost.*` (`metrics/totals.mjs`, `cost.mjs`,
  `costSkills.mjs`) to task-metric rows. Acceptance in `todo-metrics.md`: Spend for the T0 window equals T0, and the re-fixtured tests keep
  their values. Also remove them from the lib/tests adoption guard's "not yet in ADOPTED_SKILLS" note (`lib/tests/taskMetricsAdoption.test.mjs`).
- Then T38–T40 (independent of each other after T37), T41 (delete the log readers, retire the usage lanes), T42 (guard and docs), T43 (the
  before/after status diff against T0 and Playwright of every tab).
- Expected after T37 (current ledger): plan 41.7217, run 370.2254, author 131.2089, fix-jobs 84.3786, defect-verify 52.5570. Against T0 the
  known differences are BCIN-10750 (+6.3024, in the ledger since 2026-11-27) and BCIN-6386-formal (11.6265, `pending` in T0's per-run plan).
  The rest of session (plan 14.97, fix-jobs 34.79, defect-verify 14.71) is in no record, as today.
- Rules: implementer subagents with TDD; the coordinator reviews, re-runs and commits; frontend changes need desktop and mobile Playwright on a
  sandbox root (`QA_SKILLS_MAIN_ROOT`); never write metrics into a clone's `output/`; push or PR only when the owner asks.

## Decisions the owner has not explicitly confirmed

The owner approved the T36 report as a whole; these choices are in it and in design-backfill.md (decisions 1–11): rest of session in no record;
transcript fallback above $0.01; usd-0 link attempts to a `shared_session`; last fix-jobs round only; no run record for the 15 verdictless
batch runs; `harness_version: unknown`; synthetic plan r1; shared host = first folder; T0 warns. Also T27a (`pricedUsd` beside `totals`;
sorting treats a partly priced total as null), T27b (what counts as an open question), T27c (fail/skip rounds carry no minutes).

## Environment

- Node 22.13 via nvm: `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" >/dev/null && nvm use >/dev/null`; vitest from the repo root.
- Known failures, also on main: 9 qa-test-plan model-view tests need Node ≥ 22.18 (`check-model-coverage`, `model-walks`);
  `skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs` flags `tqmsuser`.
- `run.sh status` prints JSON by default (there is no `--json`); it reads more than the ledger, so a sandbox with only the ledger is not a fair
  baseline for it.
- `gh` is at `/opt/homebrew/bin/gh`; the repo has no CI checks on PRs.

## Known gaps

- The live plan_round record stops at the owner-review close, so usage after the last closed round is in no live record until the next round
  closes (BCIN-10750, $0.09).
- UI (T27a Playwright pass): the lower-bound cell wraps on mobile; the 1008 px feature table scrolls in its box with no hint; the Folders column
  lists only plan folders.
- `dims.mjs` has no feature lookup for task-metric rows; `planFacts.mjs` duplicates readPlan; `harnessVersionOf` is copied in three skills;
  `sessionJson.test.mjs`'s parity block imports the scorecard reader (delete it in T41).

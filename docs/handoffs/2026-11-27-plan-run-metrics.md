# Handoff: plan/run task metrics, cost by feature → round, Defect verify (2026-11-27)

Resume from this file in a clean session. Read it, then `docs/2026-11-26-pipeline-scope/todo-metrics.md`, then run `git status`.

## Active work

- **Goal and accepted scope.** These skills write their own `qa-task-metrics/v1` records, stamped with the skill version: qa-test-plan, qa-test-run, defect-verify, qa-wdio-author, qa-wdio-fix-jobs and scheduled automation-review. The scorecard shows cost and time by feature, then by round: TLA+ and PBT as their own segments, the owner's review minutes, the gate clock and the decision. The "RTT verify" tab becomes "Defect verify", with a defect → run → stage drilldown. **Only the scorecard is barred from reading session logs**; every skill writes its own records instead.
- **Specs.** Under `docs/2026-11-26-pipeline-scope/`:
  - `capability-map-metrics.md`
  - `SPEC-contract-ext.md`
  - `SPEC-plan-run-metrics.md`
  - `SPEC-verify-metrics.md`
  - `SPEC-author-metrics.md`
  - `SPEC-fixjobs-metrics.md`
  - `SPEC-areview-scheduled.md`
  - `SPEC-ledger-backfill.md`
  - `SPEC-records-only.md`
- **Plan and checklist.** `plan-metrics.md` holds the plan. `todo-metrics.md` is the source of truth for each task's status and proof.
- **Branch.** `claude/scorecard-pipeline-metrics-contract-c93991`. Phases 0–6 were merged to main by the PR that carries this file.
- **Worktrees.** None remain active after the merge. The old worktree is `.claude/worktrees/scorecard-pipeline-metrics-contract-c93991`; start new work on a fresh branch from main.

## Evidence and decisions

- **Done (T0–T27, Checkpoints A–E).** The proofs are in `todo-metrics.md`. Highlights:
  - **Contract** (`lib/task-metrics`):
    - Optional `steps`, with the sum rule: step costs are null exactly when the record is unavailable.
    - The effort log `metrics/human-effort.jsonl` and the own-session cost helpers.
    - `clipUsage.mjs`.
    - Step status: `ok | failed | skipped | open`.
  - **qa-test-plan 0.2.0.** One `plan_round` record per owner-review cycle.
    - Closing the gate: `stage.mjs --stage owner-review --close --minutes <n> --decision approved|changes-requested|rejected`. `rejected` needs `--reason`.
    - The record carries TLA+ and PBT machine time.
    - `metrics.mjs <feature-dir>` rewrites every round.
    - A round with agent activity outside every stamped session is unavailable, never $0.
  - **qa-test-run 0.2.0.** One `test_run` record per RUN_ID, written at finish or pause.
    - Steps: `coordinator` plus `lane-<n>`.
    - The `owner-wait` gate and owner-stop effort.
    - The same unstamped-activity rule (38806d545).
  - **defect-verify.** Per-stage steps under 7 phases, with stage facts.
    - Batch-safe cost, with a `verify_batch` overhead record.
    - SKIPPED and pilot records.
    - A run with unavailable cost keeps its stages (e392d53ae).
  - **Scorecard.**
    - Task-metric rows carry `steps`, `context`, `jiraKey`, the gate clock, the version and the decision. Each row is dated by its run's start day (ace3895ae).
    - `featureRounds` view and UI on the New feature test tab.
    - Rename to Defect verify. The `rtt-verify` alias works for links and metric ids.
    - `defectVerify` drilldown view and UI.
    - `status --breakdown feature` and `status --breakdown defect-stage`.
- **Verified.**
  - harness-scorecard suite: 3719 passed.
  - Wide run (lib, qa-test-plan, qa-test-run, defect-verify, automation-review): 9989 passed.
  - **Known failures, not caused by this work:**
    - 9 qa-test-plan model-view tests that need Node ≥ 22.18. They pass on 22.23.4 (`check-model-coverage`, `model-walks`).
    - `lib/credential-store/tests/storeIo.test.mjs` fails under `/private/tmp`.
  - Playwright evidence was captured in the worktree's `output/playwright/` (`feature-rounds-*.png`, `defect-verify-*.png`) on a scratch sandbox root. Neither is in git: `output/` is ignored, and the sandbox has been deleted.
  - Checkpoint D live records: `docs/2026-11-26-pipeline-scope/evidence/metrics/d-bcin-6386-*.json`. Round 1 is $11.6265, which matches the ledger's run-cost rows exactly.
- **Decisions accepted.**
  - **Rounds:** a plan round is one owner-review cycle; a run round is one RUN_ID.
  - **Cost split:** cost is split by stamp window, and no session is counted in two rounds.
  - **Unknown values:** unknown is null, never 0.
  - **Cost sources:** cost comes only from transcripts; otherwise it is `unavailable`.
  - **Writes never block:** a metrics write never blocks a plan or a run.
  - **Shared sessions:** a session shared by several tasks becomes a `shared_session` record.
  - **Backfill:** a `backfill` cost source is used.
  - **Owner-review cost:** the owner-review step's own cost stays a `gate` step. Your answer is pending; see question 2 below.
  - **Feature totals:** USD and the gate clock are split by skill (`planUsd`/`runUsd`, `planGateSeconds`/`runGateSeconds`), so an unpriced run never blanks the plan.
- **Open questions for the owner. None was answered before the handoff; the code follows the defaults shown.**
  1. A feature total shows "not recorded" when any round is unpriced. The alternative is "$X+ (k of n priced)" as a lower bound.
  2. Owner-review agent cost: keep it as a `gate` step, or fold it into "(between steps)"?
  3. `questions` in plan_round is always null, because the plan reader has no open-questions count.
  4. A plan_round record is written only on an owner-review `--close`. `--fail` and `--skip` write nothing.
- **Known gaps and follow-ups.**
  - **Backfill inputs**, from the sandbox run on copies of real data:
    - 15 of 17 defect-verify runs write no record ("no verdict recorded": no `apply.json` or `results.json`).
    - The BCIN-1140-* and BCIN-152 qa-test-run runs have no qa-test-run stamps, so their record is invalid with no attempt.
    - The older plan folders (BCIN-1140*, BCIN-152, BCIN-6386) have no closed owner-review stage.
    - Phase 8 has to cover all of these from the ledger.
  - **Feature filter:** `dims.mjs` has no feature lookup for task-metric rows. `featureRounds` and `defectVerify` apply the page feature filter themselves. The cleaner fix is a lookup in `dims.mjs`.
  - **Duplicated reader:** `planFacts.mjs` duplicates readPlan synchronously.
  - **Test gap:** the lib index test does not assert the clip exports.
  - **Out of scope:** automation-review owner-stop effort.

## Resume

- **Remaining work, in dependency order** (details in `todo-metrics.md`):
  1. **Checkpoint E review** by the owner (the two views), plus the open questions above.
  2. **Phase 7 (T28–T33).** The three skills are independent, so this can run in parallel, one checkout each:
     - qa-wdio-author `wdio_author_run` records and hook, `--human-minutes`, SKILL.md 0.2.0;
     - qa-wdio-fix-jobs `wdio_fix_run` records (rounds by plan digest) and the `plan-review` gate;
     - scheduled automation-review session JSON → attempts, the `scheduled.sh` hook, and backfill of `logs/sessions`.

     Then Checkpoint F.
  3. **Phase 8 (T34–T36).** The ledger read and source chooser, `backfill-task-metrics.mjs` with reconciliation against the T0 snapshot, and a dry run on the primary checkout.
     - **Checkpoint G is an owner gate:** the owner approves the dry-run report before any real backfill writes into the primary checkout's `output/`.
  4. **Phase 9 (T37–T43).** The scorecard reads records only: adopt the 5 skills in `ADOPTED_SKILLS`, move Spend and `cost.*` to records, delete the session-log readers, and add a `noSessionLogInScorecard` guard.
- **Environment.**
  - **Node:** 22.13 via nvm. Shell prefix: `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" >/dev/null && nvm use >/dev/null`. The model-view tests need Node ≥ 22.18.
  - **Running vitest:** run it from the repository root. From inside a skill folder, test setup is not found.
  - **Data root:** the primary checkout's `output/`. Never write metrics into a clone's `output/`; use `QA_SKILLS_MAIN_ROOT` for a sandbox.
  - **Child-process tests:** use `NODE_TIMEOUT_MS` with a budget of `2 * NODE_TIMEOUT_MS + 5000`.
  - **Coding:** implementer subagents do the coding (AGENTS.md rule 5). Use TDD and pure builders, with I/O at the CLI edge.
  - **Sandbox recipe** (to check the UI on real data without touching `output/`):
    1. Under a scratch root R, copy `output/harness-scorecard/ledger.sqlite`, the skill run folders (rsync with `--max-size=3m`, excluding png, jpg and webm), `output/qa-test-plan/models` and `output/qa-formal`.
    2. Run each skill's metrics writer with `QA_SKILLS_MAIN_ROOT=R`.
    3. Run `bash skills/harness-scorecard/scripts/run.sh collect --sources taskmetrics`.
    4. Run `run.sh serve --port <p>`. Restart the server after a collect, and reload the page.
- **Exact next action.** On a fresh branch from main, answer or confirm the open questions, then start Phase 7 with T28 (qa-wdio-author record builder) and T30 (qa-wdio-fix-jobs record builder) in parallel. Their file lists and acceptance criteria are in `todo-metrics.md`.

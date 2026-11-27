# Handoff: task metrics Phase 9 — done, waiting on owner review (2026-11-27)

Resume from this file. Read `docs/2026-11-26-pipeline-scope/todo-metrics.md` (Phase 9 and the final checkpoint) and
[t43-status-diff.md](../2026-11-26-pipeline-scope/evidence/metrics/t43-status-diff.md), then `git status` and `git log --oneline -20`.
Environment notes in the [phase 8 handoff](2026-11-27-phase8-metrics.md) still hold.

## State

- Branch `claude/task-metrics-phase9` (from main `d41c3fce5`), **not pushed, no PR**. T37–T43 are done and the final-checkpoint persona
  reviews are resolved. Only the owner review and the merge remain. Push or PR only when the owner asks.
- Tests: `npx vitest run skills/harness-scorecard lib/tests` gives 402 files, 4250 passed, 1 skipped. `skills/automation-review lib/task-metrics
  skills/defect-verify` gives 348 files, 4126 passed.
- Sandbox (records, stamps and a ledger copy, in the session scratchpad): cost equals T0 apart from BCIN-10750 (+6.3024). The review
  fixes left all 64 cost, time and token values unchanged.
- Playwright: `output/playwright/t43/`, `t43-decisions/` and `review-fixes/` in the worktree (gitignored); 0 console errors.

## Owner decisions taken (2026-11-27)

1. AI time is the step `ai_seconds` of records a share pays in full, otherwise unknown (TIME_COVERAGE). Wall time is shown separately (`wallMs`).
   Today only 3 records carry step AI time, so most AI time reads "not reported" until skills write traced records.
2. Cost per success divides by every success hit inside the filter.
3. tokens.per-success is summed from step tokens.
4. Cost by step shows the known sums with k/n record coverage.

## After the merge

- **The first collect on the primary checkout** retires the 81 usage rows (the `usage` family) and relinks about 316 run units
  (`facts.records`, `facts.declaredModel`). A second collect is a no-op (checked on the sandbox). Back up the ledger first, as in T36.

## Follow-ups (not blocking; refreshed 2026-11-27)

Small, independent items. None changes a number on the page. Each fits in a TDD slice of under an hour.

**Scorecard UI copy and dead code**
1. Run Cost panel header: `skills/harness-scorecard/ui/js/render/runCostPanel.js:14` prints "Session — ·" for every record run (records
   have no session id). Show the record's task type and skill instead, and drop the session part when `sessionId` is null.
2. `skills/harness-scorecard/scripts/lib/ui/costSteps.mjs:19` still returns `sessions: []` and `rateAsOf: null`. Drop both and their
   readers in `functionsApi` and the UI.
3. `skills/harness-scorecard/ui/js/render/cost.js:99` `sharedSessions` and `renderSharedSessions` (called from `ui/js/main.js:63`) read
   the old per-skill `shared.sessions` notes, which records never produce. Delete them, or move the coverage line to records.
4. The CSS classes `run-cost-recon` and `subrow` in `ui/styles/cost.css` and `ui/styles/function.css` no longer have a JS user. Delete them.
5. On Defect verify, a Playwright click on a run's Cost button timed out once (a scripted click worked). Check whether a sticky
   element covers the button (`ui/js/render/fnCostSteps.js` runs table), and capture desktop and mobile Playwright after fixing it.

**Scorecard structure**
6. Rename `collector/settle/usage.mjs` (it exports `linkRecords`) to `records.mjs`, with its test, and update `settle/index.mjs`.
7. `metrics/dims.mjs` gives no feature to automation-review or defect-verify records. An areview `tc_id` could map to a feature as TC ids
   do; defect-verify keys are defects, mapped through the verify and defect rows (as `ui/defectVerify.mjs` does).
8. `readers/formal/planRead.mjs` and `backfill/planRecords.mjs` duplicate the plan reader that `planFacts` used. Make one shared reader.

**Shared code**
9. `harnessVersionOf` is copied in the `metrics/writeIo.mjs` of qa-test-plan, qa-test-run, qa-wdio-author and qa-wdio-fix-jobs, and in
   defect-verify (`verify/taskMetrics.mjs`). Move it to `lib/task-metrics` and import it everywhere.

**Earlier UI gaps (T27a Playwright, still open)**
10. On mobile, the lower-bound cell of the feature table wraps. The 1008 px feature table scrolls inside its box with no hint. The
    Folders column lists only plan folders.

**Data, not code**
11. AI time stays mostly "not reported" until skills write stage-traced records (step `ai_seconds`). Only 3 records carry it today.
    Re-check coverage after the next plan, run and author runs.

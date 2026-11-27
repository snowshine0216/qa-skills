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

## Follow-ups (not blocking)

- The run Cost panel still reads "Session — ·" in its header for records.
- `costSteps` still returns `sessions: []` and `rateAsOf: null`; `cost.js` `sharedSessions` notes and the `run-cost-recon` / `subrow` CSS may be dead.
- `settle/usage.mjs` holds `linkRecords`; renaming it to `records.mjs` would read better.
- Records from automation-review and defect-verify have no feature in `dims.mjs`.
- On Defect verify, one Playwright click on a run's Cost button timed out and went through with a scripted click; check for an overlay.

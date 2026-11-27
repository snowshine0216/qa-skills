# Handoff: task metrics Phase 9 (T37–T42 done, T43 waits on the owner) — 2026-11-27

Resume from this file. Read it, then `docs/2026-11-26-pipeline-scope/todo-metrics.md` (Phase 9),
[t37-spend.md](../2026-11-26-pipeline-scope/evidence/metrics/t37-spend.md) and
[t43-status-diff.md](../2026-11-26-pipeline-scope/evidence/metrics/t43-status-diff.md), then `git status` and `git log --oneline -15`.
Environment notes in the [phase 8 handoff](2026-11-27-phase8-metrics.md) still hold.

## State

- Branch `claude/task-metrics-phase9` (from main `d41c3fce5`), not pushed, no PR.
- Commits: `4ae16b7e2` T37 · `c8d1df896` T38 · `ab92a8b50` T39 · `cb77f1f36` T40 (merged in `3752817c0`, `78187cd15`, `204156eed`) ·
  `d14a5ecc6` T41 · `85a1a5132` T42 · `4e94259ac` T43 evidence.
- `npx vitest run skills/harness-scorecard lib/tests`: 400 files, 4209 passed, 1 skipped. `skills/automation-review lib/task-metrics` and the
  backfill suite: 309 files, 3715 passed.
- **Do not collect on the primary checkout until this branch is merged.** The first collect after the merge retires the 81 usage rows
  (the `usage` family) and relinks about 316 run units. A sandbox run did exactly that, and a second collect was a no-op.

## Owner decisions (answered 2026-11-27: 1 agree with the recommendation, 2 agree, 3 agree, 4 yes)

1. **Time.** Records carry `elapsed_seconds`; backfilled attempts hold wall time, not the AI active time sessions reported, so
   `time.active-*` for plan, run, author and fixdirect rise (new-feature-test 276.1 M → 484.8 M ms). Options: (a) accept and relabel the
   time metrics as elapsed/wall time; (b) rewrite the 25 backfilled records' elapsed values to the reported active time (a second write
   into the primary `output/`, which needs approval); (c) read time from `steps[].ai_seconds` where it exists and show "not recorded"
   otherwise. Recommendation: (c) for AI time, with (a)'s label for the wall-time figure.
2. **Per-success rule.** The record path divides by every success hit inside the filter (as verify and areview already did): plan
   11.90 → 20.86, author 65.60 → 43.74, run 33.04 → 14.24. Accept?
3. **tokens.per-success** for plan, run and author is now TOKENS_NOT_REPORTED. Records carry `steps[].tokens`; restore it by
   summing step tokens? (Recommended.)
4. **Cost by step unknown rows:** a step row with one unknown-cost record reads "unknown" while Spend sums the known costs and shows
   coverage. Show the known sum with coverage instead?

## Next actions

- After the decisions: implement them (TDD), fix the stale UI copy listed in t43-status-diff.md ("sessions reported", the AI time
  caption, "· 0 sessions", the page footer), re-run the sandbox diff and Playwright, and tick T43.
- Final checkpoint: code-reviewer, security-auditor and test-engineer personas in parallel; resolve findings; owner review. Push or
  PR only when the owner asks.

## Follow-ups noted (not blocking)

- `settle/usage.mjs` now holds `linkRecords`; a rename to `records.mjs` would read better.
- `readers/usage/` holds only stamps, evidence and values; `metrics/sessionSplit|sessionParts|skillSessions|sessionSpend` stay only for
  the backfill reconciliation.
- Records from automation-review and defect-verify have no feature in `dims.mjs`.
- `fnSpend.js` still has dead `outsideRunWindows` / `sharedAcross` notes.

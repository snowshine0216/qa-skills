# Handoff: task metrics Phase 8, backfill dry run at Checkpoint G (2026-11-27)

Resume from this file. Read it, then `docs/2026-11-26-pipeline-scope/todo-metrics.md` and
[design-backfill.md](../2026-11-26-pipeline-scope/design-backfill.md), then `git status` and `git log --oneline -10`. Earlier handoffs
([phase 7](2026-11-27-phase7-metrics.md), [phases 0–6](2026-11-27-plan-run-metrics.md)) stay valid for environment notes and the sandbox recipe.

## State

- Branch `claude/task-metrics-phase8` from main `98bbc83bc`; not pushed, no PR.
- Commits: `0b2f3d320` T27a, `7b6e329a7` T27b, `ea9032770` T27c, `58fb6ffa3` T34, `6606d1ec0` T35, then the docs commit carrying this file.
- **Checkpoint G passed 2026-11-27:** the owner approved; the real backfill and the ledger collect are recorded in
  [t36-backfill-real.md](../2026-11-26-pipeline-scope/evidence/metrics/t36-backfill-real.md). Next: Phase 9 (T37). The section "After the owner approves" below is done.
- **Checkpoint G (was the owner gate).** The dry-run report is
  [t36-backfill-dry-run.md](../2026-11-26-pipeline-scope/evidence/metrics/t36-backfill-dry-run.md). No backfill record has been written to the
  primary checkout's `output/`.

## After the owner approves

1. Re-run the dry run first (the ledger may have moved): `node skills/harness-scorecard/scripts/backfill-task-metrics.mjs --t0 docs/2026-11-26-pipeline-scope/evidence/metrics/t0-status-before.json` from the worktree, no `QA_SKILLS_MAIN_ROOT`. Expect exit 0 and the same per-skill table; a new ledger session changes the numbers but must still reconcile with diff 0.
2. The real run: the same command with `--write`. Save the report to `evidence/metrics/t36-backfill-real.md`; then a second `--write` must write 0.
3. Validate: every `output/**/metrics/*.json` with `context.backfill_from` passes `validateTaskMetrics`.
4. Phase 9 (T37–T43): the 5 skills join `ADOPTED_SKILLS`; Spend and `cost.*` from records; then delete the log readers.

## Open points for the owner

- The decisions in the report (rest of session in no record; transcript fallback; usd-0 link attempts; last fix-jobs round only; no run record for verdictless batch runs; `harness_version: unknown`; synthetic plan r1; shared host folder; T0 warns).
- T27a: `pricedUsd` is a new field beside `totals`; sorting still treats a partly priced total as null; TLA+/PBT USD keep "not recorded".
- T27b: what counts as an open question (top-level list items; "None…" and `**Answered` excluded).
- T27c: `--fail`/`--skip` rounds carry no minutes (the shared CLI takes `--minutes` with `--close` only); qa-test-plan SKILL.md is now 0.2.1.

## Known gaps (unchanged from Phase 7 unless noted)

- New: the live plan_round record stops at the owner-review close, so usage after the last closed round is in no live record until the next round closes (seen on BCIN-10750, $0.09).
- New (UI, from the T27a Playwright pass): the feature table's lower-bound cell wraps on mobile; the 1008 px table scrolls inside its box with no hint; the Folders column lists only plan folders.
- `dims.mjs` has no feature lookup for task-metric rows; `planFacts.mjs` duplicates readPlan; `harnessVersionOf` is copied in three skills.

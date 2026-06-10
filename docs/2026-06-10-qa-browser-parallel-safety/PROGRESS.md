# PROGRESS — qa-browser-test Phase 1, Plan B (parallel-safety contracts)

Run dir: `docs/2026-06-10-qa-browser-parallel-safety/`
Mode: spec · Project type: non-web · PR shape: A · Items: 1

## Branch synthesis

- `main` is protected; no merge opt-in in the invocation → synthesized feature branch
  `autodev/qa-browser-parallel-safety-feature` off `main`. Design artifacts committed here.
- Item sub-branch `claude/qa-browser-parallel-safety-001` cut off the feature branch at impl time.

## Item table

| # | spec | grill | plan | branch | impl | drift | ship | verify | pr-review | fix | merge |
|---|------|-------|------|--------|------|-------|------|--------|-----------|-----|-------|
| 001 — parallel-safety contracts | ⏭️ user-provided | ⏭️ user-grilled | ✅ | ✅ | ✅ | ✅ | ✅ [PR #261](https://github.com/xuyin_mstr/qa-skills/pull/261) (review PASS-WITH-NITS) | ✅ | ✅ (rd2 PASS) | ✅ | ✅ squash `f38c5988` |

### Post-ship round 1 (2026-06-10)
- verify: **PASS** (231 tests + direct-exercise script — all acceptance criteria observed).
- pr-review (`/code-review` on PR #261): **FAIL** — 1 latent bug + 1 nit. Latent: re-keyed
  `findingsSync.markSynced`/`markPromoted` match `f.finding_id`, but agent-written findings lack a
  finding_id until the committer stamps it → `Set{undefined}.has(undefined)` true for every unstamped
  record → cross-contaminates `promoted_at`/`already_promoted`. Nit: `backfillFindingIds` is dead
  production code (spec's back-fill requirement was built but never wired). Routed to 001-fix.

### Post-ship round 2 (2026-06-10) — fix + re-review
- fix (commit `a2a86ee4`): wired `backfillFindingIds` into `syncFindings` + `finalizeRun` (stamps
  finding_id on unstamped records, atomic persist) + defensive null/undefined guards in
  `markSynced`/`markPromoted`. Resolves both the latent bug and the dead-code nit; satisfies spec §C2
  back-fill. 2 regression tests added.
- pr-review round 2 (`/code-review` on PR #261): **PASS** — round-1 finding resolved, 0 new findings,
  full suite 4854 tests pass.
- **Loop exit contract met:** drift PASS · verify PASS · review PASS-WITH-NITS · pr-review PASS. → merge gate.

Legend: ⬜ pending · ⏳ in progress · ✅ done · ⏭️ skipped (pre-completed) · ❌ failed/blocked

## Log

- 2026-06-10 — Intake: detected **spec** mode (N=1), **non-web** project type. Created run dir,
  feature branch, `.autodev-current`. Wrote MASTER-SPEC/PLAN/PROGRESS/SKIPPED + `items/001-spec.md`
  (synthesized from invocation scope + R4 §6.2/§6.3). Next: dispatch Opus `writing-plans`.

## Final status — RUN COMPLETE (2026-06-10)

- **Items merged:** 1 / 1 (item 001 — parallel-safety contracts). Squash `f38c5988` via PR #261 → feature branch.
- **Items SKIPPED / BLOCKED:** none.
- **Version:** 0.15.14.0 → **0.15.15.0** (feat → 3rd component, repo convention).
- **Phase 3:** workflow-completeness audit PASS (all verdict artifacts present, non-web XOR correct,
  grill absent-OK for spec mode); build/test sanity PASS (vitest **4854/4854**); doc-sync PASS
  (`doc-sync.md`); the 2 `tests/bash/eks-env-doctor.bats` failures are PRE-EXISTING (eks-env skill,
  confirmed on base, Plan B touches no eks files).
- **Notable mid-run findings (all resolved):**
  - Ship review (3 reviewers) FAILed with 9 findings — incl. the C4-keystone: stale-reclaim `maxAge`
    (60s) was shorter than the in-lock `runFindingsSync` ceiling (30 min) → a healthy committer's live
    lock could be stolen. All 9 fixed pre-push; re-review CLEAN.
  - `/code-review` FAILed with a latent bug: re-keyed matchers collapsed every `finding_id:undefined`
    record (agent-written findings have no id until the committer stamps it) → cross-contaminated
    promotion. Fixed by wiring the (previously dead) `backfillFindingIds` into `syncFindings`/`finalizeRun`
    + null-guards; re-review PASS.
- **Final PR (open, NOT merged):** [#262](https://github.com/xuyin_mstr/qa-skills/pull/262)
  feature → `main` (protected; left for the user to land). See `final-pr.md`.
- **Follow-up work (NOT this run):** Plan C (scheduler/sessions/preflight/live adapter, consumes Plan B's
  `closeAndVerifyGone` + `attempts/<gen>/` + lock), Plan D (eval harness); make `commitUnit` incremental
  before raising the lane cap (O(N²) note); optional qa-browser-test ADR for the lock invariant. All in `TODOS.md`.

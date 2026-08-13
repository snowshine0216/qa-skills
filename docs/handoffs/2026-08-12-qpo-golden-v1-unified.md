# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Rerun the existing three-ticket `golden-backtest-v1` campaign from one complete
`unified` frozen package per ticket, with three measured trials per ticket plus
one additional unscored canary. Keep the existing CLI lifecycle and make only
the minimum changes needed for ticket-agnostic configured capture.

## Stage status

- Parent campaign plan:
  `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Prior remediation plan:
  `docs/superpowers/plans/2026-08-12-qpo-forward-only-review-convergence.md`
- Current prevention plan:
  `docs/superpowers/plans/2026-08-13-qpo-causal-runtime-prevention.md`
- Last merged stage: **Remediation Stage 3 — Read-only plan-quality trial
  adapter for error analysis** (PR
  [#704](https://github.com/xuyin_mstr/qa-skills/pull/704))
- Closed as rejected: **Remediation Stage 4 — Resume the existing canary
  and prove refinement**
  - Decision recorded 2026-08-13:
    `CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt`
- Open, not closed: **Prevention Stage 1 — Digest-bound review-loop
  prevention** as PR
  [#706](https://github.com/xuyin_mstr/qa-skills/pull/706)
  (`f88fcc7a`), base `codex/qpo-golden-v1-unified-s3`. Eyeball E1/E2 are
  captured under `output/stage-done/qpo-golden-v1-unified-s3-r5/` but the
  stage is not closed until `/stage-done` merges #706 into `s3`.
- Next after that close: **Prevention Stage 2 — Sealed workspace, causal
  receipt, completed-resume re-verify**
  - Milestone: "Public `run`/`resume` can execute QPO only from the locked
    sealed generator workspace; a create-only receipt binds that workspace’s
    commit and tree digest before the first `run.sh` spawn; completed public
    resume acquires the attempt lease and re-verifies the durable binding
    (including that receipt) before `QPO_TRIAL_COMPLETE`; and no campaign
    command can pass the dirty checkout as `generatorRoot`."
- Parent-plan **Stage 4 — Nine measured trials and final report** remains
  unauthorized.
- Integration branch: `codex/qpo-golden-v1-unified-s3`
- Active checkout: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`

## Branch + PR

- Active branch: `codex/qpo-golden-v1-unified-s3-r5` at `f88fcc7a`
  (`fix(qpo): require digest-bound post-backedge review migration`). Tracks
  `origin/codex/qpo-golden-v1-unified-s3-r5`.
- Integration `origin/codex/qpo-golden-v1-unified-s3` is `15c42315` (rebased
  onto `origin/main` `d9bf31e6` / PR #705). Local `s3` matches that tip.
- Open PR: **[#706](https://github.com/xuyin_mstr/qa-skills/pull/706)** —
  `s3-r5` → `s3`. MERGEABLE. Two commits: reject dossier `6e282565` and
  Stage 1 `f88fcc7a`.
- Open PR to `main`: **none**. Do not create one. Do not retarget #706 to
  `main`.
- Closed integration PRs (targeted `s3`, not `main`): #700, #701, #702,
  #703, #704.

## Environment & paths

- Worktree: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root (primary checkout only):
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- Canary mutable state:
  `.../trials/BCVE-6124/unified/trial-1/attempt-1/`
- Recorded dossier:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`
- Stage 1 eyeball captures:
  `output/stage-done/qpo-golden-v1-unified-s3-r5/isolation.md`
  `output/stage-done/qpo-golden-v1-unified-s3-r5/retained-receipt.md`

This worktree still contains leftover BCIN-9016 / BCIN-9122 artifacts
(untracked knowledge, design/parity maps, tmp Jira dumps) and a modified
BCIN-8194 knowledge article. Those are **not** this workstream and must not
be committed. Uncommitted campaign-runtime files belong to Stage 2.

## Done (with evidence)

- [x] Parent Stages 1–2 and remediation Stages 1–3 merged into `s3` —
  PRs #700–#704.
- [x] Operator recorded
  `CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt` on 2026-08-13.
- [x] Prevention plan approved:
  `docs/superpowers/plans/2026-08-13-qpo-causal-runtime-prevention.md`
- [x] Worktree rebased onto `origin/main` `d9bf31e6` (18 commits). `VERSION`
  stays `0.16.45.0`.
- [x] Stage 1 isolated and committed as `f88fcc7a`. A4 passed (no BCIN
  leftovers). A1–A3 97 tests green; extra review-loop 287; pre-push 2551.
- [x] #706 opened against `s3`, not `main`.

## Remaining (ordered)

1. Close Stage 1 with `/stage-done` so #706 merges into `s3` after eyeball
   confirmation. Do not retarget or merge #706 to `main`.
2. Prevention Stage 2 on `s3-r6`: sealed workspace, create-only causal
   receipt, completed-resume lease re-verify. Keep the dirty campaign files
   on this worktree until that branch exists.
3. Do not resume attempt 1, create attempt 2, start semantic evaluation,
   or start any measured trial.
4. A replacement canary needs a later written plan. Recommended later
   identity: `BCVE-6124 / unified / trial 1 / attempt 3`. Attempt 2 stays
   reserved for BCVE measured trial 1. That later plan must re-pin
   `qpo_commit` and obtain a new `INPUT-LOCK-APPROVAL`.
5. Only after a later positive `CANARY-ACCEPTANCE` may anyone open
   `codex/qpo-golden-v1-unified-s4`.
6. Only after the campaign report exists should anyone open an
   integration-to-`main` PR and bump `VERSION` / `CHANGELOG.md`.

## Deviations

- Remediation Stage 4 expected no production code. The retained canary forced
  runtime-root, migration-readiness, repaired-draft discovery, Phase 5b
  lineage, execution-gate pass-through, and later provenance-hardening changes.
- The Stage 4 resume used a temporary dirty `repoRoot` override against the
  evolving worktree instead of the locked sealed workspace at `813ad29c`.
- The retained post-backedge migration receipt lacks the later-required
  digest-bound accepted-boundary trace prefix.
- `VERSION` / `CHANGELOG.md` were not bumped on integration-stage PRs.
- The 2026-08-13 rebase replayed the integration history onto PR #705.
  `origin/s3` was force-updated `6786cba3` → `15c42315` so #706 has a clean
  rebased base.

## Awaiting human confirmation

- Stage 1 eyeball E1 (isolation) and E2 (retained receipt still rejected)
  are captured but not yet confirmed via `/stage-done`.
- Merging #706 to `main` is **not** an open confirmation. It is refused by
  the prevention plan and by the stage-done topology.

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it to "repair" provenance.
- Do not create attempt 2 unless a later positive canary acceptance authorizes
  BCVE measured trial 1.
- Do not merge `s3`, `s3-r4`, or `s3-r5` to `main`. #706's base is `s3`.
  Changing that base to `main` would also land the entire rebased unified-lane
  + remediation stack, still missing Stage 2's causal runtime receipt.
- Production campaign writes always go to the primary checkout
  `output/plan-quality/golden-backtest-v1/`.
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers onto this branch.
- New spawn writers emit `dispatch`. Readers must use `dispatchOf`.
- Campaign-runtime prevention files are still dirty. They belong to Stage 2.

## Next command to run

```
# After reading E1/E2 under output/stage-done/qpo-golden-v1-unified-s3-r5/
# close Stage 1 into s3 (not main):
# /stage-done
```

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
- Just closed: **Prevention Stage 1 — Digest-bound review-loop prevention**
  (PR [#706](https://github.com/xuyin_mstr/qa-skills/pull/706), squashed into
  `codex/qpo-golden-v1-unified-s3` as `6afa5b3e`)
- Closed as rejected: **Remediation Stage 4 — Resume the existing canary
  and prove refinement**
  - Decision recorded 2026-08-13:
    `CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt`
- Next: **Prevention Stage 2 — Sealed workspace, causal receipt,
  completed-resume re-verify**
  - Milestone: "Public `run`/`resume` can execute QPO only from the locked
    sealed generator workspace; a create-only receipt binds that workspace’s
    commit and tree digest before the first `run.sh` spawn; completed public
    resume acquires the attempt lease and re-verifies the durable binding
    (including that receipt) before `QPO_TRIAL_COMPLETE`; and no campaign
    command can pass the dirty checkout as `generatorRoot`."
- Remaining after that: a later written replacement-canary plan (not
  authorized by the prevention plan). Parent-plan **Stage 4 — Nine measured
  trials and final report** remains unauthorized.
- Integration branch: `codex/qpo-golden-v1-unified-s3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Active branch: `codex/qpo-golden-v1-unified-s3` at `6afa5b3e`
  (`fix(qpo): require digest-bound post-backedge review migration (#706)`).
  Tracks `origin/codex/qpo-golden-v1-unified-s3`.
- Stage sub-branch `codex/qpo-golden-v1-unified-s3-r5` was deleted after
  the squash merge. Next stage branch is
  `codex/qpo-golden-v1-unified-s3-r6` (not created yet).
- Open PR to `main`: **none**. Do not create one. Do not retarget anything
  to `main`.
- Closed integration PRs (targeted `s3`, not `main`): #700, #701, #702,
  #703, #704, #706.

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
be committed. Uncommitted campaign-runtime files belong to Stage 2 and
should move onto `s3-r6` after that branch is created.

## Done (with evidence)

- [x] Parent Stages 1–2 and remediation Stages 1–3 merged into `s3` —
  PRs #700–#704.
- [x] Operator recorded
  `CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt` on 2026-08-13.
- [x] Prevention plan approved:
  `docs/superpowers/plans/2026-08-13-qpo-causal-runtime-prevention.md`
- [x] Prevention Stage 1 automated A1–A4 re-run on 2026-08-13 during
  `/stage-done`:
  - A1: `23 passed` (legacyBackedgeMigration / legacyBoundaryReplayPolicy /
    canaryReviewVerifier)
  - A2: `60 passed` (legacyPhase5bDispatch / maxAttemptsGuardrail /
    runPhase / draftDiscovery.reconciledRound)
  - A3: `14 passed` (wikiInjectionHook / refine.wikiInjection)
  - A4: `rg` exit 1 on cached names and on `s3...HEAD` (no BCIN / scratch /
    tmp Jira paths)
- [x] Prevention Stage 1 eyeball E1/E2 recaptured and confirmed:
  - E1 isolation: `output/stage-done/qpo-golden-v1-unified-s3-r5/isolation.md`
  - E2 retained receipt still rejected:
    `output/stage-done/qpo-golden-v1-unified-s3-r5/retained-receipt.md`
    Live attempt-1 receipt mtime 2026-08-12 19:52, no `trace_prefix`.
- [x] #706 squash-merged into `s3` as `6afa5b3e`. Worktree kept. `s3-r5`
  deleted. Nothing targeted or merged to `main`.

## Remaining (ordered)

1. Prevention Stage 2 on `s3-r6`: sealed workspace, create-only causal
   receipt, completed-resume lease re-verify. Create the branch from
   current `s3` (`6afa5b3e`) and move the dirty campaign-runtime files
   onto it. Leave BCIN leftovers unstaged.
2. Do not resume attempt 1, create attempt 2, start semantic evaluation,
   or start any measured trial.
3. A replacement canary needs a later written plan. Recommended later
   identity: `BCVE-6124 / unified / trial 1 / attempt 3`. Attempt 2 stays
   reserved for BCVE measured trial 1. That later plan must re-pin
   `qpo_commit` and obtain a new `INPUT-LOCK-APPROVAL`.
4. Only after a later positive `CANARY-ACCEPTANCE` may anyone open
   `codex/qpo-golden-v1-unified-s4`.
5. Only after the campaign report exists should anyone open an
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
  `origin/s3` was force-updated `6786cba3` → `15c42315` so #706 had a clean
  rebased base; #706 then landed as `6afa5b3e`.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it to "repair" provenance.
- Do not create attempt 2 unless a later positive canary acceptance authorizes
  BCVE measured trial 1.
- Do not merge `s3` or `s3-r6` to `main`. Stage PRs target `s3` only.
- Production campaign writes always go to the primary checkout
  `output/plan-quality/golden-backtest-v1/`.
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers onto this branch.
- New spawn writers emit `dispatch`. Readers must use `dispatchOf`.
- Campaign-runtime prevention files are still dirty on this worktree. They
  belong to Stage 2. Create `s3-r6` before staging them.
- The live attempt-1 migration receipt has no `trace_prefix`. Stage 1 made
  that a hard reject; do not rewrite the live receipt.

## Next command to run

```
git checkout -b codex/qpo-golden-v1-unified-s3-r6
```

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
- Just closed: **Prevention Stage 2 — Sealed workspace, causal receipt,
  completed-resume re-verify** (PR
  [#708](https://github.com/xuyin_mstr/qa-skills/pull/708), squashed into
  `codex/qpo-golden-v1-unified-s3` as `c7ba95e6`)
- Previously closed: **Prevention Stage 1 — Digest-bound review-loop
  prevention** (PR [#706](https://github.com/xuyin_mstr/qa-skills/pull/706),
  `6afa5b3e`)
- Closed as rejected: **Remediation Stage 4 — Resume the existing canary
  and prove refinement**
  - Decision recorded 2026-08-13:
    `CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt`
- Next: **not authorized by the prevention plan.** A later written
  replacement-canary plan is required before any new attempt. That later
  plan must, at minimum:
  1. Re-pin `qpo_commit` to a sealed commit that contains r5+r6 and record
     a new `INPUT-LOCK-APPROVAL`.
  2. Retarget `campaign.json` `canaries[]` to
     `BCVE-6124 / unified / trial 1 / attempt 3`.
  3. Amend `verify-canary-only.mjs` so rejected `1/1` may remain as a
     historical terminal attempt and is not treated as measured.
  4. Leave attempt 2 unused until a later *positive* `CANARY-ACCEPTANCE`.
  5. Run the new canary only from the sealed workspace named in the
     Stage 2 receipt. No dirty `repoRoot`.
- Remaining after that: parent-plan **Stage 4 — Nine measured trials and
  final report** stays unauthorized until a later positive
  `CANARY-ACCEPTANCE`.
- Integration branch: `codex/qpo-golden-v1-unified-s3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Active branch: `codex/qpo-golden-v1-unified-s3` at `c7ba95e6`
  (`fix(qpo): bind sealed workspace execution with create-only receipt
  (#708)`). Tracks `origin/codex/qpo-golden-v1-unified-s3`.
- Stage sub-branch `codex/qpo-golden-v1-unified-s3-r6` was deleted after
  the squash merge.
- Open PR to `main`: **none**. Do not create one. The prevention plan
  forbids an integration-to-`main` PR until a later campaign report
  exists.
- Closed integration PRs (targeted `s3`, not `main`): #700, #701, #702,
  #703, #704, #706, #708.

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
- Stage 2 eyeball captures:
  `output/stage-done/qpo-golden-v1-unified-s3-r6/isolation.md`
  `output/stage-done/qpo-golden-v1-unified-s3-r6/causal-receipt.md`

This worktree still contains leftover BCIN-9016 / BCIN-9122 artifacts
(untracked knowledge, design/parity maps, tmp Jira dumps) and a modified
BCIN-8194 knowledge article. Those are **not** this workstream and must not
be committed.

## Done (with evidence)

- [x] Parent Stages 1–2 and remediation Stages 1–3 merged into `s3` —
  PRs #700–#704.
- [x] Prevention Stage 1 merged as #706 / `6afa5b3e`.
- [x] Prevention Stage 2 automated A1–A4 re-run on 2026-08-13 during
  `/stage-done`:
  - A1: `67 passed` (productionQpoRuntime / qpoInvocation)
  - A2: `9 passed` (workspaceExecutionReceipt)
  - A3: `63 passed` (productionQpoBinding / campaignCli)
  - A4: `rg` exit 1 on cached names and on `s3...HEAD` (no BCIN / scratch /
    tmp Jira paths)
- [x] Prevention Stage 2 eyeball E1/E2 captured and confirmed:
  - E1 isolation: `output/stage-done/qpo-golden-v1-unified-s3-r6/isolation.md`
  - E2 create-only receipt / attempt 1 untouched:
    `output/stage-done/qpo-golden-v1-unified-s3-r6/causal-receipt.md`
    Live attempt-1 has no `workspace-execution-receipt.json`; migration
    receipt mtime remains 2026-08-12 19:52.
- [x] #708 squash-merged into `s3` as `c7ba95e6`. Worktree kept. `s3-r6`
  deleted. Nothing targeted or merged to `main`.

## Remaining (ordered)

1. Write a **new** replacement-canary plan. Do not start a canary from
   this handoff. Recommended identity:
   `BCVE-6124 / unified / trial 1 / attempt 3`. Attempt 2 stays reserved
   for BCVE measured trial 1. Re-pin `qpo_commit` to a sealed commit that
   contains r5+r6 and obtain a new `INPUT-LOCK-APPROVAL`.
2. Do not resume attempt 1, create attempt 2, start semantic evaluation,
   or start any measured trial.
3. Only after a later positive `CANARY-ACCEPTANCE` may anyone open
   `codex/qpo-golden-v1-unified-s4`.
4. Only after the campaign report exists should anyone open an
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
- Stage 2 tree digest hashes workspace file bytes (`.git` excluded) rather
  than `HEAD^{tree}`, and inspect ignores untracked files so the knowledge
  mount stays legal. A8 recovery fixtures use `git clone --shared` plus
  sparse-checkout instead of `git worktree add` on the live repo.
- `/stage-done` Case B would open an integration-to-`main` PR after the last
  prevention stage. That was refused: the prevention plan and this
  workstream forbid a `main` PR until a later trusted campaign report.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it to "repair" provenance.
- Do not create attempt 2 unless a later positive canary acceptance authorizes
  BCVE measured trial 1.
- Do not merge `s3` to `main`.
- Production campaign writes always go to the primary checkout
  `output/plan-quality/golden-backtest-v1/`.
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers onto this branch.
- New spawn writers emit `dispatch`. Readers must use `dispatchOf`.
- The live attempt-1 migration receipt has no `trace_prefix`. Do not rewrite
  the live receipt.
- Future public `run`/`resume` must execute only from the sealed workspace
  named in the Stage 2 receipt. No dirty `repoRoot`.

## Next command to run

```
# Prevention plan is closed. Next authorized artifact is a NEW written
# replacement-canary plan, not a canary run and not a PR to main.
# Read docs/superpowers/plans/2026-08-13-qpo-causal-runtime-prevention.md
# §Follow-on plan, then write the new plan when the operator asks.
```

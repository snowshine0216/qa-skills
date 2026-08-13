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
- Last merged stage: **Prevention Stage 1 — Digest-bound review-loop
  prevention** (PR [#706](https://github.com/xuyin_mstr/qa-skills/pull/706),
  squashed into `codex/qpo-golden-v1-unified-s3` as `6afa5b3e`; handoff
  commit `50d2baef`)
- Closed as rejected: **Remediation Stage 4 — Resume the existing canary
  and prove refinement**
  - Decision recorded 2026-08-13:
    `CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt`
- Implemented, not closed: **Prevention Stage 2 — Sealed workspace, causal
  receipt, completed-resume re-verify** on
  `codex/qpo-golden-v1-unified-s3-r6`. Close with `/stage-done` after the
  stage PR exists and eyeballs E1/E2 are confirmed. Do not merge that PR
  to `main`.
  - Milestone: "Public `run`/`resume` can execute QPO only from the locked
    sealed generator workspace; a create-only receipt binds that workspace’s
    commit and tree digest before the first `run.sh` spawn; completed public
    resume acquires the attempt lease and re-verifies the durable binding
    (including that receipt) before `QPO_TRIAL_COMPLETE`; and no campaign
    command can pass the dirty checkout as `generatorRoot`."
- Remaining after that close: a later written replacement-canary plan (not
  authorized). Parent-plan **Stage 4 — Nine measured trials and final
  report** remains unauthorized.
- Integration branch: `codex/qpo-golden-v1-unified-s3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Active branch: `codex/qpo-golden-v1-unified-s3-r6` (created from `s3`
  `50d2baef`). Stage 2 implementation is on this branch.
- Integration `origin/codex/qpo-golden-v1-unified-s3` is `50d2baef`.
- Open PR to `s3`: **[#708](https://github.com/xuyin_mstr/qa-skills/pull/708)**
  (`s3-r6` → `s3`). Do not retarget to `main`.
- Open PR to `main`: **none**. Do not create one.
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
be committed.

## Done (with evidence)

- [x] Parent Stages 1–2 and remediation Stages 1–3 merged into `s3` —
  PRs #700–#704.
- [x] Prevention Stage 1 merged as #706 / `6afa5b3e`.
- [x] Prevention Stage 2 implemented on `s3-r6`:
  - `orchestratorRoot` override deleted; `sealedGeneratorRoot` hard-fails
    a dirty checkout or any injectable override
  - create-only receipt at
    `qpo/workspace-execution-receipt.json` before first `run.sh` spawn
  - durable binding requires `workspace_execution` coordinate
  - completed public resume still acquires the lease and calls
    `verifyBinding` before `QPO_TRIAL_COMPLETE`
- [x] Independent verification this session: 10 files, **240 passed**
  (A1–A3 suites plus `campaignProductionSafety.test.mjs` 18/18).

## Remaining (ordered)

1. Close Stage 2 with `/stage-done` so #708 merges into `s3` after
   eyeball E1/E2. Do not retarget or merge #708 to `main`.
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
- Stage 2 tree digest hashes workspace file bytes (`.git` excluded) rather
  than `HEAD^{tree}`, and inspect ignores untracked files so the knowledge
  mount stays legal. A8 recovery fixtures use `git clone --shared` plus
  sparse-checkout instead of `git worktree add` on the live repo.

## Awaiting human confirmation

- Stage 2 eyeball E1 (isolation) and E2 (create-only receipt; attempt 1
  untouched) are not yet captured for `/stage-done`.

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it to "repair" provenance.
- Do not create attempt 2 unless a later positive canary acceptance authorizes
  BCVE measured trial 1.
- Do not merge `s3` or `s3-r6` to `main`. Stage PRs target `s3` only.
- Production campaign writes always go to the primary checkout
  `output/plan-quality/golden-backtest-v1/`.
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers onto this branch.
- New spawn writers emit `dispatch`. Readers must use `dispatchOf`.
- The live attempt-1 migration receipt has no `trace_prefix`. Do not rewrite
  the live receipt.
- A8 production-safety workspaces must be git checkouts at `lane.qpo_commit`.
  Do not register them as worktrees on the live repo.

## Next command to run

```
# After reading E1/E2 (isolation + create-only receipt / attempt 1 untouched):
# /stage-done
```

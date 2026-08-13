# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Start parent-plan Stage 4: nine measured unified trials (exact-before-semantic
evaluation) plus a digest-bound campaign report. The replacement canary is
operator-accepted and stays unscored.

## Stage status

- Parent campaign plan:
  `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Replacement-canary plan:
  `docs/superpowers/plans/2026-08-13-qpo-golden-v1-replacement-canary.md`
- Operator accept recorded 2026-08-14:
  `CANARY-ACCEPTANCE: ACCEPT — BCVE-6124 / unified / trial 1 / attempt 3`
- `/stage-done` for replacement-canary Stage 2 **did not close**. A2’s live
  workspace `git` tail failed because the sealed worktree was disposed after
  `QPO_TRIAL_COMPLETE`. No merge to `s3`. No PR opened.
- Next: parent-plan **Stage 4 — Nine measured trials and final report**
  - Milestone (verbatim): "After human `CANARY-ACCEPTANCE`, three measured
    unified trials for each v1 ticket complete exact-before-semantic
    evaluation and produce one digest-bound campaign report with no two-lane
    metrics and no canary row in score denominators."
- Integration branch: `codex/qpo-golden-v1-unified-s3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Current branch: `codex/qpo-golden-v1-unified-s3-r8` at `1b64aaa1`
  (`fix(qpo): record canary accept and reuse sealed workspace receipts`).
- Open PR to `s3`: **none**.
- Open PR to `main`: **none**. Do not create one from Stage 4 start.
- Closed integration PRs: #700, #701, #702, #703, #704, #706, #708, #709.

Before creating `codex/qpo-golden-v1-unified-s4`, land `s3-r8` on `s3` (or
branch `s4` from `1b64aaa1`). That commit has the receipt-reuse / knowledge
inspect / EISDIR / fresh-frozen-start fixes Stage 4 will need.

## Environment & paths

- Worktree: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- Rejected historical canary:
  `.../trials/BCVE-6124/unified/trial-1/attempt-1/`
- Accepted unscored canary:
  `.../trials/BCVE-6124/unified/trial-1/attempt-3/`
- Sealed attempt-3 workspace: **disposed**. Receipt remains at
  `.../attempt-3/qpo/workspace-execution-receipt.json`
- Parent receipt / gates for new runs live under `.../verification/`

## Approval coordinates

| Coordinate | Value |
| --- | --- |
| Stage 1 merge | `34cd0a4cb5a2fb68d6c7984550cd3983608ac0f5` |
| Generator pin `qpo_commit` | `c7ba95e616c3045425c3b4adcbadafedf85288f7` |
| Lock digest | `488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425` |
| Corpus-tree digest | `50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a` |
| Accepted canary | `BCVE-6124 / unified / trial 1 / attempt 3` |
| Historical rejected canary | `BCVE-6124 / unified / trial 1 / attempt 1` |
| Workspace receipt tree_digest | `24bcdecfe3896c4da2599bdbffb43a14cee01e73f6e73bf69d6d16c72c2daf89` |

## Done (with evidence)

- [x] Canary `QPO_TRIAL_COMPLETE` — this `/stage-done` turn re-ran `resume`
  and printed `QPO_TRIAL_COMPLETE` (exit 0).
- [x] A3 `EXACT_VALID` (this turn). No semantic archive created.
- [x] A4 `TRIAL_VALID` (this turn).
- [x] A5 `REPORT_READY` (this turn); sole ledger row attempt 3
  `unscored_canary`; denominator 0; digest
  `c370a5d77bf2b64df1377ebec491c918cb3d0b69ab31ee45a9dc156edd9509d5`.
- [x] A6 `CANARY_ONLY_VALID` (this turn); attempt-1 exists; attempt-2 absent.
- [x] A7 `PLAN_QUALITY_TRIAL_VALID` (this turn); one synthetic row
  `pq-golden-backtest-v1--BCVE-6124--unified--t1--a3`.
- [x] `CANARY-ACCEPTANCE: ACCEPT` recorded in
  `review/canary-acceptance.md` and `review/README.md`.
- [ ] A2 full plan command — **failed this `/stage-done` turn**. `jq` on the
  receipt exited 0; `git -C <workspace_path> rev-parse HEAD` and
  `status --porcelain --untracked-files=no` exited 128 because the workspace
  directory no longer exists.

## Remaining (ordered)

1. Decide how to treat A2’s live git tail (workspace disposed after
   complete). Do not recreate a fake live tree and call it the execution
   workspace. Either waive that tail as operator override, or amend the
   Stage 2 A2 criterion to the surviving receipt bytes.
2. Land `s3-r8` (`1b64aaa1`) on `s3`. `/stage-done` did not merge.
3. Create `codex/qpo-golden-v1-unified-s4` from that `s3` HEAD.
4. Run nine measured trials: BCVE-6124 / BCFR-4963 / BCED-5432, three each.
   BCVE trial 1 uses **attempt 2**. Other tickets use attempt 1.
   Evaluate **exact-before-semantic**. Do not score attempt 3. Do not resume
   attempt 1.
5. Do not open a PR to `main` until the operator asks after Stage 4.

## Deviations

- `/stage-done` stopped at the A2 live-workspace git tail. Receipt A2 still
  binds pin/path/`no_replace`.
- Inspect ignores `knowledge/` porcelain; hash skips `EISDIR`; resume starts
  QPO fresh until frozen bind; existing matching workspace receipt is reused.
- Named Grok `qa-*` types were listed but rejected; dispatch used
  `general-purpose` with the role contract.

## Awaiting human confirmation

- A2 live `git -C <workspace>` tail failed (workspace disposed). `/stage-done`
  did not merge. Waive that tail, or change the A2 criterion, then re-run
  `/stage-done` if you still want `s3-r8` merged via that gate.
- Stage 2 eyeball E1–E3 were not captured this turn because the automated
  gate stopped first.

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it.
- Attempt 2 is reserved for BCVE measured trial 1.
- Attempt 3 is the accepted unscored canary. Do not semantically score it.
- Public `run`/`resume` must use the sealed workspace named in the
  workspace-execution receipt. No dirty `repoRoot`.
- After `QPO_TRIAL_COMPLETE`, `disposeBoundWorkspace` deletes the sealed
  worktree. Later `git -C <workspace_path>` will fail. The receipt remains.
- Phase 7 may dirty tracked `parity-map/<KEY>.json`; restore it before the
  next inspect if that file is not supposed to persist.
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers still sitting
  unstaged on this worktree.
- `spawn_manifest` pauses do not need a new operator-decision. Other pauses
  do.
- Grok `spawn_subagent` rejects named `qa-*` types even though they appear
  in the available list. Use `general-purpose` + role contract + verbatim
  task; write the parent-attested receipt first.

## Next command to run

```
# New session — parent Stage 4 from a branch that contains 1b64aaa1.
# First land s3-r8 on s3 (manual merge or a later /stage-done after A2 waiver).
# Then:

git -C /Users/xuyin/.codex/worktrees/cb9c/qa-skills fetch
git -C /Users/xuyin/.codex/worktrees/cb9c/qa-skills checkout -b codex/qpo-golden-v1-unified-s4 \
  $(git -C /Users/xuyin/.codex/worktrees/cb9c/qa-skills rev-parse --verify 1b64aaa1)

# First measured trial: BCVE-6124 / unified / trial 1 / attempt 2
# Evaluate exact-before-semantic. Do not resume attempt 1. Do not score attempt 3.
```

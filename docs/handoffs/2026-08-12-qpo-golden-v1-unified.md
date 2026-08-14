# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Run parent-plan Stage 4: nine measured unified trials (exact-before-semantic
evaluation) plus a digest-bound campaign report. The replacement canary is
operator-accepted, landed on `s3`, and stays unscored.

## Stage status

- Parent campaign plan:
  `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Replacement-canary plan:
  `docs/superpowers/plans/2026-08-13-qpo-golden-v1-replacement-canary.md`
- Operator accept recorded 2026-08-14:
  `CANARY-ACCEPTANCE: ACCEPT — BCVE-6124 / unified / trial 1 / attempt 3`
- In progress: parent-plan **Stage 4 — Nine measured trials and final report**
  - Milestone (verbatim): "After human `CANARY-ACCEPTANCE`, three measured
    unified trials for each v1 ticket complete exact-before-semantic
    evaluation and produce one digest-bound campaign report with no two-lane
    metrics and no canary row in score denominators."
- Five measured trials are complete: BCVE-6124 trials 1–3 and BCFR-4963
  trials 1–2 each reached `QPO_TRIAL_COMPLETE`, `EXACT_VALID`,
  `EVALUATION_COMPLETE`, `TRIAL_VALID`. Four measured trials remain
  (BCFR-4963 trial 3 and BCED-5432 trials 1–3).
- BCFR-4963 trial 3 / attempt 1 has started. Public `run` created the
  sealed workspace and paused on the Phase 2.5 spine `SPAWN_MANIFEST`.
  First operator decision is not yet written.
- Remaining after Stage 4: none in the parent plan. The final
  integration→`main` PR is opened, never merged, and only after the operator
  asks.
- Integration branch: `codex/qpo-golden-v1-unified-s3`
- Stage branch: `codex/qpo-golden-v1-unified-s4` (this worktree)

## Branch + PR

- Current branch: `codex/qpo-golden-v1-unified-s4` at `65835cda`
  (`docs: handoff after s3-r8 squash-merged to s3`).
- Open PR to `s3`: **none**.
- Open PR to `main`: **none**. Do not create one from Stage 4.
- Closed integration PRs: #700, #701, #702, #703, #704, #706, #708, #709,
  #711.

## Environment & paths

- Worktree: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root:
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- Attempt-2 execution gates (reused for later trials):
  `.../verification/attempt-2-execution-gate-assignments.json`
- BCFR trial-2 parent receipt:
  `.../verification/BCFR-4963-t2-a1-parent-receipt.json`
- BCFR trial-2 QPO run (terminal):
  `.../trials/BCFR-4963/unified/trial-2/attempt-1/qpo`
- BCFR trial-2 evaluations:
  `.../evaluations/BCFR-4963/unified/trial-2/attempt-1/`
- BCFR trial-3 parent receipt:
  `.../verification/BCFR-4963-t3-a1-parent-receipt.json`
- BCFR trial-3 QPO run (paused at Phase 2.5 spine):
  `.../trials/BCFR-4963/unified/trial-3/attempt-1/qpo`
- BCFR trial-3 first spawn:
  `.../trials/BCFR-4963/unified/trial-3/attempt-1/qpo/.orch-phase2_5-spine-BCFR-4963-manifest.json`
- Sealed workspaces: **disposed** after each `QPO_TRIAL_COMPLETE`.
  Trial 3 workspace is live until that trial completes.

## Approval coordinates

| Coordinate | Value |
| --- | --- |
| Stage 1 merge | `34cd0a4cb5a2fb68d6c7984550cd3983608ac0f5` |
| Replacement-canary Stage 2 merge | `6b1fecd75283ee10f9b7e48c6f4fe74f642c399f` (PR #711) |
| s3 HEAD used for s4 | `65835cda5c7db73f1cfe2008094778f86ca0abc7` |
| Generator pin `qpo_commit` | `c7ba95e616c3045425c3b4adcbadafedf85288f7` |
| Lock digest | `488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425` |
| Corpus-tree digest | `50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a` |
| Accepted canary | `BCVE-6124 / unified / trial 1 / attempt 3` (unscored) |
| Historical rejected canary | `BCVE-6124 / unified / trial 1 / attempt 1` |
| Measured trial 1 | `BCVE-6124 / unified / trial 1 / attempt 2` |
| Measured trial 2 | `BCVE-6124 / unified / trial 2 / attempt 1` |
| Measured trial 3 | `BCVE-6124 / unified / trial 3 / attempt 1` |
| Measured trial 4 | `BCFR-4963 / unified / trial 1 / attempt 1` |
| Measured trial 5 | `BCFR-4963 / unified / trial 2 / attempt 1` |
| BCFR t2 parent receipt sha256 | `4c54fd70ef91c005d5f0b61ec25af1ad6227e7a2f7be1a1a7d9994a1b0944315` |
| BCFR t2 workspace receipt tree_digest | `5487435c597b6debac77cc374ad3634ef05ba7b22e3d0220c3e851a6d7cc65f5` |
| BCFR t2 binding digest | `72068928b7c7bb54b14a448dbe2191ac706fb2de2b2eee0c47f80b4b25dcfaa7` |
| BCFR t2 exact digest | `806cf417569a68718f2fa5b074d29a7b0053c2a53e2d3496050b34a2ccaf9c5c` |
| BCFR t2 semantic receipts digest | `e9d1561c3311eebd959bcde7b78cb6ae3d1052033f18918f9154320e859acf1a` |
| BCFR t2 reconciliation digest | `7c86253ce7731de455fae15797a9ad526fbcbfe705f29716259bd214d3458d9e` |
| BCFR t3 parent receipt sha256 | `07aad6199fd9c052dddd4947f5b83fd5e1fe33b50884f11ab41aa0ee0b22d44e` |
| BCFR t3 first pause event | `qpo_paused-BCFR-4963-unified-3-1-1786699053711` |

## Done (with evidence)

- [x] Created `codex/qpo-golden-v1-unified-s4` from
  `origin/codex/qpo-golden-v1-unified-s3` (`65835cda`).
- [x] BCVE-6124 trials 1–3 and BCFR-4963 trial 1 completed
  exact-before-semantic evaluation (`TRIAL_VALID`).
- [x] Public `run`/`resume` of BCFR-4963 trial 2 attempt 1 reached
  `QPO_TRIAL_COMPLETE`. Final task: `overall_status=completed`,
  `current_phase=phase_7_finalization`, `phase5a_round=2`,
  `phase5b_round=1`, `phase6_round=1`. Bound workspace disposed;
  receipt remains.
- [x] BCFR trial 2 exact-before-semantic: `evaluate --exact-only` printed
  `EXACT_VALID`; then full `evaluate` printed `EVALUATION_PAUSED`, four
  semantic judges wrote inbox `result.json`, then `evaluate` printed
  `EVALUATION_COMPLETE`. Reconciliation `status: valid`. `verify` printed
  `TRIAL_VALID`.
- [x] Attempt 3 still has exact-only receipts only. No attempt-3
  semantic inbox or semantic archive. Attempt 1 was not resumed.
- [x] No PR to `main`.
- [x] Public `run` of BCFR-4963 trial 3 attempt 1 created the sealed
  workspace and paused on Phase 2.5 spine `SPAWN_MANIFEST`.

BCFR trial-2 reconciliation (visible, not a campaign report):

| Disposition | Count |
| --- | --- |
| covered_exact | 44 |
| covered_semantic | 35 |
| missing | 98 |
| needs_human_review | 1 |
| eligible denominator | 177 |
| covered (exact+semantic) | 79 |

## Remaining (ordered)

1. Finish BCFR-4963 unified trial 3 / attempt 1: dispatch the pending
   Phase 2.5 spine spawn, write the first operator decision, then public
   `resume` to `QPO_TRIAL_COMPLETE`, then exact-before-semantic evaluate.
2. Run BCED-5432 unified trials 1–3 / attempt 1. BCED-5432 is Workstation
   parity-port / capability required.
3. Campaign `verify` / `report` after all nine measured rows exist.
4. Do not open a PR to `main` until the operator asks after Stage 4.

## Deviations

- Named Grok `qa-*` types remain listed but rejected. Dispatch uses
  `general-purpose` with the role contract plus the verbatim task.
  Receipts still attest the intended `agent_type`.
- First spawn-manifest pause of a new attempt has no `receipt_digest`, so
  the spawn-only resume shortcut does not fire until one operator decision
  authorizes that first pause. Later spawn pauses inherit the digest.
- BCFR-4963 trial 2 Phase 5a r1 returned for a duplicate pair plus missing
  `msDynamicUCAffectedViews`. The r1 refactor merged the release-title
  pair; post-validation halted `refactor-repair-required` because the
  Coverage Preservation Audit still claimed the dropped title preserved.
  Repair a1 restored `Release 26.08 keeps current-page-only evaluation`
  and kept the token assertion. r1 repair then printed `PHASE_5A_COMPLETE`
  without a certificate (review delta still said `return phase5a`). Phase
  5b halted `HALT_PHASE5_FOUNDATION_DRIFT`. r2 accept copied the repair
  draft, treat the remaining overlap pair as advisory, and wrote
  `foundational_readiness_BCFR-4963.json` `status: ready`. 5b r1 accepted
  with no rewrite.
- BCFR-4963 trial 2 Phase 6 r1 failed risk-traceability for missing
  transition phrases (RISK-9/11/15/17/18 P1 and RISK-22 P2). Official r2
  rewrite inserted the ledger transition strings verbatim and passed.
- BCFR-4963 trial 2 Phase 7 dirtied sealed-workspace
  `parity-map/BCFR-4963.json`. Resume halted
  `WORKSPACE_EXECUTION: workspace is dirty`. Restore that shard to
  workspace HEAD, write a new operator decision, then resume. Knowledge
  porcelain is ignored by the dirty check (`--untracked-files=no` plus
  knowledge-path filter).
- Semantic judges for trial 2: golden 40/118 covered on both runs;
  defects 5/11 then 6/11. Re-run `evaluate`, not `resume`.

## Awaiting human confirmation

- none for completing BCVE-6124 trials 1–3 and BCFR-4963 trials 1–2.
  Campaign report wait until all nine measured trials exist.

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it.
- Attempt 2 is the completed BCVE measured trial 1.
- Attempt 3 is the accepted unscored canary. Do not semantically score it.
- Public `run`/`resume` must use the sealed workspace named in the
  workspace-execution receipt. No dirty `repoRoot`.
- After `QPO_TRIAL_COMPLETE`, `disposeBoundWorkspace` deletes the sealed
  worktree. Later `git -C <workspace_path>` will fail. The receipt remains.
- Phase 7 dirties tracked `parity-map/<KEY>.json` in the sealed workspace;
  restore it to HEAD before the next `resume` or inspect. Inspect ignores
  `knowledge/` porcelain. The dirty check uses
  `git status --porcelain --untracked-files=no`.
- Archived 5a review outputs need `.rejected-*.dispatch-receipt.json`
  siblings or terminal child-receipt validation fails.
- Refactor dispatch receipts must use the manifest `label` as `agent_id`
  (usually `phase5a-refactor`, not `phase5a-refactor-rN`).
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers still sitting
  unstaged on this worktree.
- `spawn_manifest` pauses do not need a new operator-decision **after**
  the first authorized digest exists. Other pauses (validation-failed,
  dirty workspace, foundation-drift) do.
- `EVALUATION_PAUSED` is finished with the same `evaluate` command, never
  `resume`.
- Live `run`/`resume` still require `--parent-receipt` and the same
  `--execution-gate-assignments-file`.
- BCED-5432 is Workstation parity-port / capability required. BCFR-4963
  is net-new / not-applicable like BCVE.
- Grok semantic judges write inbox `result.json` with
  `{role, verdicts:{id: covered|missing}}` covering every exact-row ID
  for that judge. Then re-run `evaluate`, not `resume`.
- A 5a Coverage Preservation Audit row that says `preserved` forbids
  merging that title even when the reviewer asked for a merge. Restore
  the title on repair; accept the leftover pair as advisory on the next
  review round.

## Next command to run

```
# BCFR-4963 / unified / trial 3 / attempt 1 is already running.
# First pause: Phase 2.5 spine spawn. No receipt_digest yet.
# 1. Dispatch the spine child (named Grok qa-* types are listed but
#    rejected — use general-purpose + role contract + verbatim task).
#    Write the grok dispatch receipt first.
#    Manifest:
#    .../trials/BCFR-4963/unified/trial-3/attempt-1/qpo/.orch-phase2_5-spine-BCFR-4963-manifest.json
# 2. Write the first operator decision for
#    halted_event_id=qpo_paused-BCFR-4963-unified-3-1-1786699053711
#    under .../qpo/operator-decisions/.
# 3. Resume with --operator-decision-receipt. Later spawn_manifest
#    pauses do not need a new decision.
# Do not resume BCVE trial 1 attempt 1. Do not score BCVE trial 1
# attempt 3. BCED-5432 is later and is Workstation parity-port /
# capability required.

npm run eval:plan-quality -- resume \
  --campaign golden-backtest-v1 \
  --case BCFR-4963 --lane unified --trial 3 --attempt 1 \
  --parent-receipt /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/BCFR-4963-t3-a1-parent-receipt.json \
  --execution-gate-assignments-file /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/attempt-2-execution-gate-assignments.json \
  --operator-decision-receipt /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCFR-4963/unified/trial-3/attempt-1/qpo/operator-decisions/qpo_paused-BCFR-4963-unified-3-1-1786699053711.json
```

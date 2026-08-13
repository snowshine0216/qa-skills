# Handoff — QPO golden-backtest-v1 unified lane

## Goal

Rerun the existing three-ticket `golden-backtest-v1` campaign from one complete
`unified` frozen package per ticket, with three measured trials per ticket plus
one additional unscored canary. Keep the existing CLI lifecycle and make only
the minimum changes needed for ticket-agnostic configured capture.

## Stage status

- Parent campaign plan:
  `docs/superpowers/plans/2026-08-11-qpo-golden-v1-unified-lane.md`
- Current replacement-canary plan:
  `docs/superpowers/plans/2026-08-13-qpo-golden-v1-replacement-canary.md`
- Plan approval received 2026-08-13:
  `PLAN-APPROVAL: golden-backtest-v1 replacement canary / BCVE-6124 / unified / trial 1 / attempt 3`
- Just implemented (not yet merged): **Replacement-canary Stage 1 — Re-pin
  lock, retarget canary, allow historical 1/1** on
  `codex/qpo-golden-v1-unified-s3-r7` as `3c66c03a245c990018708313b693fd7de5acc4f8`
- Next: land Stage 1 on `s3` if not already merged, then **stop for
  `INPUT-LOCK-APPROVAL`**. Do not start Stage 2, do not run a canary, do not
  create attempt 2, do not open `s4`, do not open a PR to `main`.
- Remaining after that: replacement-canary Stage 2 (sealed-workspace attempt 3)
  is blocked on `INPUT-LOCK-APPROVAL`. Parent-plan Stage 4 stays unauthorized
  until a later positive `CANARY-ACCEPTANCE`.
- Integration branch: `codex/qpo-golden-v1-unified-s3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`)

## Branch + PR

- Active branch: `codex/qpo-golden-v1-unified-s3-r7` (from `s3` `3ebf3aae`).
- Open PR to `main`: **none**. Do not create one.
- Closed integration PRs (targeted `s3`, not `main`): #700, #701, #702,
  #703, #704, #706, #708.

## Environment & paths

- Worktree: `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`
- Durable mutable campaign root (primary checkout only):
  `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Tracked campaign root:
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/`
- Rejected canary (historical, terminal):
  `.../trials/BCVE-6124/unified/trial-1/attempt-1/`
- Planned replacement canary (do not create until Stage 2):
  `.../trials/BCVE-6124/unified/trial-1/attempt-3/`

## Approval coordinates (pending human `INPUT-LOCK-APPROVAL`)

| Coordinate | Value |
| --- | --- |
| Stage 1 commit (pre-merge) | `3c66c03a245c990018708313b693fd7de5acc4f8` |
| Generator pin `qpo_commit` | `c7ba95e616c3045425c3b4adcbadafedf85288f7` |
| Successor lock digest | `488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425` |
| Successor corpus-tree digest | `50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a` |
| Superseded pin | `813ad29ccbd4034040e2710e371dcdc00ff02128` |
| Superseded lock digest | `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` |
| Superseded tree digest | `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf` |
| Active canary | `BCVE-6124 / unified / trial 1 / attempt 3` |
| Historical rejected canary | `BCVE-6124 / unified / trial 1 / attempt 1` |

Suggested operator reply after the Stage 1 merge SHA is known:

`INPUT-LOCK-APPROVAL: golden-backtest-v1 qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7 commit=<stage-1-sha> lock=488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425 tree=50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a`

## Done (with evidence)

- [x] Plan approval recorded — exact phrase above.
- [x] `s3-r7` created from `s3`.
- [x] `canaries[]` retargeted to attempt 3; `historical_canaries` declares
  rejected 1/1 — evidence: `campaign.json` + campaignConfig / canary-only
  tests, 21 passed in that slice (23 with pin helper).
- [x] Lock-owned `qpo_commit` rewritten to `c7ba95e6…` — evidence:
  `verify-frozen-corpus.mjs` printed `FROZEN_CORPUS_VALID` with tree
  `50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a`,
  1104 files, 9 manifests.
- [x] Family payloads not recaptured. Attempt 2 and attempt 3 trees were not
  created.
- [x] Stage 1 A1–A7 passed on `3c66c03a`: `FROZEN_CORPUS_VALID`,
  `INPUTS_VALID`, `CLEAN_CHECKOUT_INPUTS_VALID` (`live_calls: 0`,
  `output_present: false`), isolation rg exit 1, no attempt-2/3 dirs.

## Remaining (ordered)

1. Finish Stage 1 automated A4/A5 if still open, commit only Stage 1 files,
   PR `s3-r7` into `s3`. Do not target `main`.
2. Obtain `INPUT-LOCK-APPROVAL` naming the Stage 1 merge commit and the
   lock/tree/`qpo_commit` coordinates above.
3. Only then: Stage 2 (`s3-r8`) — run attempt 3 from the sealed workspace.
4. Do not create attempt 2. Do not open `s4` until a later positive
   `CANARY-ACCEPTANCE`.

## Deviations

- Public `verify --inputs-only` reads the primary-checkout runtime lock at
  `output/plan-quality/golden-backtest-v1/inputs.lock.json`. After the tracked
  pin rewrite that copy was still the superseded issuance, so A4 drifted on
  `BCED-5432` lane-lock. A successor runtime lock + schema-v1 receipt was
  written there (old bytes copied to `*.superseded-813ad29c`). This is not
  `prepare` and is not a git commit.
- Lane-lock internal `manifest_ledger[].manifest_digest` rows were updated
  with the rewritten manifests so lock and lane-lock stay aligned.

## Awaiting human confirmation

- `INPUT-LOCK-APPROVAL` after Stage 1 lands on `s3`. Suggested exact reply is
  in Approval coordinates above.
- Stage 1 eyeball E1–E3 during `/stage-done`.

## Gotchas & landmines

- Attempt 1 is rejected and terminal. Do not resume it.
- Do not create attempt 2.
- Do not merge `s3` to `main`.
- Do not run `prepare` to re-pin. `persistSame` refuses a silent overwrite.
- Do not commit BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers.
- Public `run`/`resume` must execute only from the sealed workspace named in
  the attempt-3 `workspace-execution-receipt.json`. No dirty `repoRoot`.

## Next command to run

```
# After Stage 1 is committed and merged to s3, record INPUT-LOCK-APPROVAL.
# Do not start Stage 2, do not run a canary, do not create attempt 2.
# Suggested reply:
# INPUT-LOCK-APPROVAL: golden-backtest-v1 qpo_commit=c7ba95e616c3045425c3b4adcbadafedf85288f7 commit=<stage-1-sha> lock=488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425 tree=50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a
```

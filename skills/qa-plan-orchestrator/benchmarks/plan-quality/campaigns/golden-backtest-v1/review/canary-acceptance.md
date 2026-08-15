# Stage 4 canary acceptance dossier

## Decision

`CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt`

Recorded 2026-08-13 from the operator, against the existing terminal
`BCVE-6124 / unified / trial 1 / attempt 1` canary.

**REJECT measured rollout.** The canary is durably terminal and remains
unscored, but the Stage 4 resume executed the evolving worktree rather than
the locked sealed generator workspace. No create-only receipt captured that
source tree before execution, so the terminal artifacts cannot be causally
bound to the implementation that produced them. The hardened review-migration
verifier also rejects the retained post-backedge receipt. No measured attempt
is authorized.

Attempt 1 must not be resumed. Attempt 2 must not be created. Semantic
evaluation must not start. A replacement canary requires a fresh plan
decision; attempt 2 remains reserved for BCVE measured trial 1 after a later
*positive* acceptance.

## Bound identity and inputs

| Coordinate | Bound value |
| --- | --- |
| Campaign / role | `golden-backtest-v1` / configured canary (`unscored`) |
| Attempt | `BCVE-6124 / unified / trial 1 / attempt 1` |
| QPO run key | `565cd60d-c504-458f-8b7e-1067eb0be24b` |
| Locked QPO commit | `813ad29ccbd4034040e2710e371dcdc00ff02128` |
| Approved input-lock digest | `03f2616394f24c0ea9d2f03a9cd7d76bda76e35570c89b1e658a505274b250fc` |
| Approved corpus-tree digest | `f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf` |
| Approved trial-1 manifest | `dbb73223ce601286509632659642a4e5d6b44f4a3378bdd43a5e7f347eda597d` |
| Attempt materialized manifest | `df78572c1faae07c61a1d52f826d2d6bf0aac4480d086cee6a64bd1b8977e699` |
| Terminal production binding | `952a07435cd822471792fcb95bdd47883a85e6b076ddb340f9ea8b72f459d084` |
| Valid exact recovery receipt | `27540f5664db00fd3c5993bdc96a0e48e649097cf805eff385ba884c37e30a2f` |
| Execution-gate source | `workstation_native_editor=xuyin@strategy.com`, `mobile=xuyin@strategy.com` |

The forward-only exact recovery receipt does not overwrite the pre-existing
unbound invalid `exact.json`. The event ledger binds only the valid
`exact.recovery-1.json` digest above.

## Forward-only review convergence

The durable migration receipt
`context/legacy_review_backedge_migration_v1.json` binds the accepted Phase 5a
round-5 draft and reviewer delta, the Phase 5b round-1 audit/delta/reviewer
output, and the preserved counters. It records exactly one
`legacy_review_backedge_migrated` transition at the Phase 5a boundary.

The resumed flow revalidated the accepted round-5 draft and used a bounded
refactor-only repair where required; `phase5a_round` stayed at 5. Phase 5b then
owned its findings and converged through its self-loop at round 4 before Phase
6 quality refactor and Phase 7 finalization. Final task state is
`overall_status=completed`, `current_phase=phase_7_finalization`,
`phase5a_round=5`, and `phase5b_round=4`.

The execution contract contains the user-supplied accountable owner for all
workstation-native and mobile manual gates, with typed evidence schemas. That
input was ingested through the public execution-gate boundary rather than
hand-edited into the run.

These mechanical facts do not repair the missing causal runtime receipt.

## Stage 4 verification

| Gate | Result | Evidence |
| --- | --- | --- |
| A1 — same-attempt public resume | **MECHANICAL PASS / TRUST BLOCKED** | Final public invocation exited 0 and printed `QPO_TRIAL_COMPLETE`, but the implementation source tree was not receipt-bound before execution. |
| A2 — review migration | **FAIL AFTER HARDENING** | The earlier verifier accepted the migration. Final review showed the retained post-backedge receipt did not bind the authoritative accepted-boundary trace prefix; the hardened verifier now rejects it. |
| A3 — exact only | **PASS** | `EXACT_VALID`; exact receipt has 13/13 valid checks. No semantic workspace/archive was created. |
| A4 — scoped terminal verify | **PASS** | `TRIAL_VALID`. |
| A5 — scoped report | **PASS** | `REPORT_READY`; sole ledger row is `unscored_canary`, score denominator is 0. |
| A6 — dashboard ingestion | **PASS** | `PLAN_QUALITY_TRIAL_VALID`; one read-only synthetic row exposes Phase 5a/5b history and validator-feedback ownership. |
| A7 — canary only | **PASS** | `CANARY_ONLY_VALID`; no attempt 2 or measured coordinate exists. |

The exact receipt contains 356 evidence rows, 13 evidence-coordinate groups,
and 13 valid checks, but those checks do not reconstruct missing causal runtime
provenance. The preliminary report digest is
`c4658787f679b4c26dc0a8ef461cd05047a96b768eb271fee9b12a12b7d32bbc`.

## Independent review outcome

Verdict: **NOT READY TO MERGE**. Operator decision: **REJECT**.

- Future QPO execution must use only the locked sealed workspace; the dirty
  `repoRoot` override is removed in uncommitted prevention work and is not
  a retroactive receipt for this attempt.
- Future post-backedge migration requires the accepted Phase 5a close,
  Phase 5b entry, exact attempt-6 guardrail failure with no reviewer dispatch,
  and a digest-bound trace prefix before normalization.
- Completed public resume must acquire the attempt lease and re-verify its
  durable binding before returning `QPO_TRIAL_COMPLETE`.
- Those prevention fixes, if later reviewed and merged, stop recurrence. They
  cannot prove which code produced this already-terminal attempt.

## Eyeball evidence

- `output/stage-done/qpo-golden-v1-unified-s3-r4/review-transition-timeline.md`
  shows the retained round-5 acceptance, the one-way migration, the Phase 5b
  self-loop, and forward completion through Phases 6 and 7.
- `output/stage-done/qpo-golden-v1-unified-s3-r4/canary-dossier.md`
  is the captured terminal dossier used for human review.
- `output/playwright/error-analysis-dashboard/bcve-6124-canary-terminal.png`
  shows the exact unscored canary with historical Phase 5a starvation, Phase
  5b convergence, and terminal Phase 7 state.

## Consequences

- Parent-plan Stage 4 (nine measured trials) remains unauthorized.
- Remediation Stage 4 is closed as rejected. It must not be merged to the
  integration branch as an accepted canary, and nothing from this workstream
  may land on `main` on the strength of this attempt.
- Uncommitted prevention fixes on `codex/qpo-golden-v1-unified-s3-r4` are a
  later remediation slice, not evidence that this canary is trustworthy.

---

# Replacement canary — attempt 3

## Decision

`CANARY-ACCEPTANCE: ACCEPT — BCVE-6124 / unified / trial 1 / attempt 3`

Recorded 2026-08-14 from the operator, against the replacement canary
`BCVE-6124 / unified / trial 1 / attempt 3`.

**ACCEPT the unscored replacement canary.** Public `run`/`resume` reached
`QPO_TRIAL_COMPLETE` from the sealed workspace named in the create-only
receipt. Exact-only and scoped gates passed. Attempt 3 stays
`unscored_canary`. Attempt 1 remains
`CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt`. Attempt 2
was not created.

This acceptance authorizes a later return to the parent unified plan’s
measured Stage 4. It does **not** by itself open
`codex/qpo-golden-v1-unified-s4` or a PR to `main`.

## Bound identity and inputs

| Coordinate | Bound value |
| --- | --- |
| Campaign / role | `golden-backtest-v1` / active `canaries[]` (`unscored`) |
| Attempt | `BCVE-6124 / unified / trial 1 / attempt 3` |
| Historical rejected canary | `BCVE-6124 / unified / trial 1 / attempt 1` |
| QPO run key | `b1f517c7-ac58-4e8a-a311-88245e6fa23d` |
| Stage 1 merge | `34cd0a4cb5a2fb68d6c7984550cd3983608ac0f5` |
| Locked QPO commit / workspace HEAD | `c7ba95e616c3045425c3b4adcbadafedf85288f7` |
| Successor lock digest | `488f9638a34f3c75553ea7c91f173da3f82e40cde29256be2c4d401ecf2a6425` |
| Successor corpus-tree digest | `50d8f5ef2e412f1b47ae1609a1112525c8fdccb436cc43fca765123d111b299a` |
| Workspace receipt tree_digest | `24bcdecfe3896c4da2599bdbffb43a14cee01e73f6e73bf69d6d16c72c2daf89` |
| Workspace receipt destination digest | `bcc89350bdd88bd7e20ee1fe82afb208fa286f07b681e11ed8ea38b404c920e2` |
| Terminal production binding | `7921622d8c008f4fc1f2c6d52330a9f77df6a93abf06801cdb2d1e595d70d914` |
| Exact receipt | `30ada70e1d11dd8a103730a7289540bd5613ee93c995c23b5c24f71ce097b118` (`valid`) |
| Report digest | `c370a5d77bf2b64df1377ebec491c918cb3d0b69ab31ee45a9dc156edd9509d5` |
| Execution-gate source | `workstation_native_editor=xuyin@strategy.com`, `mobile=xuyin@strategy.com` |
| Sealed workspace path | `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/workspaces/BCVE-6124/unified/trial-1/attempt-3` |

The create-only receipt
`.../attempt-3/qpo/workspace-execution-receipt.json` binds
`workspace_head === qpo_commit === c7ba95e6…` and `no_replace: true` before the
first `run.sh` spawn. Public `run`/`resume` used only that workspace as
`generatorRoot`. After `QPO_TRIAL_COMPLETE` the bound workspace was disposed;
the receipt remains.

Final task state: `overall_status=completed`,
`current_phase=phase_7_finalization`, `phase5a_round=5`, `phase5b_round=2`.

## Stage 2 verification

| Gate | Result | Evidence |
| --- | --- | --- |
| A1 — public run/resume reaches terminal | **PASS** | Final `resume` exited 0 and printed `QPO_TRIAL_COMPLETE`. |
| A2 — create-only workspace receipt | **PASS (receipt); workspace disposed after complete** | `jq` on the receipt exited 0 with pin `c7ba95e6…`, attempt 3, and the sealed path. Live `git -C <workspace>` is unavailable after dispose. During the run HEAD was `c7ba95e6…`; inspect allowed legal `knowledge/` porcelain and reused the receipt after remount. |
| A3 — exact-only evaluation | **PASS** | `EXACT_VALID`. No semantic workspace/archive was created. |
| A4 — scoped terminal verify | **PASS** | `TRIAL_VALID`. |
| A5 — report keeps canary unscored | **PASS** | `REPORT_READY`; sole ledger row is attempt 3 `unscored_canary`; score denominator is 0. Attempt 1 is not a measured/canonical row. |
| A6 — historical 1/1 remains; attempt 2 absent | **PASS** | `CANARY_ONLY_VALID`; `attempt-1` exists; `attempt-2` is absent. |
| A7 — dashboard consumes attempt 3 only | **PASS** | `PLAN_QUALITY_TRIAL_VALID`; one synthetic row `pq-golden-backtest-v1--BCVE-6124--unified--t1--a3`. |

## Runtime notes (not a measured score)

- Named Grok `qa-*` spawn types were listed but rejected as unknown; phases
  used `general-purpose` children with the role contract plus the manifest
  task. Receipts still attest the intended `agent_type`.
- Phase 5a `return phase5a` skipped certificate write; r5 `accept` produced
  `context/foundational_readiness_BCVE-6124.json` (`status: ready`).
- Phase 7 wiki compile dirtied tracked
  `skills/qa-plan-orchestrator/references/parity-map/BCVE-6124.json`; that
  file was restored to HEAD before later resumes so inspect stayed
  knowledge-only.
- Uncommitted `s3-r8` runtime fixes: inspect ignores `knowledge/` porcelain,
  `hashWorkspaceTree` skips `EISDIR`, campaign resume starts QPO fresh unless
  frozen bind exists, and a valid existing workspace receipt is reused when
  identity/head/path match.

## Consequences

- Replacement-canary Stage 2 is closed as accepted.
- Parent-plan Stage 4 (nine measured trials) is now unblocked as a later
  parent-plan step. BCVE measured trial 1 still uses attempt 2.
- Do not resume attempt 1. Do not start semantic evaluation of the canary.
- Do not open `s4` or a PR to `main` from the replacement-canary plan.

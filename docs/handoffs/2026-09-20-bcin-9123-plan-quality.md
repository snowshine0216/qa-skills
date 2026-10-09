# Handoff — BCIN-9123 plan-quality diagnosis and repair proposal

- Handoff path: `docs/handoffs/2026-09-20-bcin-9123-plan-quality.md`
- Machine transition state: active (planning only)
- Human handoff Status: open
- Updated: 2026-09-20

## Goal

Investigate why BCIN-9123's September 20 QA plan is substantially worse than BCIN-9446's same-day plan and draft a concrete fix/regeneration plan. Diagnosis and planning are complete: structural readiness passes, and independent cold/contract reviews have no open material findings after amendments. No implementation or canonical regeneration has been performed.

Plan (revision 3, upstream spine repair with automated stage acceptance): `output/qa-plan-orchestrator/BCIN-9123/investigations/20260920-readability/reports/diagnosis-and-fix-plan.md`.
Structured index: adjacent `../context/work-items.json`.

Latest user decision: after all automated checks pass, stage-done may execute through normal code/receipt/approved-target checks. The user will initiate a fresh normal QA-plan run from scratch after code merging and perform E1–E5. Pre-closure eyeball/live-generation requirements are removed. Status of those checks is `deferred_post_merge_user_run`, not passed. Do not start the run automatically. This is a verification-policy update, not execution or merge performed in this turn.

Follow-up authority: user identified the same-feature September 7 versus September 20 spine difference, specifically metric=value prompt. Read `reports/spine-diagnosis-addendum.md`, `spine-input-lineage.md`, `spine-gate-mechanism.md` and `spine-repair-contract.md` before execution. The original proposal to keep today's spine unchanged is superseded.

## Stage status

- Single proposed stage S1, ordered items S1.0a/S1.0b/S1.0c then S1.1–S1.4; no stage accepted or closed.
- Approval: user review pending; no implementation packet approved.
- Requirements: executable actions, no duplicate titles, preservation of current coverage/decisions, tested generation/replay support. Real output review is user-owned after merge.
- Proposed branch: `codex/qpo-executable-plan-repair`; not created yet.
- Checkout at investigation: `codex/qpo-clarification-decision-merge`, HEAD `39c6c2b5a6731bf7b6db8d2e6e19befe81867f95`.
- No PR, merge or transition receipt.
- Protected foreign work: existing clarification `closedClaims.mjs`, `ingest.mjs`, related tests, clarification handoff evidence, design/parity map changes and generated knowledge articles. Do not reset, commit or overwrite these.

## Main findings

0. **Upstream crux (revision 2):** old spine20 dimensions/57 structured values/14 interactions versus today12/34 bare strings/5. All eight PR predicate fixtures still exist in byte-identical PR6478/6506 patches, but today's summary and spine omit their enumeration. Old design capture includes frontend and backend pages, today frontend only (106→40 contracts). Direct Phase2.5 prompt omits explicit raw PR/traceability/contracts paths, and completeness gates can pass after deleting the prompt dimension. Bare-string metadata mutation removes23 client-journey errors in a controlled empty-plan probe. Refine repeatedly rejects a Developer-coordinate capability citation and retains the thin prior spine. New strict source/spine accounting and simplified full-value coverage precede downstream repair.

1. BCIN-9123 displays 83 priority scenarios but actual browser parsing and automation projection retain only four, exclusively appended clarification checks. Most other scenario bullets use four spaces instead of canonical eight. BCIN-9446 parses all 53 and emits 50 executable requirements (three exclusions).
2. BCIN-9123 has 19 identical generic actions from the earliest preserved draft onward; current action checks accept them. BCIN-9446 has none despite 61 minted atoms versus 38.
3. Both record the same Git/version/template/drafter profile and omit Figma. All 44 source-snapshot files match recorded and current context hashes. Missing source data does not explain the generic actions; the frozen 9123 design contains concrete steps.
4. Four duplicate clarification titles appear at 9123 checkpoint r3. Exact join does not require claim IDs in titles; unique descriptive-title mutation passes. Action/expected bytes and matrices must remain exact, and sidecars must be regenerated after renaming.
5. Both stored change-impact tables are stale relative to fresh textual scoring. Fresh 9123: 37 covered/1 blocked; 9446: 50 covered/9 blocked/2 warned. The scorer has paraphrase and broad-word/or false positives. Do not blindly make these fresh statuses a new hard publication gate.

## Evidence receipts

All investigation evidence lives beneath `output/qa-plan-orchestrator/BCIN-9123/investigations/20260920-readability/`:

| Evidence | Artifact | Result |
|---|---|---|
| Artifact and source comparison | `reports/run-comparison.md` | Full source hashes verified; divergence localized |
| Actual validator probes and baseline tests | `reports/validator-probes.md` | Generic action accepted; four existing suites/40 tests pass |
| Title-only counterfactual | `reports/clarification-title-probe.md` | Eight renamed titles still join |
| Consumer loss reproduction and contract review | `reports/contract-review.md` | 83→4 versus 53→53; persisted automation evidence |
| Cold implementation review | `reports/cold-review.md` | See final issue dispositions |
| Structured readiness | `context/readiness.json` | Checker passes; not user approval |
| Explicit future replay procedure | `reports/replay-contract.md` | Proposed tooling/commands only |
| Same-feature spine/source lineage | `reports/spine-input-lineage.md` | Identical raw fixtures, narrower extraction and missing backend capture |
| Spine gate probes and baseline suites | `reports/spine-gate-mechanism.md` and `probes/spine-gate-probe.mjs` | Omission admitted; five suites/133 tests passed in follow-up |
| Revision 2 readiness reviews | `reports/cold-review-v2.md`, `reports/contract-review-v2.md` | Latest amended source/spine/lifecycle/replay review dispositions |

Original final plans still match closure hashes:

- BCIN-9123: `9d72005f625c029feadd3e0ddaac7b25f5aa682654a9528e6fba24f64384cdde`.
- BCIN-9446: `09f9bf325249979dd6144f9582c075b5a1435c3a1a7d9bdebe4934712b15551e`.

## Remaining (ordered)

1. User reviews the proposed plan; implementation has not been requested/approved in this task's planning scope.
2. On approval, isolate branch/worktree and delegate bounded items to implementers with TDD. Preserve necessary pre-existing clarification fixes with recorded provenance.
3. First implement material source-variant extraction/review, source-to-spine bindings and strict current-input receipts, clarification pending/answer/reseal lifecycle, and full simplified spine mapping. Then implement the previous parser/action/prompt/final-byte repairs and isolated replay adapter.
4. Complete automated verification U1/U2/U2b/U3/A1–A6 and current code/test receipts. Execute stage-done once those and normal code-review/approved-target prerequisites pass. No live replay, repaired-spine campaign, generated candidate or E1–E5 acceptance is required for closure.
5. Record the merged revision and E1–E5 as `deferred_post_merge_user_run`, owner user. Stop. The user initiates a new normal run from scratch after code merging; do not use --resume, --reuse-evidence-from, --frozen-evidence-manifest or copied prior-run state for that acceptance run. Review its actual output when requested; no generated-plan success is claimed by automated implementation tests alone.

## Gotchas & landmines

- BCIN-9123 `plan_validation.json` is a stale pre-checkpoint result, not current final validation.
- The draft parser can absorb trailing Markdown appendices. New quality checks must bound each scenario before checking action/oracle presence.
- Simplified mode skips execution-contract/classifier preparation; a classifier-order test needs a comprehensive positive control.
- V5 skips its reviewer on empty deterministic gaps; phase5b must own unconditional semantic review.
- Do not `--resume` the completed runs, clear their state fields, or overwrite their plans.
- `--reuse-evidence-from` refreshes GitHub/wiki/sibling sources; it is not a frozen comparison. Frozen-manifest CLI requires operator-supplied as-of, which must not be invented.
- New replay tooling specified in the plan does not exist yet.
- S1.4 still implements/tests tooling, but its live operation and candidate delivery are not stage deliverables. Runtime source/spine/checkpoint reviewer gates are not disabled by the manual-verification deferral.
- Phase2.5 precedes clarification: initial absent decisions need explicit identity; pending_clarification permits only the next clarification phase, never drafting. Pending IDs must map to real questions/current accepted decisions/source resolution. The post-overlay hook reseals spine coverage before PHASE_CLARIFICATION_COMPLETE.
- The isolated packet producer uses replay_state.json only. Receipt dependencies resolve against explicit packet-root, not the receipt's context directory. Plan replay requires --spine-packet-root, --spine-file and --spine-receipt, then analyze/draft/verify; four candidate/input/mapping/rebuilt-brief digests bind reviewer acceptance.

## Next command to run

Read the reviewable proposal and final findings before assigning implementation:

```sh
cat output/qa-plan-orchestrator/BCIN-9123/investigations/20260920-readability/reports/diagnosis-and-fix-plan.md
```

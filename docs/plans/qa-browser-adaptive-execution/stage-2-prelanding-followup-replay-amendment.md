# Stage 2 pre-landing follow-up pointer replay amendment

Status: **proposed; not approved**. Date: 2026-09-26. This is a narrow continuation of approved PL-S3. It adds writable ownership of one existing production file, `skills/qa-browser-test/scripts/lib/exploration/charterAdmission.mjs`, while retaining PL-S3's approved `charterPublication.mjs`, `charterRepository.mjs`, `charterPublication.test.mjs`, and `parentDecisionEntry.test.mjs` owners. The original Stage 2 and pre-landing approval-bound bytes remain unchanged.

## Context

PL-S3 now repairs a **seed** pointer-first crash from immutable pointer, charter, auxiliary, reservation and exact parent decision identity before live lease/source checks. Its final independent review found two follow-up cases outside its current tests. `charterAdmission.mjs` calls `durableDecisionInput` before `publishCharter` for a follow-up; that reads the prior charter with `requireLiveLease:true` (`charterAdmission.mjs` lines 87, 146–163). If operator lease evidence disappears after a follow-up pointer commits but before its parent receipt, the tick holds before reaching `charterPublication.recoverCommittedPointer`. The committed pointer and full reservation remain, but the receipt cannot repair. Separately, a direct legacy follow-up pointer without `parent_decision_id` can enter `recoverCommittedPointer` using one pending decision without rechecking its retained accepted checkpoint. These are read-only reviewer findings on the current PL-S3 receipt SHA-256 `083f73b541bc7660ac92afc01dc24b78419bea7d610de98a33c6448c610a7dc0`.

The approved final-integration contract says an existing pointer repairs its parent receipt from exact frozen identity even when risk/oracle bytes later disappear, while `work_ready` and booking still recheck live authority. It also requires a follow-up checkpoint to be accepted by contiguous receipt, exact generation/source fingerprint and event cursor. The approved PL-S3 contract explicitly requires unique pending-decision and retained accepted-checkpoint proof for legacy missing-receipt repair. This amendment restores those contract boundaries without changing the decision or pointer schemas.

## Decisions likely to change

| Decision | Chosen | Alternative considered | Reversal cost |
|---|---|---|---|
| Follow-up replay order | Detect an exact committed pointer for the queued follow-up before dynamic prior lease, budget, priority and admission recomputation; reconstruct the frozen follow-up proposal from its digest-valid pointer/charter/auxiliary and pass it through the existing locked publication replay. | Re-run ordinary follow-up admission first and wait for all live authority before receipt repair. | Medium: otherwise a crash-stable pointer can remain without a repairable parent receipt. |
| Follow-up checkpoint and derivation proof | Share one read-only accepted-checkpoint verifier between normal follow-up evaluation and new/legacy missing-receipt recovery. Recompute the selected experiment and frozen follow-up proposal from the accepted observation and prior charter, then compare action ID, rationale and lineage with the queued decision and committed follow-up charter. | Trust the submitted digest or caller-supplied proposal on receipt repair. | High: otherwise a forged shape-compatible follow-up can inherit a pointer receipt. |
| Post-repair work | Repair pointer projections and one parent receipt without current lease/source bytes; keep `work_ready` and booking held until their existing live guards pass. | Treat receipt repair as dispatch authorization. | High: would bypass source/lease admission. |

## Assumptions & open questions

- The new replay route is for a **present committed pointer** bound to the pending decision. It must not create a pointer, reserve budget again, derive a new action, or bypass no-pointer source/lease/admission checks. A forged or ambiguous pointer rejects before receipt.
- New parent-published pointers carry exact `parent_decision_id`. A legacy pointer lacking it needs one unique matching pending decision and a retained accepted checkpoint for follow-ups. An existing direct/legacy pointer with no missing parent receipt remains readable through its original ordinary path.
- Accepted checkpoint proof comes from durable controller event plus `checkpoint_receipt.json`; do not accept a digest string alone. Verify exact checkpoint event digest, contiguous sequence, non-rejected sequence, receipt event cursor, prior generation, run ID, scope and source fingerprint. The verifier must not require current live lease evidence for an already committed pointer. Apply it to **new and legacy** follow-up pointers with missing parent receipts.
- Recompute the deterministic next experiment from that accepted observation and prior charter; compare selected action ID, rationale, depth/follow-up count and lineage with the stored decision and frozen follow-up proposal. A valid checkpoint paired with a forged shape-compatible proposal must reject before receipt.
- The frozen follow-up charter must bind `lineage.parent_charter_id`, parent planned IDs, lease assignment digest, policy digest, reservation and submitted decision. A direct publication call cannot repair a legacy follow-up pointer by supplying a forged but shape-compatible proposal.
- No open product decision remains. If implementation requires another production/test path, stop and request another reviewed ownership amendment before editing it.

## Out of scope

New decision/pointer schema, new publication lane, Stage 3, default exploration rollout, planned coverage credit, direct unbooked termination, protected-branch merge, and foreign QPO evidence edits. The proposed PL-T1 two-test migration remains a separate approval boundary.

## Numbered work item

1. **PL-S3F — follow-up pointer-first replay and accepted-checkpoint proof (R5)**; structured index: [stage-2-prelanding-followup-replay-work-items.json](stage-2-prelanding-followup-replay-work-items.json). RED A1 is a real queued follow-up: create and book a seed, record its accepted checkpoint, **terminally settle the seed reservation**, submit a follow-up, crash just after its pointer, then remove operator lease evidence and both seed risk/oracle source files. Current code holds before receipt repair; GREEN writes one exact published parent receipt and no second reservation while `work_ready` remains held. Restore lease/source bytes and advance twice: each advance re-emits the **same one request**, without a second reservation or actor; exact booking stops re-emission. RED A2 covers a direct new or legacy follow-up pointer with one pending decision but missing/stale/rejected checkpoint, wrong generation/source fingerprint/event cursor/event digest, or a valid checkpoint with mismatched derived action/rationale/lineage. Current code can repair a legacy pointer from caller-supplied proposal; GREEN refuses every invalid proof before receipt. A legacy pointer additionally requires unique pending decision proof. Preserve seed, direct/legacy ordinary replay and no-pointer source validation. Writable production paths are the existing `charterAdmission.mjs` plus PL-S3 approved `charterPublication.mjs` and `charterRepository.mjs`; writable tests are PL-S3 approved `charterPublication.test.mjs` and `parentDecisionEntry.test.mjs`. The existing `executionControlAdvanceExploration.test.mjs` is **audit-only** and must remain byte-identical. Implement with RED before GREEN, retain `dispatchAdvanceLock -> commitLock`, and use immutable pointer/projection/receipt history for restart. Rollback drains new exploration admission, retains committed pointer and full reservation, restores live authority, re-enables, re-emits and books, then uses ordinary cancellation/settlement.

## Planning readiness reviews

### Cold implementer review

Pending independent review of the exact amendment and index hashes.

### Cross-stage contract review

Pending independent review of pointer, checkpoint, lease, source, receipt, booking and rollback contracts.

## Stage closure gate hook

The approved Stage-2-only G1 exception remains the active replacement for the CDT-specific closure hook. This amendment adds no new hook, integration target or closure waiver. Named TDD, exact ownership, independent reviews, full-run deviation disclosure, evidence digest and fresh user acceptance remain blocking.

## Verification

| ID | Literal command | Pass criterion |
|---|---|---|
| PL-S3F-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/charterPublication.test.mjs skills/qa-browser-test/scripts/test/exploration/parentDecisionEntry.test.mjs` | Settled-seed follow-up crash, live lease/source hold, repeated unbooked re-emission, new/legacy checkpoint and derived-action negatives discovered; all pass; existing PL-S3 pointer tests stay green. |
| PL-S3F-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/dispatch-control/executionControlAdvanceExploration.test.mjs skills/qa-browser-test/scripts/test/exploration/parentLeaseAuthority.test.mjs` | Public advance and live lease hold/re-emission compatibility pass without editing these audit-only tests. |
| PL-S3F-A3 | `npm run ratchet:qbt` | Exit 0, no unassigned size/cycle/facade regression. |
| PL-S3F-A4 | `git diff --check` | Exit 0. |

Eyeball: none; this is durable runtime authority/replay behavior. Coverage map: exact committed follow-up repair and no duplicate reservation PL-S3F-A1/A2; accepted legacy checkpoint and fail-closed forged proof PL-S3F-A1; live work/booking hold PL-S3F-A2; source quality PL-S3F-A3/A4.

## Review and approval boundary

Obtain independent cold-implementer and cross-stage reviews with no material finding, then request user approval of the exact amendment/index/review hashes before editing `charterAdmission.mjs` or changing follow-up replay behavior. PL-S3's previously approved paths do not authorize a new caller or behavioral contract by themselves. The user-accepted earlier Stage 2 evidence packet is historical and cannot authorize integration of changed source.

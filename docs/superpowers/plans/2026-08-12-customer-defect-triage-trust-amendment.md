# Plan: Stage 2 Real-Evidence Trust Amendment

**Implementation status (2026-08-12):** Exact successor `18131d4dbf296f4785b4b59f98ff22e742027bfc` is a direct child of fixed baseline `46bb577e82d8f4449ea46fdb618d4fceb7496450`. Independent Spec and Standards/Security reviews found no issues. The exact maps contain 61 changed, 117 protected, and 85 baseline paths. Canonical amendment capture, verification, explicit review by `xuyin`, sealing, and separately approved privileged verifier installation are complete. Real dispatch, real-E2 review, and final capsule approval remain separate boundaries.

## Context

Task 2.6 cannot complete under the sealed successor transition even though its entry gate remains valid. The sealed Stage 1 `BCDA-10700` source record does not contain `fields.sanitizedObservationEvidence`, and its reconciliation row does not contain `sanitizedObservationEvidenceSha256`. The protected real-E2 validator requires both fields, so canonical prepare correctly stops before writing.

Fresh exact-commit reviews also proved that the protected v1 stream joins can be replaced coherently without rooting the underlying trace, cost, and consolidation records. The v1 manifest/result exact-key schemas cannot express every field promised by the approved prose contract. The final gate additionally depends on an absent root-owned external authority verifier.

Preserve these immutable authorities:

- Stage 1 promotion seal at the canonical repository output root.
- Stage 2 successor transition for exact successor `4c1182fbbccf969bf630468f4657c44c60dfd018`.
- The original predecessor-protected blobs and the sealed Stage 1 evidence bytes.
- `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` as the only production artifact root.

The correction is a second append-only transition. It authorizes replacement trust code without editing or resealing the existing transition or pretending Stage 1 contained later-derived observation evidence.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Trust topology | Add `gates/stage-2/trust-amendment/`, rooted in the existing transition seal and an exact amendment baseline; retain `trust-transition/` byte-for-byte. | Rewrite or replace the existing transition. | High: rewriting breaks the already approved seal and its descendants. |
| Prompt authority | Add A2 `sanitized-observation-evidence.json`, derived from the exact sealed reconciliation, exact `BCDA-10700` source bytes, reviewed author policy, and A2 facts. E2 references this artifact. | Add missing fields to sealed Stage 1 or let E2 self-declare its prompt. | High: either mutates sealed evidence or removes an external prompt commitment. |
| E2 schema | Version the manifest, result, resume, stream joins, verification, and approval together. Keep the canonical E2 directory at exactly ten files. | Retrofit extra fields into exact-key v1 documents. | Medium: v1 validators reject additions, while a new version needs coordinated validators and fixtures. |
| Stream rooting | Each of the three v2 join files carries the exact immutable stream record plus its receipt; verification re-derives `recordHash` and all cross-stream joins. | Store only receipts or add unregistered files beside the ten-file package. | Medium: receipt-only evidence is forgeable; extra top-level files break package cardinality. |
| Rate authority | Commit a versioned measurement/rate authority document. It may record pricing as unavailable and emit null cost with an explicit reason; no price is invented. | Copy rates from tests or silently omit cost provenance. | Low: a later approved rate version can replace the document through another transition. |
| Command authority | Continue using the predecessor-protected registry's lazy import, then protect `stage2-runtime.mjs`, the structured `realEvidence/` implementation, renderer, rate authority, and mirrored tests in the amendment map. | Change the sealed registry or leave runtime handlers mutable. | Medium: changing the registry violates predecessor trust; leaving handlers mutable makes reviewed commands non-authoritative. |
| Outer authority | Provision and attest the root-owned verifier before final gate capture. The amendment binds its request/decision schema and expected executable identity; absence remains fail-closed. | Remove the external verifier and trust a same-user JSON approval alone. | High: removing it weakens the independent outer-orchestrator boundary. |

## Assumptions & open questions

- The amendment baseline is `46bb577e82d8f4449ea46fdb618d4fceb7496450`; the reviewed direct-child successor is `18131d4dbf296f4785b4b59f98ff22e742027bfc`.
- The existing transition seal must validate at the baseline, successor, and every later first-parent descendant.
- The production rate authority initially permits measured tokens with pricing unavailable; all monetary fields remain null with an explicit reason.
- The append-only topology, A2 supplemental prompt artifact, coordinated v2 E2 schemas, and root-owned verifier prerequisite are approved for implementation. Review of the captured amendment is still a distinct approval.
- The separately approved root-owned verifier installation pins the reviewed executable hash and the Ed25519 public-key fingerprint `SHA256:MJD/Q2admSPyXh345zD4FGcLtfqyHkn360oqPS6oBGo` under root-owned, non-writable ancestors.

## Out of scope

- Mutating or recapturing Stage 1 evidence.
- Replacing the existing Stage 1 promotion or Stage 2 successor seal.
- Performing a real model dispatch before exact-commit reviews and amendment approval.
- Approving real E2 or the final Stage 2 capsule; both remain separate user boundaries.
- Stage 3 application behavior.

## Steps

1. Add RED tests for the amendment chain. Require the old seal, exact amendment baseline, direct-child successor, exact protected path/mode/blob map, first-parent descent, clean protected worktree, and both immutable transition directories. Reject rewritten old seals, changed original blobs, undeclared protected changes, and amendment reuse.

2. Add RED A2 tests and `sanitized-observation-evidence.json`. Bind exact Stage 1 reconciliation/source hashes, source revision, cutoff, candidate commit/tree, reviewed policy blob, A2 fact/inventory hashes, all accepted evidence IDs, deterministic prompt input/hash, and a body-free allowlist. Add this artifact to the Stage 2 A2 contract.

3. Add RED v2 real-E2 tests. Define exact schemas for the ten-file package; make the manifest declare every canonical output path; bind candidate commit/tree, A2 prompt artifact, version bundle, run/model/issue/lifecycle/attempt IDs, provider/model/reasoning, limits, timestamps, timing, token measurements or reasons, and source kind.

4. Root actual stream records. Put one exact record and its receipt in each trace/cost/journal join document. Recompute receipt hashes from canonical record bytes, bind all records into resume and verification, and reject coordinated receipt replacement, missing durable records, retries with mixed attempts, and cross-stream drift.

5. Add a committed rate authority with exact schema/version/provider/model/token semantics. Support `pricingStatus: unavailable` without fabricated monetary rates. Bind its exact Git blob and content hash through manifest, cost record, verification, approval, and gate capsule.

6. Protect the complete authority surface. The amendment map includes the old successor paths at their replacement blobs plus the structured `realEvidence/` modules, `stage2-runtime.mjs`, renderer, rate authority, and mirrored public-seam tests. New production/test leaves remain in mirrored domain subtrees; only literal CLI entrypoints stay flat.

7. Extend the fixed launcher with `capture-amendment`, `verify-amendment`, `review-amendment`, and amendment-aware `require-entry --stage 2`. Capture and verify only after fresh exact-commit Standards and Spec approvals. Stop for explicit user approval before `review-amendment --approved-by xuyin`.

8. Provision the external verifier through a separately reviewed privileged install step. Verify root ownership, non-writable ancestors, exact executable hash, request/decision schema, timeout, and fail-closed absence or drift.

9. Run A1-A5/E1, prepare the exact v2 manifest, perform one authenticated outer dispatch, resume, and verify. Stop for explicit real-E2 approval before review. Then write the final capsule and stop for its separate approval before sealing.

10. Refresh the handoff and structured-layout reference with exact commits, protected maps, artifact schemas, verification evidence, and remaining approval boundaries. Close Stage 2 with `stage-done` only after `require-gate --stage 2` passes.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Old seal plus amendment topology | `npx vitest run skills/customer-defect-triage/scripts/test/stageTrust/transition.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/amendment/topology.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/amendment/integration.test.mjs` | Exit 0; old seal drift, exact maps, lineage, import closure, and amendment topology mutations fail closed. |
| A2 | Exact A2 prompt authority | `npx vitest run skills/customer-defect-triage/scripts/test/realEvidence/renderer.test.mjs skills/customer-defect-triage/scripts/test/promptAuthority/sanitizedObservationEvidence.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/profiles.test.mjs` | Exit 0; exact 33/216 corpus and the supplemental prompt commitment validate against fixed anchors. |
| A3 | V2 prepare/resume/verify/review | `npx vitest run skills/customer-defect-triage/scripts/test/realEvidence` | Exit 0; ten-file lifecycle and all adversarial schema/hash/path cases pass. |
| A4 | Public command reachability | `npx vitest run skills/customer-defect-triage/scripts/test/realEvidence/contracts.test.mjs skills/customer-defect-triage/scripts/test/realEvidence/public-lifecycle.test.mjs skills/customer-defect-triage/scripts/test/realEvidence/public-adapters.test.mjs` | Exit 0; all four commands reach reviewed handlers, governed durable sets validate, and malformed options fail closed. |
| A5 | Entry and full repository gates | `node skills/customer-defect-triage/scripts/stage-trust.mjs require-entry --stage 2 && npm test` | Exit 0; amendment entry validates and repository quality gate is green. |
| A6 | Root discipline | `test ! -e /Users/xuyin/.qa-skills/output/customer-defect-triage && test ! -e /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-2/real/E2` | Exit 0 before authorized capture; neither forbidden legacy output nor premature canonical E2 exists. |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Amendment transition | Inspect all six canonical `gates/stage-2/trust-amendment/{baseline,successor,contract,verification,approval,seal}.json` files. | Old transition seal, exact baseline/successor, complete protected map, and v2 contract are hash-bound; approver is `xuyin`. | `gates/stage-2/trust-amendment/` |
| E2 | Supplemental prompt evidence | Inspect A2 `sanitized-observation-evidence.json` beside facts/inventory. | Body-free evidence IDs and hashes join exact Stage 1 source bytes and exact A2 facts without claiming Stage 1 stored the derived prompt. | `gates/stage-2/automated/A2/sanitized-observation-evidence.json` |
| E3 | Real outer evidence | Inspect canonical E2 verification before approval. | Exact candidate/bundle/rate authority/attempt/stream records join with zero residuals and authenticated outer authority. | `gates/stage-2/real/E2/verification.json` |

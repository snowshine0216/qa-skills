# Plan: Stage 1 gate-format extension for metadata-only lineage

## Context

Stage 1 closure is blocked by the independently reviewed metadata refresh at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/metadata-refresh/2026-09-13T11-50-56-178Z/independent-review-blocked.json`. The v2 gate only discovers inventories from baseline and delta endpoints (`tools/cdt-recovery/scripts/lib/evidence/gateClosure.mjs:45`) and requires every changed path in the accepted baseline coverage table (`tools/cdt-recovery/scripts/lib/evidence/evidenceLineage.mjs:94`). An append-only sequence-2 delta therefore cannot reference delta 1's inventory without rewriting delta 1, and the new handoff path cannot be classified as evidence-neutral without rewriting the accepted baseline.

Authority: `user-message:2026-09-13-implement-tested-gate-format-extension`. This is additive Stage 1 remediation work item S1.G1 under R15. It does not alter product behavior, the original accepted evidence, or Stage 2.

Approved test seams requested:

1. `validateContract` and `createDispatchPacket` validate and freeze exact stage-declared metadata-only paths.
2. `validateLineageClosure` enforces reviewed metadata-only dispositions through the evidence-lineage module interface.
3. `evaluateClosure` loads every inventory once from verified bytes and supplies a unique digest map to the existing runtime reader.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Work-item identity | Add S1.G1 to the Stage 1 contract and canonical index | Redefine existing S1.5 | Low; collision with release/browser S1.5 is rejected |
| Intermediate inventory representation | Optional top-level `evidenceLineage.inventoryArtifacts[]`; retain endpoint-local references | Edit accepted delta endpoints | Low code reversal; accepted identities stay byte-identical |
| Inventory authority | One verified-byte load; safe unique path/SHA refs; valid internal digest; unique semantic digest; endpoint commit equals inventory head | Last-wins map or second filesystem read | Medium; integrity contract is intentionally fail-closed |
| Metadata-only authority | Exact optional `stage.metadataOnlyChanges[]`, frozen into dispatch/packet, plus matching reviewed disposition | Generic `evidenceIds:[]` bypass | Medium; generic relaxation would weaken coverage |
| Metadata-only bypass | Only a missing baseline coverage row may be bypassed; literal classification, exact declaration, zero evidence IDs, and no active/current manifest dependency required | Override an existing coverage row | Low; override remains forbidden |
| Evidence impact | Treat all five current A/E manifests as affected; produce fresh A reruns and E captures before aggregate acceptance | Assume non-UI gate code cannot affect E declarations | High; current conservative manifests are authoritative |
| Compatibility | Missing new fields means legacy behavior; endpoint-local refs remain supported | Require registry/declarations everywhere | Low; revision-7 receipts remain readable |

## Assumptions & open questions

No unresolved product choice remains. Implementation requires approval of the three seams and decisions above. The extension changes inputs currently declared by A1.1, A1.2, A1.3, E1.1, and E1.2, so no old manifest is claimed reusable after implementation. Fresh evidence and aggregate acceptance belong to the subsequent closure continuation, not the code implementation session.

## Out of scope

- Rewriting accepted baseline/delta 1 objects, digests, or reviews.
- Relaxing coverage for undeclared or already-covered paths.
- Product-data, UI, live campaign, commit, PR, merge, terminal handoff, or Stage 2 changes.
- Running Stage 1 closure or transferring prior aggregate acceptance during implementation.

## Numbered work items

1. **S1.G1 — accept safe metadata-only lineage extensions without rewriting history** — requirements: R15; packet: `gate-format-extension-work-items.json#S1.G1`.

## Planning readiness reviews

### Cold implementer review

Initial review `gate-format-extension-cold-review.json` found two material gaps: dispatch/packet authority binding and single-read registry integrity. Revision 2 resolves them by adding dispatch/start-stage/receipt/packet owners and specifying verified-byte loading, schema/internal-digest checks, unique semantic digests, endpoint head binding, and adversarial tests. A fresh independent review must confirm the resolutions.

### Cross-stage contract review

Initial review `gate-format-extension-cross-stage-review.json` found the S1.5 ID collision, incomplete evidence-impact order, missing fail-closed negatives, registry authority gaps, and revision-7 rollback ambiguity. Revision 2 adds S1.G1 to the active contract/canonical index, declares all five A/E manifests affected, specifies the negative matrix, and limits full rollback to pre-adoption. A fresh independent review must confirm the resolutions.

## Stage closure gate hook

The existing Stage 1 literal hook remains authoritative. Implementation updates contract/packet digests but not argv, cwd, receipt path, evidence root, schema, stage ID, gate name, or empty-issues requirement. The implementation session does not execute the closure hook.

## Steps

1. RED/GREEN: make `metadataOnlyChanges` optional but validate unique safe exact paths; freeze the field through start-stage, dispatch, receipt and packet projections.
2. RED/GREEN: add `inventoryArtifacts[]`; load each artifact once, hash before parsing, reject malformed/tampered/duplicate semantic inventories, and require every transition endpoint inventory head to equal its commit.
3. RED/GREEN: permit `classification:"metadata-only"` only for a missing baseline coverage row, exact active-stage declaration, zero derived/declared evidence IDs, and no active/current manifest input.
4. RED/GREEN negatives: reject undeclared/wrong-stage/unknown-classification/covered-path override/manifest-affecting paths and missing/tampered/changing-reader/duplicate/head-mismatch inventories.
5. Preserve revision-7 absent-field behavior and legacy endpoint-local inventory references.
6. Update revision-8 Stage 1 ownership/work-item metadata and canonical S1 index; run focused and complete recovery-gate tests. Record RED/GREEN receipts and stop without closure metadata refresh.
7. Subsequent closure session only: derive a reviewed manifest-affecting delta, rerun A1.1–A1.3, recapture E1.1/E1.2, obtain fresh aggregate acceptance, then resume `stage-done`.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Focused format, trust-chain, and adversarial behavior | `npx vitest run tools/cdt-recovery/test/contract/schema.test.mjs tools/cdt-recovery/test/contract/dispatch.test.mjs tools/cdt-recovery/test/evidence/receipts.test.mjs tools/cdt-recovery/test/evidence/packet.test.mjs tools/cdt-recovery/test/evidence/runtime.test.mjs tools/cdt-recovery/test/evidence/evidenceLineage.test.mjs tools/cdt-recovery/test/evidence/evidenceReuseGate.test.mjs` | Exit 0; all named positive/negative tests discovered; zero failures/skips |
| A2 | Complete recovery-gate regression | `npx vitest run tools/cdt-recovery/test` | Exit 0; zero failures/skips |

### Eyeball checks

Eyeball: none for implementation — this is a gate-format change. The later Stage 1 closure must capture new E1.1/E1.2 evidence because their current conservative manifests are affected.

## Rollback

Before any accepted lineage uses the extension, revert only S1.G1 code/tests/contract/index metadata and retain all blocked/accepted artifacts. After adoption, the reader extension is a compatibility obligation and must not be removed; rollback then means disabling new metadata-only declarations while retaining inventory-registry read support.


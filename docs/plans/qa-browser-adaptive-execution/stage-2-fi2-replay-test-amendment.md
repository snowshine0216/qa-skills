# Stage 2 FI2 replay test ownership amendment

Status: **proposed; not approved**. Date: 2026-09-24. This adds exactly two existing regression test paths to FI2 writable scope after the approved four-path FI2 test amendment. It changes no production owner, approved contract, or prior approval-bound artifact bytes.

## Context

Strict FI2 publication and budget-source authority exposed two residual test assumptions after the approved fixture migration:

1. `test/exploration/charterTerminalOutcomeReplay.test.mjs` has three direct passed/failed/inconclusive commit cases. The now-approved shared terminal fixture can install an exact runtime binding when requested. These direct callers still use the default fixture without that binding, so the account-bound operator lease correctly rejects them with `AUXILIARY_LEASE_AUTHORITY_MISSING`. Termination tests must keep their separate exclusive `installTerminationEvidence` binding path.
2. The unmodified `test/exploration/charterPublication.test.mjs` fixture passes only a caller-resolved lease, so all six cases currently fail `EXPLORATION_LEASE_ASSIGNMENT_REQUIRED` before reaching their assertions. A temporary local migration issued an operator lease and made five cases pass, leaving `publishes one authoritative charter pointer after reservation and repairs one-sided crashes` failing `ACTION_BUDGET_LEGACY_POINTER_INVALID`: it injects a minimal legacy reservation mock, while strict FI2 replay requires a verified pointer, canonical charter/auxiliary digests and recomputed auxiliary identity. The temporary edit was reverted to the pre-FI test bytes when the parent confirmed this path was audit-only; its review diff is retained under primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/final-integration/fi2-publication/charter-publication-preapproval-diff.patch` (SHA-256 `5a6a0c78444f565c8126d9a36d2dba39cb9f177ff19f01def8aa8afe93c991a2`). This amendment requests prospective ownership to apply and complete that migration. The case's purpose is pointer/log crash repair, not an authorization bypass.

Both paths are audit-only in the approved final integration index and absent from the original Stage 2 writable index. The Stage-2-only G1 exception requires scoped ownership approval before editing them.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Direct terminal fixture | Pass `{runtimeBinding:true}` to the already approved shared fixture only in the three direct outcome cases | Add a binding to every shared fixture caller | Low; blanket binding conflicts with termination evidence |
| Publication replay fixture | Issue an exact operator lease in the shared test setup, then use a durable v2 reservation/pointer from committed test authority while preserving one-pointer and one-log replay assertions | Keep caller lease and a minimal legacy mock | Low; bypass would invalidate FI2 authority |
| Ownership | Grant only the two paths below | Treat audit-only paths as writable | None for runtime, high for G1 auditability |

## Assumptions and open questions

- The approved FI2 production checks are correct; these are regression test setup changes only.
- No open product decision. If the public publisher requires an operator assignment, the publication test fixture must issue one rather than weakening the production guard.

## Out of scope

Production code, any other test path, new planned unit/check/credit, Stage 3, evidence acceptance, shipping and integration.

## Numbered work item

1. **FI2-R — repair exact replay test fixtures** (R3/R4/R5). Newly writable paths: `skills/qa-browser-test/scripts/test/exploration/charterTerminalOutcomeReplay.test.mjs` and `skills/qa-browser-test/scripts/test/exploration/charterPublication.test.mjs`. RED: run both suites on current FI2 source and record three runtime-binding failures plus six missing-operator-lease publication failures, with nonzero discovered tests. GREEN: direct replay cases request the approved shared fixture's exact runtime binding. Publication test setup supplies a v3 manifest planned unit with `priority:'P2'` and `initial_status:'pending'`, a `task.json`, confined operator evidence and a committed binding scope/account; only an **enabled** `mode:'enforce', exploration:1` fixture issues `assignExplorationLease` (negative policy fixtures must still reach their intended policy rejection). Derive the enabled local proposal scope/fixture lease from that assignment; after this migration, replace the one minimal legacy reservation mock with a real v2 reservation/pointer. Preserve the old mock's meaningful ordering assertions—both locks held and immutable charter/aux bodies present before reserve—using the real publisher's `_afterReservation` hook, while retaining the `_afterCharterLog` crash and one-log repair assertion. Verify the same charter/aux identity and one repaired log without caller-supplied budget authority. Existing termination evidence tests continue to own their exclusive binding. No rollback beyond reverting these two test edits if FI2 is rolled back.

## Verification

| ID | Literal command | Pass condition |
|---|---|---|
| FI2-R-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/charterTerminalOutcomeReplay.test.mjs skills/qa-browser-test/scripts/test/exploration/charterPublication.test.mjs skills/qa-browser-test/scripts/test/exploration/charterTermination.test.mjs skills/qa-browser-test/scripts/test/exploration/charterTerminationSettlement.test.mjs` | Nonzero discovered tests; all pass; direct outcomes retain one terminal receipt/risk row and termination evidence does not conflict |
| FI2-R-A2 | `npm run ratchet:qbt` | Exit 0 |
| FI2-R-A3 | `git diff --check` | Exit 0 |

Eyeball: none; the change is test-only. Coverage map: exact replay and terminal binding is FI2-R-A1, source layout and diff hygiene FI2-R-A2/A3.

## Review and approval boundary

Obtain independent cold and cross-stage review with no material finding, then scoped user approval of this exact amendment before either path is edited. This does not accept its later GREEN result.

# Must a live v5 run emit an execution contract?

Type: grilling
Status: resolved
Blocked by: 02, 05

## Question

[What production artifacts must a live v5 run still emit?](05-production-artifacts.md) found qa-browser-test does not fail-closed on a missing `qa_execution_contract.json` (`sidecar-absent` → coverage-contract v1/v2). Present-invalid or digest-stale is fail-closed. Current QPO emits the sidecar only when risk machinery or a parity-capability run exists. Recorded Dynamic-template-v5 never emits one.

Must a live Production generator substitution emit an execution contract, or is sidecar-absent fallback acceptable until a later map? If it must emit, what ledger / spine / risk inputs does v5 have to grow first (that is replacement-boundary, not a fake sidecar)?

Do not ship a present-but-invalid contract. Do not mint `qpo-binding.json` to stand in for the sidecar.

## Answer

No. A `simplified` run does not emit `qa_execution_contract.json`. qa-browser-test keeps `sidecar-absent` → coverage-contract v1/v2. Do not mint a fake sidecar. Locked on [What does the replacement-boundary name as v5-owned vs Current QPO-retained?](02-replacement-boundary.md) Q10 and filed in `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`.

## Comments

- 2026-08-18: resolved with ticket 02. Operator agreed sidecar-absent on `simplified`; no Phase 3 ledger to build a real contract.

# BCIN-8194 Phase 7 and dashboard repair design

**Date:** 2026-08-01

**Status:** Approved by the operator on 2026-08-01.

## Purpose

Repair the execution-contract blockers and the twelve dashboard/run-trace defects reproduced
from the frozen BCIN-8194 Arm A run. The frozen run
`20260801T011742Z-58caaecb` remains immutable evidence. Validation after the repair uses a new
run identity.

## Contract design

Execution targets become a tagged union. A `surface` target retains the registered Applies-to
coordinate and mode. A `route` target represents an explicitly declared non-UI `api` or `manual`
route without inventing a UI coordinate. Existing `master` fields remain a compatibility
projection for consumers while schema v2 readers adopt `execution_target`.

Scenario dependencies become explicit and typed. Each scenario is either `bound` to one or more
named strategy-object or environment prerequisites, explicitly `none_required`, or `unbound`.
The classifier owns this declaration. P0/P1 `unbound` scenarios fail before plan promotion.
Environment prerequisites retain their real types; they are never relabelled as fixtures.

Validation is split across two seams. Phase 6 checks that every P0/P1 scenario has an honest
surface or explicit route. Phase 7 validates classifier dependency declarations immediately
after `objects_to_create.json` is materialized and before final-plan promotion.

## Trace design

Lifecycle attempts and material rounds are separate identities. Trace producers declare the
round that actually produced or consumed an artifact instead of predicting the next round.
Inputs created and reread within a phase are observed at the read boundary. Historic trace is
append-only; the dashboard projects current-phase truth without rewriting prior events.

Terminal stage failures and their paired `phase_halt` steps form one causal error. Independent
failed steps remain independent. Phase cards select their own current failure reason rather than
the first globally grouped historical sample.

## Dashboard design

Artifact discovery is bounded and recursive under the run directory. It includes nested raw
patches, agent responses, and sibling-plan generations, and renders dashboard-routable links.
Closed return cycles distinguish historical invocation parameters from the resolved state.
Phase 0.5 shows carried-evidence closure explicitly. The executable backtest fixture is the
authority for the scored-ID count; documentation changes only after the test proves 18.

## Safety and compatibility

- Never mutate or resume the frozen Arm A run.
- Schema v1 sidecars remain readable; present invalid sidecars still fail closed.
- Do not fabricate gate ownership. A new Arm A pauses before Phase 7 until the operator confirms
  the current owner and evidence schemas.
- Arm B remains blocked until a new Arm A finalizes and passes the dashboard acceptance checks.

## Verification

Every behavioral change follows a vertical red-green-refactor cycle. Scoped execution-contract,
finalization, trace, and dashboard tests run first. Completion additionally requires the full
repository suite and both ratchets from the implementation plan.

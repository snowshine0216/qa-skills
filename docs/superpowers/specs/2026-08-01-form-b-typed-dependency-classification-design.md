# Form-B typed dependency classification

**Date:** 2026-08-01

**Status:** Approved by the operator on 2026-08-01.

## Problem

Phase 7 currently treats a Form-B plan (`No additional fixtures required`) as both:

1. requiring no strategy-object creation, and
2. requiring no typed account, environment, build, locale, or manual-tool prerequisite.

Those are different claims. Form B should settle only object creation. Skipping
`qa-dep-classifier` prevents the execution contract from binding a non-object prerequisite and can
let a P0/P1 campaign promote with `dependency_binding: none_required` even when its scenario needs
an account or environment.

## Decision

For risk-bearing Phase 7 finalization, run dependency classification for Form-B plans while keeping
their object-fixture disposition separate:

- `fixture_binding` remains `none_required` because the plan declares no strategy objects to create.
- `dependency_binding` comes from the classifier's exact per-scenario disposition.
- A classifier-declared typed prerequisite resolves to `bound` without being reclassified as a
  strategy object.
- An explicit classifier `none_required` remains valid.
- Missing, ambiguous, or unresolved dispositions remain `unbound`; P0/P1 promotion continues to
  fail closed.

The classifier output remains the existing `objects_to_create.json` aggregate because it already
owns `environment_prerequisites[]` and `scenario_dependencies[]`. An empty
`strategy_objects[]` means no object creation work; it does not make the dependency evidence
disappear.

## Data flow

1. Phase 7 identifies Form B from the plan's Pre-Requisites section.
2. The execution-contract preparation path requests dependency classification even though object
   creation is not required.
3. The classifier writes the existing aggregate schema with empty object arrays when appropriate.
4. Contract assembly receives two independent facts:
   - plan-level object-fixture requirement: `false`;
   - classifier scenario dependencies and typed prerequisites.
5. Schema validation rejects any P0/P1 campaign whose dependency disposition is still `unbound`.

Legacy callers that use `emitObjectsManifest` only to decide object creation retain the current
Form-B skip unless they explicitly request dependency classification.

## Error handling

- A dependency-classifier spawn signal must propagate through the orchestrator loop.
- A classifier failure or malformed/missing aggregate must not degrade to plan-wide
  `none_required`; it produces an unresolved disposition and blocks P0/P1 promotion.
- A typed reference must resolve exactly by `{kind, name}`.
- Form-B classification must not flip `fixturesRequired` to `true` merely because the dependency
  aggregate was written.

## Verification

Use one integration-style tracer test through `promoteAndWriteFinalPlan`:

1. Form-B risk plan plus a classifier-produced account prerequisite binds the campaign to that
   account while retaining `fixture_binding: none_required`.
2. The pre-fix code must fail this test because it skips the classifier and emits plan-wide
   `dependency_binding: none_required`.
3. After the minimal implementation, run the focused Phase 7/execution suites, all three ratchets,
   and full `npm test` before shipping.

## Rejected alternatives

- **Block every Form-B P0/P1 campaign.** Safe but breaks valid object-free plans that can be
  classified explicitly.
- **Infer dependencies from scenario prose.** Rejected because it recreates the guessing that the
  typed classifier contract removed.

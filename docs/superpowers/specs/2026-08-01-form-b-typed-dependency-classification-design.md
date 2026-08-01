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

### Interface

`emitObjectsManifest` gains an opt-in `classifyDependencies` boolean, defaulting to `false` so
legacy object-creation callers remain byte-for-byte compatible. Its additive return fields are:

- `fixturesRequired`: `true` for Form A, `false` for Form B, and `null` for a missing/malformed
  Pre-Requisites contract;
- `dependencyClassification`: `available`, `failed`, or `not_requested`.

With `classifyDependencies: true`, a Form-B plan dispatches the existing classifier. A successful
aggregate returns `fixturesRequired: false` plus `dependencyClassification: available`; classifier
failure returns `failed` and must not become plan-level `none_required`. The existing
`OrchestratorSpawnSignal` still propagates before any return value exists.

Contract assembly receives `dependencyClassification` independently from `fixturesRequired`.
Pure-builder callers default to `not_requested`, preserving their existing Form-B behavior. The
Phase 7 risk-contract path always requests classification and therefore accepts a Form-B
`none_required` disposition only when the classifier explicitly emitted it.

## Data flow

1. Phase 7 identifies Form B from the plan's Pre-Requisites section.
2. The execution-contract preparation path calls `emitObjectsManifest` with
   `classifyDependencies: true` even though object creation is not required.
3. The classifier writes the existing aggregate schema with empty object arrays when appropriate.
4. Contract assembly receives two independent facts:
   - plan-level object-fixture requirement: `false`;
   - dependency-classification status plus classifier scenario dependencies and typed
     prerequisites.
5. Schema validation rejects any P0/P1 campaign whose dependency disposition is still `unbound`.

Legacy callers that use `emitObjectsManifest` only to decide object creation retain the current
Form-B skip unless they explicitly request dependency classification.

Binding precedence remains compatible and deterministic:

1. An exact-title `scenario_dependencies[]` row wins.
2. Otherwise, exact-title membership in a typed prerequisite's `scenarios[]` derives a `bound`
   disposition. This preserves older classifier aggregates.
3. Otherwise, a Phase 7 run whose classification was requested resolves `unbound`; only a legacy
   `not_requested` caller may retain the old plan-level Form-B `none_required` fallback.

A plan with no Pre-Requisites section is malformed, not Form B. It returns
`fixturesRequired: null` and `dependencyClassification: failed`; Phase 7 remains fail-closed and
does not reinterpret the absence as an object-free declaration.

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

Then add one behavior at a time through the same public seam:

- explicit Form-B classifier `none_required` promotes;
- classifier failure or malformed/missing output leaves P0/P1 `unbound` and writes no final plan;
- an unresolved `{kind, name}` reference stays `unbound`;
- a missing Pre-Requisites section is not treated as Form B;
- the existing spawn-propagation test remains green; and
- legacy callers that omit `classifyDependencies` retain the Form-B no-dispatch behavior.

## Rejected alternatives

- **Block every Form-B P0/P1 campaign.** Safe but breaks valid object-free plans that can be
  classified explicitly.
- **Infer dependencies from scenario prose.** Rejected because it recreates the guessing that the
  typed classifier contract removed.

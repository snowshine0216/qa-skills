# Plan: Form-B typed dependency classification

## Context

The approved design is
`docs/superpowers/specs/2026-08-01-form-b-typed-dependency-classification-design.md`.
Today `emitObjectsManifest` skips Form-B plans, while
`scenarioDependencyBinding.mjs` converts `fixturesRequired=false` into plan-wide
`dependency_binding: none_required`. This prevents Phase 7 from binding typed non-object
prerequisites and can let a P0/P1 campaign promote without the classifier-owned disposition.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Classifier trigger | Add opt-in `classifyDependencies` to the existing emitter | New dependency-only artifact/agent path | Medium |
| State model | Keep `fixturesRequired` separate from `dependencyClassification` | Infer classification success from file presence | Medium |
| Compatibility | Legacy emitter/builder callers keep current defaults | Globally classify every Form-B call | Low |
| Binding precedence | Explicit scenario row, then exact-title prerequisite fallback | Require only new explicit rows | Medium |
| Failure behavior | Missing/malformed/failed classification stays `unbound` | Fall back to Form-B `none_required` | High |

## Assumptions & open questions

- The operator approved the design on 2026-08-01.
- The existing `objects_to_create.json` aggregate remains the authority for typed dependencies.
- No open questions block implementation.

## Out of scope

- Changing the classifier schema or introducing a second dependency artifact.
- Inferring dependencies from scenario prose outside the classifier.
- Addressing the two non-blocking trace P1 findings from the ship review.
- Starting the replacement Arm A before this branch is shipped and merged.

## Steps

1. Add one Phase 7 integration tracer test: a Form-B risk plan whose classifier emits an account
   prerequisite must retain `fixture_binding: none_required` and produce a bound typed dependency.
   Run it and capture the expected pre-fix failure.
2. Add the minimal opt-in classification/status plumbing through `objectsManifestEmitter.mjs`,
   `executionContractEmission.mjs`, `executionContractBuilder.mjs`, and
   `scenarioDependencyBinding.mjs`; run the tracer test to green.
3. Add negative behaviors one at a time: explicit Form-B `none_required`; classifier failure or
   malformed/missing output; unresolved typed reference; missing Pre-Requisites; legacy no-dispatch
   compatibility. Run each test red then green before adding the next.
4. Refactor only if duplication or unclear state flow remains, keeping pure transformation separate
   from the classifier I/O edge.
5. Update the durable repair handoff with implementation and verification evidence, then resume the
   ship workflow through PR creation and the operator-authorized merge to `main`.

## Verification

**Automated verification — blocking**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Form-B emitter and dependency resolver | `npx vitest run skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.test.mjs skills/qa-plan-orchestrator/scripts/test/execution/scenarioDependencyBinding.test.mjs` | Exit 0 |
| A2 | Phase 7 contract promotion | `npx vitest run skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs skills/qa-plan-orchestrator/scripts/test/execution/` | Exit 0 |
| A3 | Regression ratchets | `npm run ratchet:qbt && npm run ratchet:qpo && npm run ratchet:trace` | Exit 0 |
| A4 | Repository suite | `npm test` | All four repository gates pass |

**Eyeball verification:** none — this is an internal execution-contract invariant with no visual
surface; the replacement Arm-A dashboard pass remains the later end-to-end acceptance.


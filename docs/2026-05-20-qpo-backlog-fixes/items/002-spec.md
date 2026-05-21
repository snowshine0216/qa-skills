# Item 002 — Phase 4b canonical layers + fixture-name whitelist

**Source:** `docs/superpowers/backlog/2026-05-20-qa-plan-orchestrator-e2e-findings.md`
**QPOs:** QPO-7, QPO-8

## Goal

1. Make the Phase 4b prompt explicit that every canonical top-layer MUST appear in the output even when evidence is thin (emit a stub or an explicit out-of-scope justification), so the agent cannot accidentally omit `Compatibility` and trigger a "Canonical top-layer is missing" validator failure.
2. Resolve the fixture-name lifecycle conflict where `FX_MultiPageDashboard` / `USR_DashboardDesigner` / `ENV_LibraryWeb2607` etc. were declared in `## Pre-Requisites` but rejected by the camelCase heuristic at leaf depth — then stripped by the dead-fixture sweep because they weren't referenced. Solution: whitelist tokens matching the fixture-name convention in the validator.

## Acceptance criteria

1. Phase 4b prompt enumerates each mandatory canonical layer with a one-line rationale and explicitly states "emit a stub scenario or `## Out of Scope / Assumptions` justification — never omit" (QPO-7).
2. `references/phase4b-contract.md` mirrors the same enumeration + stub guidance.
3. `hasCamelCaseImplementationToken` in `qaPlanValidators.mjs` no longer flags fixture-pattern tokens (e.g. `FX_MultiPageDashboard`, `USR_DashboardDesigner`, `PV_RemoveControl_Single`, `ENV_LibraryWeb2607`) at leaf depth. The fixture pattern is `^[A-Z]{2,}(_[A-Za-z0-9]+)+$` — two-or-more uppercase chars, then one-or-more underscore-prefixed parts.
4. Phase 4a prompt language clarifies that fixture-name tokens (matching the fixture pattern) are permitted at leaf depth alongside subcategory titles — they no longer need to be paraphrased into role descriptions (a softening of the existing "describe fixtures by role" guidance which conflicted with the dead-fixture sweep).
5. New unit tests cover the fixture-name allowlist in `validateExecutableSteps` and the camelCase helper.
6. Existing `stripDeadFixtures` behavior is preserved — rows are kept when their name appears anywhere in the draft body.
7. `npm test` is green; phaseDescriptions snapshot regenerated.

## Non-goals

- Changing the dead-fixture sweep algorithm (the existing implementation already keeps referenced rows).
- Touching phase 4a's metadata/Pre-Requisites table rules (item 001 done).
- Phase 5a rubric edits (item 004).

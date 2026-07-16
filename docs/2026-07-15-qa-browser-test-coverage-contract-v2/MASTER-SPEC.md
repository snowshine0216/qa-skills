# MASTER-SPEC — qa-browser-test coverage-contract v2

**Run:** `docs/2026-07-15-qa-browser-test-coverage-contract-v2/`
**Mode:** spec (single feature, N=1). Input spec = the approved plan-template design doc.
**Authoritative inputs (LOCKED — do not redesign):**

- Plan: [`docs/superpowers/specs/2026-07-15-qa-browser-test-applies-iterates-consumption-plan.md`](../superpowers/specs/2026-07-15-qa-browser-test-applies-iterates-consumption-plan.md)
- ADR: [`docs/adr/0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md`](../adr/0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md)
- Domain vocabulary: [`CONTEXT.md`](../../CONTEXT.md) (v2 glossary lines ~118-248, 271-272)

## Goal

Introduce a version-2 coverage contract for `skills/qa-browser-test`: every master-mode
browser surface receives exhaustive AI execution of declared `Iterates:` values; secondary
modes receive honest fixture-group parity canaries with automatic diagnostic/full expansion;
every value has a stable, evidence-backed progress record. No coverage is silently dropped,
assigned to a human, or inferred from a weighted score.

## IN scope (N=1 — one cohesive feature, one implementation branch)

| id  | title | disposition |
|-----|-------|-------------|
| 001 | qa-browser-test v2 coverage-contract (approved plan Tasks 1–10) | IN |

The feature's 10 approved tasks are **sequential phases of one feature** (grammar → Stage-2
bindings → immutable manifest → v2 projection → gate/review → journal/result → scheduler →
reporting → agent mirrors → e2e). They are implemented in order inside item 001 via
`superpowers:subagent-driven-development` (one Sonnet subagent per task, TDD). They are NOT
independently shippable — Task 3's manifest is inert without Tasks 4–5 — so they land as ONE
feature branch / ONE PR, per the plan's `Implementation branch:` line.

## OUT of scope

Per the approved plan's "Out of scope" section (verbatim authority):
- QPO drafting / vocabulary / spine / validator / golden-oracle changes.
- Desktop/native-mobile AI adapters (Workstation, Developer, iOS, Android).
- Automatic migration of partially executed v1 runs.
- Human assignment or fake completion of unsupported execution units.
- Fuzzy fixture / dimension / value / Surface-coordinate / mode matching.
- Cross-dimension Cartesian products unless the source plan declares an interaction.
- Automatic sampling/truncation of master-mode coverage for runtime/cost.
- Filing Jira/GitHub tickets for product defects.

## Locked decisions (NOT to be revisited)

Plan D1–D10 and ADR 0024 decisions 1–12 are approved and immutable. The implementation plan
(items/001-plan.md) expands these into executable TDD steps; it must not alter any locked
decision, the locked domain contract, the task list, or the file targets.

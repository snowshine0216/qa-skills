# Feature behavior models (TLA+) are not adopted for QA plans for now; Lean is rejected

## Status

Accepted, 2026-11-24 (proposed 2026-11-23). The owner accepted it with an amendment: the "Revisit when"
work is started now as Phase 1B of the plan, and a new ADR will supersede this one if the blind backtest passes.
Evidence: [Phase 0 results](../plans/2026-11-23-formal-coverage-phase0/results.md).

Update 2026-11-24: the revisit work ran (Phase 1B). B4 passed 2 of 3 on sealed escapes. [ADR 0058](0058-report-working-instance-base-model.md)
(Proposed) would supersede this ADR once the owner accepts it.

## Context

The 2026-11-23 plan proposed an optional TLA+ model per stateful feature. Its arrows would be a
deterministic transition-coverage list, and TLC's deadlocks and rule breaks would become plan questions.
Phase 0 backtested this on BCIN-152 with a blind modeler working from pre-escape sources.

## Decision

Do not add a behavior-model step to `qa-test-plan`. The model did find real requirement gaps (an unspecified
unsaved-DE state, a Jira-versus-owner conflict, missing undo and pause rules). It also exposed nine uncovered
arrows in the r1 case list. But it could not reach the escaped defect: the BCFR-6858 path depends on
template editing, a host-editor capability that feature sources never describe. A model built from feature
sources models the feature, not the product state around it.

Lean is rejected. It proves facts about Lean definitions; our product is black-box. TLC's bounded check
covers UI state models, and a JS reference oracle with property tests covers numeric rules more cheaply.
Revisit Lean only for a feature whose oracle is a mathematical rule that must hold at every size.

## Revisit when

A shared base model of the report working instance (template edit, execute, pause/resume, undo, save,
close) is written once and feature models build on it, **and** a blind backtest against a different past
escape reaches the escape path.

## Consequences

The coverage guide's prose lenses (prior session state, mode-state bank) remain the only control for this
bug class. The pstack `statechart` skill and TLC stay installed for ad-hoc requirement checks by hand.

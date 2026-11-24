# Adopt the report working-instance base model for stateful report features (optional), after contract fixes

## Status

Accepted, 2026-11-24 (owner decision D7). Supersedes [ADR 0056](0056-feature-behavior-models-not-adopted.md). Evidence: [B4 results](../plans/2026-11-24-formal-coverage-base-model/b4-results.md),
[base model](../../skills/qa-test-plan/references/models/report-editor/README.md).

## Context

ADR 0056 stopped feature-only behavior models: a model built from feature sources cannot reach escapes that run
through host-editor state. Its revisit condition was a shared base model of the report working instance plus a
blind backtest on different escapes. Phase 1B built the base from cited guides, public docs and 15 live probes. B3
reached the BCFR-6858 path that Phase 0 could not. B4 then passed its pre-registered threshold on sealed escapes
(2 of 3, plus the bonus alternate), with a clean contamination audit.

## Decision

For a stateful Library report feature, `qa-test-plan` may write a **feature module on the base model** instead of
a standalone model. The module adds only the feature's own actions; template, execute, undo, save and close come
from the base. The plan's coverage contract lists the **base × feature arrows** (feature actions taken from base
states such as "unsaved template change executed") and maps each to a case or a disposition. TLC rule breaks become
Open questions or alignment rows, as before.

What it is for: reachability and coverage of state combinations, and requirement questions. It is **not** a bug
detector. In B4 no blind rule broke on its own escape path.

Before the skill step ships, the base contract must close the gaps B4 found: a feature veto on base actions, template
objects with a source binding separate from the save target, and hooks for prompt answers and save options. The base
also carries its build stamp, and its probes are rerun when the Library build changes.

Lean stays rejected, as in ADR 0056.

## Revisit when

- A feature module costs more than its review time in practice (measured in Phase 3), or
- two consecutive escapes in this family are not reachable on the base even after the contract fixes, or
- the base cannot be kept current with the product (probes go stale for more than one release).

## Consequences

The base lives in `skills/qa-test-plan/references/models/report-editor/` (since 2026-11-24 the `report-editor`
entry of the base registry, `models/registry.json`) and is versioned with a build stamp. Feature modules and their
coverage tables live in the plan folder. One new script (the base × feature coverage check, TDD) and one
reference doc are added; the trigger stays "stateful features only" (D4). Dashboards need their own base.

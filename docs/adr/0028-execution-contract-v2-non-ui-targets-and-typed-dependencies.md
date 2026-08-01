# Execution-contract v2 models non-UI targets and typed scenario dependencies

## Status

Accepted — 2026-08-01.

## Context

Execution-contract v1 required every campaign to carry a UI-shaped `master` and treated the
plan-wide Pre-Requisites form as the dependency decision for every scenario. The BCIN-8194 Arm A
run exposed both limits: explicit Admin REST/manual campaigns had no honest Applies-to coordinate,
and P0/P1 scenarios backed by accounts, environments, builds, or manual tools remained unbound
because only strategy objects reached the contract builder.

Adding fake surface coordinates would corrupt ADR 0015's bounded UI surface registry. Moving
accounts or environments into `strategy_objects` would corrupt prerequisite typing. Both defects
therefore require a contract change rather than data relabelling.

## Decision

1. New sidecars use `execution_contract_schema_version: 2`. Readers accept v1 and v2; unknown
   versions and present-invalid sidecars continue to fail closed.
2. Every v2 campaign carries `execution_target`, tagged as either a `surface` with its selected
   coordinate or an explicit non-UI `route` without a fabricated surface.
3. `master` remains a compatibility projection for surface targets and is `null` for route
   targets. Browser coverage remains version 3.
4. Every v2 campaign carries a `dependency_binding` with status `bound`, `none_required`, or
   `unbound`, typed prerequisite references, and a reason.
5. Classifier output may bind scenarios to both `strategy_objects` and
   `environment_prerequisites`. An explicit per-scenario `none_required` is the only Form-A path
   that claims a scenario needs no dependency. P0/P1 `unbound` remains promotion-blocking.
6. Phase 6 rejects P0/P1 scenarios that declare neither an Applies-to coordinate nor an explicit
   route. Phase 7 validates typed dependency resolution after classifier materialization and
   before promotion.

## Consequences

- Existing v1 sidecars remain readable and keep their UI-master and fixture-binding rules.
- A v2 campaign may have `fixture_binding: unbound` while its typed dependency binding is valid,
  because its dependency can be an account, environment, build, locale, or manual tool.
- Manual-gate ownership remains a separate human accountability boundary; this ADR does not
  infer or reuse an owner.
- Downstream consumers preserve the tagged target and dependency binding in their execution
  view instead of re-inferring either from Markdown.

## Rollback

Stop emitting v2 but retain the dual-version reader. Already emitted v2 sidecars must stay
readable; they must never be down-converted by inventing a surface or retyping a prerequisite.

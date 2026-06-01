# MASTER-SPEC — matrix-schema-consume

**Mode:** spec (single feature, N=1)
**Source:** `docs/superpowers/specs/2026-06-01-sub-object-v1-matrix-consumption-design.md`
**Date:** 2026-06-01

## Scope

| # | Item | Scope | Rationale |
|---|------|-------|-----------|
| 001 | Teach qa-browser-test + agents to consume the `sub-object-v1` matrix schema | **IN** | The whole feature. Central `subObjectV1.mjs` adapter + per-stage routing + 3 agent docs + status-reconciliation lint + docs. |

No OUT-scope items (single-feature spec mode). See `SKIPPED.md` (empty).

## Out-of-scope (explicitly deferred, per the design spec §10)

- Live browser recipe-discovery for Parameter Selector target-bind, Selector Panel
  source-bind, Form Panel commit (remain accurately flagged in the schema).
- Re-introducing the atomic/composite two-file model.
- Generalizing beyond `sub-object-v1` (legacy + matrix only; adapter keys off
  `schema_version`).

These are constraints on item 001, not separate items.

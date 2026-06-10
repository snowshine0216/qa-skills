# MASTER-SPEC — qa-browser-test Plan C (sessions + scheduler + executor wiring + live adapter)

**Mode:** spec (single feature; user authored the spec via the R4 design + handoff + verification verdict)
**Date:** 2026-06-10
**Driver:** Continue qa-browser-test Phase 1. Plan A (detection core, v0.15.14.0) and Plan B (parallel-safety
contracts, v0.15.15.0) are merged to `main`. Plan C wires them into live execution.

## Scope classification

| # | Item | Status | Rationale |
|---|------|--------|-----------|
| 001 | **Plan C — sessions + scheduler + executor wiring + live capability adapter** | **IN** | The explicit, fully-specified next milestone. Consumes already-merged Plan-A/B primitives; design grilled through R4 + real-data verification. See `items/001-spec.md`. |

No OUT items at the backlog level (single feature). Within item 001, the following are **non-goals** (deferred
by design, documented in `items/001-spec.md` → Non-goals): live-golden T2 / 5-lane equivalence (blocked on a
pinned defective MSTR build — verification item #5), C1 invariant oracle + persistence probe (Phase 2), Plan D
eval harness, Stage-9 `--file-defects`, incremental `commitUnit`, QPO `operation_class`.

## Source-of-truth design docs

- `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` (§6.1 = Plan C)
- `docs/2026-06-10-qa-browser-parallel-safety/HANDOFF.md` (Plan-B→C handoff; primitives Plan C consumes)
- `docs/2026-06-10-qa-browser-defect-detection/verification/VERIFICATION-VERDICT.md` (real-`playwright-cli` findings)
- `TODOS.md` → deferred review nits (5 nits + Amendments A & B)

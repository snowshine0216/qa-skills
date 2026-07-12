# MASTER-SPEC — qa-plan-orchestrator structural coverage

**Mode:** spec (single-task; degenerate N=1)
**Run started:** 2026-07-11
**Input:** `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md` (user-authored, grilled 2026-07-10; copied verbatim to `items/001-spec.md`)

## Scope

| ID | Item | Scope | Rationale |
|----|------|-------|-----------|
| 001 | qa-plan-orchestrator structural coverage, dedup, and refine (spec §1–§6, rollout ①–⑥) | IN | The entire approved spec is one feature; the 6 rollout steps are independently-shippable steps of one design, not separate backlog items. Implementation plan will sequence them ①–⑥. |

No OUT items. `SKIPPED.md` is empty.

## Key spec facts (for a fresh session)

- Driving incident: BCIN-8337 (88-scenario plan, ~25% duplicates, missing whole coverage dimensions).
- Six components: §1 UX preflight gate (phase 0.5), §2 coverage spine resolver (phase 2.5), §3 matrix scenarios + priority budget, §4 validator rework + duplicate gate, §5 `--refine` verb, §6 benchmark golden oracle.
- Rollout order (each independently shippable): ① XF retrieval bugfixes + Figma preflight ② matrix grammar + parseQaPlan extension + budget ③ validator rework + duplicate gate ④ coverage spine resolver ⑤ `--refine` verb ⑥ benchmark wiring.
- Acceptance (spec §6): regenerated BCIN-8337 plan covers previously-missing dimensions, duplicate rate <5%, comparable or smaller size; `--refine` idempotent; §8.2 one-time decisions concluded in the implementation summary.
- Supporting docs already on the feature branch: ADR 0012/0013/0014/0015, `skills/qa-plan-orchestrator/references/surface-coordinates.md`, CONTEXT.md glossary terms.

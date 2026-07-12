# Scenario matrix via Applies-to line; parser lenient, orchestrator validates vocabulary

A `qa-plan-orchestrator` scenario MAY declare, as its **first level-3 line**, a surface×mode
applicability matrix: `Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring`.
`skills/qa-browser-test/scripts/lib/parseQaPlan.mjs` recognizes `/^Applies to:/` on the first
step line and pops it out of `steps` into `matrix: [{surface, mode}]`; qa-test-planner expands
matrix rows into per-surface execution units in `test_progress.md`. Roll-up scenarios
("behaves consistently across surfaces") are **banned** by the 4a/4b contract — the matrix is
the roll-up. The surface/mode vocabulary is **closed per run**: the coverage spine's
`platform_matrix` is the authoritative token set, the 4a/4b contract requires verbatim use,
and a phase-6 QPO validator hard-fails any Applies-to token not in the matrix. **Amended by
ADR 0015:** `platform_matrix` is an enumerated `[{token, modes, def}]` menu of fully-qualified
**Surface coordinates** (platform + object + variant baked into one `-`-joined token),
validated by `(token, mode)` tuple membership and *selected from* the
`references/surface-coordinates.md` registry — the examples above use that grammar. The parser
itself stays **vocabulary-agnostic** (parses any token, splitting only on the single `/` and
treating the surface as an opaque blob). Matrix rows whose Surface coordinate's platform (the
token's first `-`-segment) is outside qa-test-planner's browser-executable platform allowlist
(Workstation, Developer, iOS, Android) expand into **manual execution units**
(`execution: manual`): visible, counted in coverage, listed in a Manual Execution section of
the run report, never dispatched to a browser lane.

## Why an Applies-to line (not per-surface scenario duplication)

Per-surface restating is the dominant duplicate generator the design exists to kill
(BCIN-8337: ~25% duplicate rate, per-surface scenarios re-run wholesale by "consistent across
surfaces" roll-ups). Stating the behavior once and declaring where it must pass is the dedup
win itself — duplicating at authoring time and deduping later is the failure mode, not a
design option. The named fallback (per-surface duplication **at planning time only**, plan
document stays deduped) remains live per spec §8.2 until rollout step 2 proves the primary:
the decision criterion is qa-test-planner expanding matrix rows into correct per-surface
execution units on the BCIN-8337 fixture without corrupting step parsing, and the
implementation summary must conclude the bet with that evidence.

## Why parser-lenient / validator-strict (not a shared enum or normalization)

qa-browser-test must not depend on QPO run artifacts — a parser that validates against
`coverage_spine.json` couples the two skills and breaks plans authored outside QPO. A global
fixed enum in shared code puts product surface names where the forbidden-tokens guard
patrols, and every new surface becomes a code change. Fuzzy normalization at expansion time
("Dashboard modern grid" ≈ "Dashboard-modern-grid") violates the repo's anti-fuzzy binding
principle (deterministic, never by similarity). Strictness therefore lives at the one point
that owns the vocabulary — the QPO phase-6 validator — and drift is a plan-generation hard
failure, never an execution-time surprise.

## Consequences

- **Backward compatible.** Plans without matrix lines parse exactly as today; the grammar is
  additive and the parser change is a single first-step-line check.
- **Three consumers, one authority.** Parser (syntax), qa-test-planner (expansion +
  browser allowlist), phase-6 validator (vocabulary) — only the validator knows the legal
  token set, so vocabulary evolution is a spine-side concern.
- **Non-browser legs are neither dropped nor fake-blocked.** Manual execution units keep
  iOS/Android/Workstation coverage visible in run accounting without dispatching
  permanently-blocked scenarios.
- **The grammar line format freezes at rollout step 2** (spec §8.2): chosen placement,
  fixture evidence, and the frozen format must appear in the implementation summary.

Full design: `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md` §3;
glossary: `CONTEXT.md` — "Scenario matrix", "Manual execution unit".

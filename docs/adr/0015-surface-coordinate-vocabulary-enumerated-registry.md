# Platform vocabulary is an enumerated registry of fully-qualified Surface coordinates, validated by tuple membership

The coverage spine's `platform_matrix` — the closed per-run vocabulary an `Applies to:`
line must draw from (ADR 0012) — is **an enumerated menu of fully-qualified Surface
coordinates**, not two independent `{surfaces, modes}` axes. Each entry is
`{token, modes, def}`: a `token` naming exactly one testable rendering surface, its legal
`modes` subset, and a one-line `def` gloss. The phase-6 QPO validator hard-fails any
`Applies to:` pair `(token, mode)` unless the token is present **and** `mode ∈ token.modes`
— **tuple membership**, evaluated deterministically with no fuzzy normalization.

## Why not the two-axis `{surfaces, modes}` shape

The original shape conflated two different things under "surface": the delivery **platform**
(Library, BI-Web, Workstation) and the **object/container** type (Report, Dashboard,
Visualization). `["Report", "Dashboard-modern-grid", "BI-Web"]` puts an object, an object
sub-type, and a platform on one axis, so `Report/authoring` and `BI-Web/authoring` are not
parallel coordinates — one omits the platform, the other omits the object. Strict membership
on an ill-defined axis is the actual disease behind "the validator is too stringent": a
*correct* coordinate the drafter means can't be expressed, so it's rejected. The two-axis
cross-product also **cannot forbid nonsense** (`Workstation/consumption`,
`BI-Web/authoring`), **cannot express single-mode surfaces** (Workstation is authoring-only),
and **cannot express nesting** (a visualization inside a dashboard, a filter inside a report).

Fully-qualified tokens with per-token `modes` fix all four: platform + object + render
variant are baked into one opaque `-`-joined token; only legal `(token, mode)` tuples are
ever enumerated, so phantom pairs simply don't exist on the menu.

## Token grammar

`<Platform>-<Object>[-<SubObject>[-Variant]]` — PascalCase segments, `-`-joined,
**open-ended depth**, no `/` and no spaces. Render variants (ModernGridViz vs
ClassicGridViz, new vs old editor) live in the **object path**, never in `mode`; `mode` is a
frozen product-agnostic binary `authoring | consumption`. `/` is reserved solely as the
surface↔mode separator on the `Applies to:` line, so `parseQaPlan.mjs` (ADR 0012) splits on
the single `/` and treats the surface as an opaque blob — it never parses the internal `-`
structure, and qa-browser-test stays decoupled from QPO run artifacts. qa-test-planner keys
its browser-executable **platform** allowlist on the token's first segment alone (Library +
BIWeb → browser; Workstation, Developer, iOS, Android → manual execution unit). Platform
segments are hyphenless — the product's "BI-Web" becomes the `BIWeb` segment, since `-` is
the token delimiter, so the allowlist matches the literal first segment.

## Selected-from registry, never invented

`references/surface-coordinates.md` is the canonical, product-specific registry of every
known Surface coordinate — the source of truth for token grammar, legal `modes`, and `def`.
It is guard-exempt and editable without code, like the interrogation-taxonomy values. Phase
2.5 **selects** the feature's subset by evidence and copies `{token, modes, def}` verbatim
into `platform_matrix` with `provenance`; the 4a/4b drafter then **selects from that menu**.
Two selections, zero inventions — the `def` a drafter reads is the same every run, so token
drift is impossible and "how does the LLM know how to define them?" becomes "it reads the
registry." A genuinely-new surface may be emitted `registry_status: novel` + provenance
(unblocked, flagged for promotion into the registry — the same accretion pattern as
`parity-map.json`).

## Off-menu handling: Case A self-heals, Case B escalates three ways

A phase-6 hard-fail splits by cause. **Case A** (drafter deviated from the menu — typo,
casing, a mode not in the token's set) self-heals in the refactor→re-validate loop, bounded
by the attempts cap. **Case B** (the behavior genuinely needs a coordinate not on the menu —
a "spine too narrow" signal) cannot self-heal, because phase 6 never mutates the
phase-3-owned spine; it escalates via a three-way interactive prompt:

- **ADD** — record in `coverage_spine.json.operator_overrides.added` (+ promote a new
  surface into the registry); re-run 2.5/3 with the widened matrix.
- **REJECT** — vocabulary stands; strip the coordinate (dispose the scenario `out-of-scope`
  if it was the only one), audited in the coverage-preservation audit; persist to
  `operator_overrides.excluded` so re-runs auto-strip without re-prompting. No re-run needed.
- **DEFER** — record `unconfirmed` + PROVISIONAL nag; resolve later via `--refine`. A DEFER
  is *not* a settled decision — it is never written to `operator_overrides`, so it may
  re-surface on a later regen until resolved; only ADD/REJECT are guaranteed not to re-prompt.

Phase 2.5 **merges `operator_overrides` forward on every regen**, making spine regeneration
idempotent w.r.t. operator decisions. `added` and `excluded` are **disjoint by construction —
the later operator decision wins**: a REJECT of a previously-added coordinate evicts it from
`added` (and an ADD of a previously-excluded one evicts it from `excluded`), so the merge
never yields a coordinate that is simultaneously live vocabulary and out-of-scope.
Non-interactive runs auto-DEFER — no silent drop.

## Consequences

- **Backward compatible with ADR 0012's parser contract.** The `Applies to:` line grammar
  and parser-lenient/validator-strict split are unchanged; only the vocabulary *object* the
  validator checks against changed shape. 0012 is amended for stale examples and points here.
- **Phase 2.5 is no longer a pure function of evidence** — it carries `operator_overrides`
  (and registry promotions) forward. This matches the design's existing accretion mechanics
  (parity-map, PROVISIONAL clearing) and keeps the spine's state in one artifact.
- **Executability is a platform property, not per-token.** You cannot mark one
  `Workstation-*` surface automatable while the rest are manual — accepted, because there is
  no browser lane for a desktop client regardless of object, and per-token executability
  would force the QPO→qa-browser-test coupling ADR 0012 forbids. Corollary: adding a *new
  browser-executable* platform is not fully code-free — the registry entry makes it valid
  vocabulary, but qa-test-planner's browser allowlist is a positive allowlist (unknown first
  segment → manual), so routing the new platform to a browser lane needs a one-line planner edit.
- **Tokens are self-describing; downstream needs no registry.** qa-test-planner expands an
  execution unit from the token's segments alone — an absent variant segment means the
  default/current variant (e.g. new editor, not `-OldEditor`). The registry `def` serves the
  QPO drafter's selection and is never required by qa-browser-test, preserving the decoupling.
- **A new reference artifact to seed and maintain** (`references/surface-coordinates.md`),
  seeded recurring-core (Library/BIWeb/Workstation/Developer/iOS/Android × Report/Dashboard/
  Document/GridViz), long tail filled by accretion.

Full design: `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md` §2–§3;
glossary: `CONTEXT.md` — "Surface coordinate", "Scenario matrix", "Coverage spine", "Manual execution unit";
amends: ADR 0012.

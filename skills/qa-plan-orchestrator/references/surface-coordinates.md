# Surface-coordinate registry

The canonical, product-specific registry of every known **Surface coordinate** — a
fully-qualified token naming exactly one testable MicroStrategy rendering surface. This
file is the **source of truth** for token grammar, legal `modes`, and the human `def`
gloss. It is guard-exempt (exempt from the forbidden-tokens guard) and editable without a
code change, exactly like the interrogation-taxonomy *values*.

## How it is used

1. **Phase 2.5 (spine resolver) SELECTS**, not invents. Driven by evidence (legacy
   capability matrix, sibling QA plans, ACs, taxonomy backstop), the resolver copies the
   subset of coordinates this feature needs — `{token, modes, def}` verbatim — into
   `coverage_spine.json.platform_matrix`, attaching per-coordinate `provenance`. It never
   authors token strings or defs from scratch.
2. **Phase 4a/4b (drafting) SELECTS from the per-run menu.** The drafter picks coordinates
   for each scenario's `Applies to:` line from `platform_matrix`; it reads `def` to know
   what each means. Two selections, zero inventions: registry → per-run menu → scenario.
3. **Phase 6 (validator) checks tuple membership.** Every `Applies to:` pair
   `(token, mode)` must appear in `platform_matrix` with `mode ∈ token.modes`. Exact
   string match, deterministic, no fuzzy normalization.

## Accretion (novel → promotion)

If a feature genuinely needs a coordinate not in this registry, the resolver may emit it
into `platform_matrix` flagged `registry_status: novel` + provenance — unblocked, but
marked a candidate for promotion here. A novel coordinate confirmed once (operator ADD in
the Case-B prompt, or `--refine`) is promoted into this file and becomes a permanent
entry — the same accretion pattern as `parity-map.json`.

## Token grammar

`<Platform>-<Object>[-<SubObject>[-Variant]]`

- PascalCase segments, `-`-joined, **open-ended depth**, no `/` and no spaces.
- **Platform** — delivery client (Library, BIWeb, Workstation, Developer, iOS, Android).
  Hyphenless: the product name "BI-Web" becomes the `BIWeb` segment, since `-` is the token
  delimiter and qa-test-planner's browser/manual allowlist matches the literal first segment.
- **Object / sub-object** — container (Report, Dashboard, Document, GridViz…).
- **Variant** — render variant that behaves differently (ModernGridViz vs ClassicGridViz,
  new vs old editor). Variants live in the token path, **never in `mode`**.
- **`/` is reserved** solely as the surface↔mode separator on the `Applies to:` line
  (`Library-Report/authoring`); it never appears inside a token.

Genericity is expressed by a scenario listing **multiple** coordinates on its `Applies to:`
line — the matrix is the roll-up. There is no vague "generic grid viz" token; always pick
concrete surfaces.

## `mode`

Frozen product-agnostic binary: `authoring | consumption`. Each token declares its legal
subset (singletons allowed). No wildcard — a behavior in both modes lists both explicitly.
Any interaction context beyond author/consume is modeled as a token-path **variant**, not
a new mode value.

## Seed (recurring core)

Seeded with the surfaces that recur across most features; the long tail fills in via
accretion. Only concrete, most-specific surfaces are listed.

### Library (modern web)

| token | modes | def |
|---|---|---|
| `Library-Report` | authoring, consumption | Grid report opened in the Library web app |
| `Library-Dashboard` | authoring, consumption | Dashboard (dossier) shell in Library web — chapters, pages, dashboard-level filters |
| `Library-Dashboard-ModernGridViz` | authoring, consumption | A modern-grid visualization inside a Library dashboard |
| `Library-Dashboard-ClassicGridViz` | authoring, consumption | A classic-grid visualization inside a Library dashboard |
| `Library-Document` | consumption | RS Document viewed in the Library web app |

### BI-Web (classic mstrWeb)

| token | modes | def |
|---|---|---|
| `BIWeb-Report` | consumption | Grid report run in classic mstrWeb |
| `BIWeb-Document` | consumption | RS Document viewed in classic mstrWeb |

### Workstation (desktop authoring client)

| token | modes | def |
|---|---|---|
| `Workstation-Report` | authoring | Report edited in the Workstation desktop client (new editor) |
| `Workstation-Dashboard` | authoring | Dashboard edited in the Workstation desktop client (new editor) |

### Developer (legacy parity reference)

| token | modes | def |
|---|---|---|
| `Developer-Report` | authoring, consumption | Report designed/run in the MSTR Developer desktop client — legacy parity baseline (same parity role as BI-Web) |

### Mobile (Library apps)

| token | modes | def |
|---|---|---|
| `iOS-Dashboard` | consumption | Dashboard viewed in the Library iOS app |
| `iOS-Document` | consumption | RS Document viewed in the Library iOS app |
| `Android-Dashboard` | consumption | Dashboard viewed in the Library Android app |
| `Android-Document` | consumption | RS Document viewed in the Library Android app |

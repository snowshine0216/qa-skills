# Interrogation taxonomy

The fixed backstop question-set the phase-2.5 spine resolver applies to EVERY feature
regardless of feature type (CONTEXT.md "Interrogation taxonomy"). Ownership split: the
**axes** below are product-agnostic and enumerated in skill code (`coverageSpine.mjs`); the
**values** under each axis are product-specific and live HERE — guard-exempt, editable
without a code change. Feature-specific couplings (e.g. subtotal×hierarchy) are NOT axes —
they are declared per-feature in the spine's `interactions` array (ADR 0013).

## Axes and their MicroStrategy values

| Axis | Values (product-specific) |
|---|---|
| Data types | Integer, Long, Float, Double, Big Decimal, Date, DateTime, Time, Text, HTML |
| Object types | derived metric, metric (OP), derived attribute, custom group, multi-form attribute, consolidation |
| Structure permutations | flat grid, cross-tab, hierarchical (nested), subtotaled, with-page-by |
| Render modes | incremental fetch, outline compact, outline standard, threshold formatting |
| Settings & persistence | default setting, changed setting persisted across reopen, checkbox default/persistence |
| Platform legs | Library (Report / Dashboard-ModernGridViz / Dashboard-ClassicGridViz / Document), BI Web (Report / Document), Workstation (new editor / old editor), Developer, iOS, Android |

The resolver reads these VALUES as the backstop when neither the legacy capability matrix nor
sibling QA plans supply a dimension. Update the values here as the product evolves.

## Conditional mode-state bank

Task 3 (risk-vector contract): a CONDITIONAL bank of recurring mode/state interactions —
the diagnosis-baseline misses were interaction-shaped states nobody named (e.g. outline
mode × hierarchical checkbox toggle × actual sort behavior; search → folder switch;
empty folder → Tree → Flat). The resolver consults this bank for EVERY feature, even
when no defect or PR names the state, but emits ONLY the entries whose `applies_when`
predicate matches the feature's evidence. This is conditional taxonomy input, never
unconditional checklist expansion — an entry that does not apply is omitted, not padded in.

| state | applies_when | canonical transitions to probe |
|---|---|---|
| `outline` | feature touches a grid/report surface that supports outline render modes | enter/exit outline; toggle a hierarchical option while in outline and assert the ACTUAL behavior (e.g. sort still executes), not just the checkbox state |
| `subtotal-visibility` | feature reads, changes, or renders subtotal settings or subtotaled structures | subtotal `None` vs visible; hidden subtotal × option visibility in menus/dropdowns |
| `empty-container` | feature enumerates or renders container contents (folders, panels, lists) | empty container → populate → re-render; view-mode switch while empty (e.g. empty folder → Tree → Flat) |
| `search-active` | feature has a search/filter affordance over navigable content | search → navigate away (e.g. folder switch) → return; assert stale-result handling and restored context |
| `view-mode-toggle` | feature offers ≥2 presentation modes of the same data (Tree/Flat, grid/outline, modern/classic) | toggle mode with state applied (selection, sort, filter) and assert carry-over or a documented reset |
| `navigate-into-child-and-back` | feature navigates a hierarchy (attribute child, nested container, drill path) | navigate into a child → return to the parent; assert restored sort/selection/scroll |

Workstation route modeling is capability-specific, never global: model a capability as
`workstation_via_webstation` (browser-verifiable) ONLY when that behavior has confirmed
WebStation parity evidence; use `workstation_native_editor` for Report Editor, Dashboard
Editor, or native-shell-only behavior without parity. Cross-surface journeys may combine
native authoring with Library/WebStation consumption.

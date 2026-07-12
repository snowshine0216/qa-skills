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

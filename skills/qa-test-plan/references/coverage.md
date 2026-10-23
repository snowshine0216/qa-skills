# Coverage guide

Apply each lens when the feature evidence makes it relevant; record a reason when it is not. Never turn a checklist into filler cases.

## Completeness lenses

- Set membership: additions, removals, partial selection, and the whole set.
- Negative visibility: items or actions that must not appear.
- Internal-model parity: saved state agrees with what the user sees.
- Composition matrix: important combinations of controls and values.
- Path parity: the same operation works from each supported entry path.
- Unit versus container: behavior for one item and a collection.
- Cross-boundary reference clearing: copied, moved, or deleted items leave no stale references.
- Negative of positive: verify the inverse of an important positive behavior.
- Cross-reference family enumeration: every related reference type is handled.

## Conditional states and values

Use the mode-state bank only when its trigger applies: outline, subtotal visibility, empty container, active search, view-mode toggle, and enter-child-then-return. Consider temporal, null-or-absent, zero/falsy, unknown-enum fallback, delimiter/special-character, and locale-format boundaries. State why values were collapsed when the feature combines them.

## Journey sizing

For a user-facing feature, consider one happy path, one interruption, and one error-recovery journey per design surface. Keep at most three E2E cases per surface. Put acceptance-criterion variations in Functional cases; name the user-visible outcome and its source. Give an inapplicable journey a concrete reason.

## Cross-functional patterns

Search the knowledge articles for related interactions. For each candidate, honor its `applies_when` and `skip_if`; `skip_if` wins. Use its `target_category` and preserve the article's source. Limit each pattern to five scenarios. Linked defects with relevant behavior become explicit regression coverage.

Source guides: `skills/qa-plan-orchestrator/references/coverage-completeness-lenses.md`, `interrogation-taxonomy.md`, `value-boundary-classes.md`, `e2e-coverage-rules.md`, and the applicable `knowledge/cross_functional/xf_*.md` articles.

---
pattern_id: xf_dependent_field_state_preserved_on_sibling_field_edit
title: Editing one field in a coupled field group must not silently reset sibling field values or emit spurious validation warnings on intermediate states
applies_when: feature exposes a coupled field group where one field's value semantically depends on or interacts with another (start-date/end-date, start-time/end-time, from-currency/to-currency, parent-category/child-category) AND the user edits the fields in a non-deterministic order
skip_if: feature has no coupled field groups OR the fields are fully independent (no cross-field validation, no cross-field defaulting)
scenario_template: "Populate <field_a> with a valid value, then populate <field_b> with a value that makes the pair valid. Now change <field_a> to a value that creates a momentarily-equal or boundary condition with <field_b>. Expectation: <field_b>'s value is preserved (not reset to a default or blank), and any validation feedback is shown only if the final committed state is genuinely invalid — not flashed as a transient warning during the user's edit."
placeholders: [field_a, field_b]
acceptance_invariants: [Editing one field in a coupled group does not reset the sibling field's user-entered value, Transient intermediate states during multi-field edits do not produce a persistent error or warning UI, Validation fires on the committed pair, not on each keystroke or each individual field change, If the final committed pair is invalid, the error names the violated invariant (not the field that was edited last)]
target_category: Functional
applies_to_scenario_keywords: [coupled field, dependent field, date range, time range, from/to, min/max, reset, spurious warning]
applies_to_feature_keywords: [schedule, form, editor, range picker, date picker, configuration]
tier: core
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:28.402Z
---
## What this pattern is

Forms with coupled fields (start/end, from/to, min/max) commonly implement cross-field defaulting or cross-field validation. A naive implementation reacts to a single field's change by resetting the sibling field, or by firing a validation message against the intermediate state before the user has committed both halves of the pair. Users perceive this as data loss and as a UI that 'yells' at them mid-edit.

## Why the QA plan typically misses it

QA scripts usually fill coupled fields in a single canonical order (start then end, from then to). The defect-prone path is the reverse or interleaved order — e.g., editing the already-set start date to a value equal to the end date, or vice versa. This permutation is rarely enumerated.

## How to apply

For every coupled field group the feature exposes, add at least one scenario that edits the fields in a non-canonical order and one scenario that drives the pair through a boundary (equal values, adjacent values). Assert that no sibling field is reset and no spurious warning persists once the committed pair is valid.
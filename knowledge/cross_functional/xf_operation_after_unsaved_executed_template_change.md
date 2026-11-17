---
type: cross_functional
pattern_id: xf_operation_after_unsaved_executed_template_change
title: Feature operations must work after an unsaved template edit has been executed in the same instance
status: draft
version: 1
created_at: 2026-11-17
created_by: human
source_evidence: "BCIN-152: output/qa-test-plan/BCIN-152/test-plan.md; defects=[BCFR-6858]; gap=every case started from a saved copy whose template already held the target attribute, so the derived-element action was always the first manipulation in a pristine instance"
tier: domain_tagged
applies_to_keywords: [template, execute, data retrieval, working instance, report editor, derived element, custom sort, manipulation]
minimum_keyword_overlap: 2
applies_when: [feature manipulates an open report, dashboard, or document working instance, the same session lets the user add or remove attributes or metrics before using the feature]
applies_when_logic: any
skip_if: [the feature has no live working instance, the template cannot be edited in the session that uses the feature]
target_category: X-Func
placeholders: [template_edits, feature_operation, target_object]
scenario_template: "Open the saved object in authoring, apply <template_edits> without saving, execute or resume data retrieval, then perform <feature_operation> on <target_object>. Repeat with the edit not executed, and with <target_object> already in the saved template, as controls."
acceptance_invariants: [The feature operation succeeds and the grid re-renders with its effect after an unsaved executed template edit, The result matches the clean saved-open control for the same target, Adding the target object in this session behaves the same as using a saved one, A failure surfaces a usable error and leaves the instance recoverable without a silent auto-undo]
priority_hint: P1
supersedes: []
related: [xf_edit_transaction_and_pause_mode_state_clears_after_structural_mutation]
---

## Why this pattern matters

Plans prepare a fixture that already holds the end state, so the feature action becomes the first change in a clean instance. Users build state in the session: they drag an attribute in, the report executes, and only then do they use the feature. The server can take a different path for an instance whose working set came from an executed, unsaved template change. For example, it can re-crosstab cached data instead of re-running SQL. A clean-fixture plan never reaches that path.

## Worked example

BCFR-6858 (escaped from BCIN-152): in the Library report editor, add Region to Rows (the report executes), then Custom Sort... → Done. The derived element is created (201), but the following `rebuildDocument` returns 500 with Analytical Engine error -2147155974, and the client auto-undoes. The defect's REST isolation shows the exact boundary. A saved attribute with no template change passes, and so does a template change without execution. A template change followed by execution fails, whether it adds Category, removes Profit, or removes and re-adds Region. The BCIN-152 plan's 52 cases all started from saved copies with the attribute already in the template, so none exercised the failing order.

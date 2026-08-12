---
type: cross_functional
pattern_id: xf_format_panel_mixed_value_display_for_partitioned_targets
title: Format panels must report mixed values correctly for partitioned and merged targets
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCIN-8280, BCIN-8302, BCIN-8313, BCIN-8355, BCIN-8385, BCIN-8383, BCIN-8390, BCIN-8394, BCIN-8540]; gap=plan verifies formatting can be applied, but not readback of heterogeneous or merged format values in the format panel"
tier: domain_tagged
applies_to_keywords: [format panel, mixed value, merged cells, column header, row header, question mark]
minimum_keyword_overlap: 2
applies_when: [feature adds new format-panel target scopes over existing grid cells, a selected scope can contain cells with different format values or merged header/value regions]
applies_when_logic: any
skip_if: [format panel never displays current values or each selectable scope maps to exactly one cell value]
target_category: Core Functional Flows
placeholders: [format_scope, mixed_format_properties]
scenario_template: "Select <format_scope> after assigning differing <mixed_format_properties> across row sets or merged regions. Expect the panel to show an explicit mixed value marker and to target the selected scope accurately."
acceptance_invariants: [Mixed font, border, and related values display as mixed rather than a concrete stale value, Column Header, Row Header, and Values scopes reflect the actual selected row-set/merged region, Changing between row-set and column-set scopes does not reuse stale values from the prior scope, Locate/highlight behavior matches the selected format target]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
A format panel is both an editor and a readback surface. Partitioned grids create aggregate selections where a concrete value may be wrong and a mixed marker is the only correct representation.

## Worked example
BCIN-8385 and BCIN-8313 show concrete values displayed where mixed values were required; BCIN-8390 and BCIN-8540 show selected scopes not reflecting actual applied formatting.
---
type: cross_functional
pattern_id: xf_new_partition_format_defaults_and_inheritance_edges
title: New or blank partitions must inherit, default, and update format independently at boundary states
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCFR-5082, BCFR-5163, BCFR-5182, BCIN-8298, BCIN-8314, BCIN-8328, BCIN-8351, BCIN-8507]; gap=plan covers isolated format application, but not add/blank/subtotal inheritance edges and default-format resets"
tier: domain_tagged
applies_to_keywords: [format, inheritance, default, blank row set, subtotal, column header]
minimum_keyword_overlap: 2
applies_when: [feature lets users add, blank, or reorder partitions inside a formatted grid, new partitions inherit or default formatting from grid, column-header, row-header, subtotal, or same-as-header scopes]
applies_when_logic: any
skip_if: [new partitions have no formatting and do not inherit from any surrounding scope]
target_category: Core Functional Flows
placeholders: [partition_actions, format_scopes]
scenario_template: "Apply <format_scopes>, then perform <partition_actions> such as add blank partition, add attribute, enable subtotal, or update blank partition format. Expect defaults and inherited values to follow the documented scope without leaking across row sets."
acceptance_invariants: [Adding a new row set starts from the documented default or inherited format, not stale prior row-set state, Blank row sets accept format updates and render fills consistently, Subtotal column headers honor same-as-header and copied-format behavior, Column-header format applied before adding a row set is reflected by the new row-set name cell only when the product contract says it should]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Formatting systems have inheritance and defaulting rules that are easy to miss when a feature adds new partitions. Boundary states such as blank partitions and subtotals often use fallback styles from different code paths.

## Worked example
BCFR-5163, BCFR-5182, BCIN-8314, and BCIN-8507 show default, blank-row-set, newly-added-row-set, and fill-color inheritance gaps.
---
type: cross_functional
pattern_id: xf_object_manipulation_matrix_preserves_row_partition_identity
title: Object manipulation commands must preserve row-partition identity and ordering across edge commands
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCFR-5021, BCIN-8292, BCIN-8303, BCIN-8306, BCIN-8309, BCIN-8316, BCIN-8318, BCIN-8331, BCIN-8377, BCIN-8381, BCIN-8501, BCIN-8536]; gap=plan covers sort, drill, pivot, drag a new attribute, and a generic context menu, but not the broader matrix of existing object commands and cross-row-set copy/global-command semantics"
tier: domain_tagged
applies_to_keywords: [object manipulation, context menu, copy with header, display form, query details, drag drop, replace reference]
minimum_keyword_overlap: 2
applies_when: [feature adds row partitions to a grid whose objects can be manipulated by context menu, drag/drop, display-form selection, copy, replace-reference, or query-details commands, commands need to target either the active row set or all row sets by contract]
applies_when_logic: any
skip_if: [objects are read-only and no context-menu, drag/drop, copy, or replace commands are supported]
target_category: Core Functional Flows
placeholders: [manipulation_commands, row_partition_contract]
scenario_template: "Run each <manipulation_commands> from first, middle, last, blank, and cross-row-set selections. Expect the command to preserve <row_partition_contract>, object order, headers, and request validity."
acceptance_invariants: [Display-form and query-detail menus reflect the active row set without stale unchecked states or wrong labels, Copy with headers includes the correct row-set headers for cross-row-set selections, Drag/drop or duplicate-object commands preserve attribute/metric order and fail cleanly if invalid, Replace-reference and remove-metric commands send valid requests with row-set identity, Commands that should apply globally across shared columns do so for all row sets]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
A row partition changes the target identity for every existing object command. Edge commands that were not part of the headline feature often still share the same command bus and can lose row-set identity or apply the wrong global scope.

## Worked example
BCIN-8377 and BCIN-8536 show copy-with-header omissions across row sets; BCIN-8331 shows a shared-column sort that should apply globally; BCFR-5021 and BCIN-8501 show replace-reference paths throwing or partially failing.
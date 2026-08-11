---
type: cross_functional
pattern_id: xf_header_visibility_toggle_visual_matrix_across_scroll_wrap_and_export
title: Header visibility toggles need visual matrix coverage across wrap, scroll, totals, and alignment states
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCFR-5173, BCIN-8276, BCIN-8287, BCIN-8288, BCIN-8333, BCIN-8495, BCIN-8496, BCIN-8502, BCIN-8533]; gap=plan checks basic hide-row-set-header and hide-metric-label toggles, but not their visual matrix across long labels, wrapping, scrolling, totals, blank reordering, dropdown overlap, and icon design"
tier: domain_tagged
applies_to_keywords: [header visibility, row set header, wrap, scroll, total, dropdown, alignment, icon]
minimum_keyword_overlap: 2
applies_when: [feature adds per-partition header visibility or label toggles, headers can wrap, scroll, align with blank partitions, display totals, or expose dropdown/icon controls]
applies_when_logic: any
skip_if: [headers are always visible and static or the feature has no per-partition header controls]
target_category: Core Functional Flows
placeholders: [header_toggles, visual_states]
scenario_template: "For each <header_toggles>, inspect <visual_states> including long labels, wrapping, scrolling, blank/reordered partitions, totals, dropdowns, and icon states. Expect no truncation, overlap, wrong stickiness, or unintended sibling toggle changes."
acceptance_invariants: [Long row-set names remain readable or intentionally truncated with tooltip after adding row objects, Wrap/unwrap and scrolling respect the active row-set header state, Hiding one header does not disable an independent column-header or metric-label setting, Totals and blank-row-set alignment apply consistently to every row set, Dropdown and icon UI matches the current design without overlap]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Header toggles are visual state machines. The default two-row example can pass while long labels, wrapped headers, sticky scroll, totals, and blank-row-set alignment still break.

## Worked example
BCFR-5173, BCIN-8496, and BCIN-8502 expose truncation, sticky-header, and blank-row-set alignment issues that require matrixed visual coverage beyond a single toggle check.
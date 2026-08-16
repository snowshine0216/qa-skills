---
type: cross_functional
pattern_id: xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics
title: Synthetic grid rows and headers need keyboard, context-menu, focus, and screen-reader coverage
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCFR-5020, BCIN-8286, BCIN-8299, BCIN-8290, BCIN-8291, BCIN-8293, BCIN-8304, BCIN-8488]; gap=plan covers row-set rendering and a broad screen-reader context check, but not generated-cell affordances across keyboard, context menu, focus, and accessibility paths"
tier: domain_tagged
applies_to_keywords: [grid, row set, synthetic header, keyboard, context menu, accessibility, subtotal]
minimum_keyword_overlap: 2
applies_when: [feature introduces synthetic rows, headers, subtotal rows, blank cells, or generated group headers inside an existing grid, those generated cells support keyboard activation, context menus, focus, or screen-reader semantics]
applies_when_logic: any
skip_if: [the feature adds no generated grid cells or all generated cells are static and non-focusable]
target_category: Accessibility
placeholders: [grid_surface, synthetic_cell_types, affordances]
scenario_template: "For <grid_surface>, enumerate <synthetic_cell_types> and exercise <affordances> using mouse, keyboard, focus traversal, and screen reader. Expect correct action, focus target, context menu, and announcement for each generated cell type."
acceptance_invariants: [Enter and Space activate only the intended row-set action and never fall through to a legacy grid sort path, Context menus on subtotal, generated header, and blank cells show only actions valid for that synthetic cell, Focus remains on the intended generated cell after group or context actions, Screen reader output names the row set and generated-cell role instead of announcing undefined or omitting tooltip context]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Generated grid cells often reuse legacy grid handlers. Without explicit coverage, keyboard events can invoke the wrong default behavior, subtotal rows can show the wrong context menu, and accessibility labels can fall back to undefined or omit tooltip context.

## Worked example
BCIN-8286 and BCIN-8299 show keyboard and subtotal-context regressions on multi-row-set grids; BCIN-8290, BCIN-8291, and BCIN-8293 show the same synthetic-cell mechanism in screen-reader output.
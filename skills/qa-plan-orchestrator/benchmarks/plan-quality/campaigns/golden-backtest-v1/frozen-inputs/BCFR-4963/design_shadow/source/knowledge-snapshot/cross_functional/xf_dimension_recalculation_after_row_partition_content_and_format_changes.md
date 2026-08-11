---
type: cross_functional
pattern_id: xf_dimension_recalculation_after_row_partition_content_and_format_changes
title: Row and column dimensions must recalculate after partition content and format changes
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCIN-8277, BCIN-8284, BCIN-8294, BCIN-8296, BCIN-8297, BCIN-8380, BCIN-8464]; gap=plan checks dynamic height only for expand/collapse and basic scroll alignment, not resize/fixed/fit-to-content recalculation after font or row-object mutations"
tier: domain_tagged
applies_to_keywords: [resize, row height, fit to content, font size, column width, truncation]
minimum_keyword_overlap: 2
applies_when: [feature adds partitioned rows or headers to a grid with automatic sizing, fixed sizing, fit-to-content, or manual resize controls, content, font, or row-set membership can change after initial render]
applies_when_logic: any
skip_if: [the surface has fixed immutable dimensions and no resize or fit-to-content behavior]
target_category: Core Functional Flows
placeholders: [grid_surface, dimension_modes, mutation_actions]
scenario_template: "For <grid_surface>, run each <mutation_actions> under <dimension_modes>. Expect row height, column width, and header clipping to update only as designed, with resize handles still usable."
acceptance_invariants: [Changing font size in one row set does not unexpectedly mutate unrelated column widths, Row height recalculates after adding or removing objects from a row set, Fit-to-content mode keeps subtotal and header content fully visible, Manual row-header resize remains available after fixed-mode or font changes]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Grid sizing logic often caches measurements. Row partitioning introduces multiple headers and row bodies, so content and formatting changes must invalidate the right measurements without clobbering unrelated widths.

## Worked example
BCIN-8297, BCIN-8380, and BCIN-8464 show fixed-mode width drift, row-height miscalculation after object changes, and clipped subtotal content.
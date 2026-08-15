---
type: cross_functional
pattern_id: xf_identity_based_highlight_threshold_propagation_across_partitions
title: Highlight, brush, and threshold propagation must carry partition identity end to end
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCFR-5152, BCIN-8322, BCIN-8336, BCIN-8387]; gap=plan covers conditional formatting isolation and row-set filters, but not highlight/brush/threshold identity propagation across source and target row sets"
tier: domain_tagged
applies_to_keywords: [highlight, brush, threshold, row set index, source grid, target grid]
minimum_keyword_overlap: 2
applies_when: [feature partitions a grid while existing highlight, brush, threshold, hover, or clear-drill behavior maps visual cells to data identities, source and target interactions can cross row-set or visualization boundaries]
applies_when_logic: any
skip_if: [the feature has no highlight, brush, threshold, hover, or cross-viz interaction behavior]
target_category: Core Functional Flows
placeholders: [interaction_type, source_partition, target_partition]
scenario_template: "Trigger <interaction_type> from <source_partition> and verify propagation to <target_partition>. Expect all matching cells to update and only matching cells to update, with row-set identity preserved in hover and clear actions."
acceptance_invariants: [Brush or threshold highlighting reaches every matching row in every target row set, Removing row-set objects does not clear threshold definitions unexpectedly, Hover and clear-drill highlight areas map to the correct row-set cell bounds, Source-target propagation includes row-set index or equivalent identity in all request and render paths]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Visual propagation features rely on cell identity. Row partitioning adds another identity axis, so source-target and hover mappings must carry that axis throughout.

## Worked example
BCIN-8387 missed brush-highlight rows in a target multi-row-set grid; BCFR-5152 and BCIN-8336 show threshold propagation and persistence failures on row-set objects.
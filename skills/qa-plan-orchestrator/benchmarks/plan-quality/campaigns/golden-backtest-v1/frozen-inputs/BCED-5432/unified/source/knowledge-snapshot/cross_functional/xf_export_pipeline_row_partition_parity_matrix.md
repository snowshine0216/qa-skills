---
type: cross_functional
pattern_id: xf_export_pipeline_row_partition_parity_matrix
title: Export parity must matrix row partitions with ordering, empties, and visibility toggles
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCVE-8495, BCVE-8496, BCVE-8506, BCVE-8585, BCVE-8588, BCVE-8590, BCVE-8593, BCVE-8595, BCVE-8597, BCVE-8599, BCVE-8611]; gap=plan has generic PDF and Excel export checks, but does not cross export with empty row sets, reordered row sets, hidden headers, hidden metric names, or page breaks"
tier: domain_tagged
applies_to_keywords: [export, excel, pdf, row set, empty row, hidden header, reorder]
minimum_keyword_overlap: 2
applies_when: [feature changes the in-app row or section structure of a visualization and export uses a separate rendering pipeline, the feature has ordering, empty-section, or visibility-toggle states that affect rendered rows or headers]
applies_when_logic: any
skip_if: [export is explicitly out of scope or export consumes the exact same rendered DOM without a separate model]
target_category: Export
placeholders: [export_targets, row_partition_states, visibility_toggles]
scenario_template: "Export <export_targets> for each combination of <row_partition_states> and <visibility_toggles>. Expect exported row order, headers, data, blank sections, and repeated-page headers to match the in-app grid contract."
acceptance_invariants: [Every row partition present in the web grid is present in Excel or PDF output, Reordered row partitions export in the same order and with the correct labels, Hidden row-set headers, hidden column headers, and hidden metric names are honored for every row set, not only the first, Empty row sets do not cause following row sets to disappear or shift, PDF pagination does not repeat a first-row-set header as if it belonged to later row sets]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Export often uses a server or document-generation model that trails the web renderer. Row partition features therefore need a parity matrix, not just a happy-path export.

## Worked example
The BCVE cluster shows data loss after empty row sets, wrong labels after reordering, missing row-set names, ignored hide settings, and repeated PDF headers, all outside the plan's generic export assertions.
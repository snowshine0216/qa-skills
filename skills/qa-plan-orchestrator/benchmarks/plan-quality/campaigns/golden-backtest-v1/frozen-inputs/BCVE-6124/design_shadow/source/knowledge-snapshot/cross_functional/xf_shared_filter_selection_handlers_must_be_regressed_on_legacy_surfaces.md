---
type: cross_functional
pattern_id: xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces
title: Shared filter and selection handlers need legacy-surface regression when a new partition mode is added
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCFR-5018, BCIN-8310, BCIN-8315]; gap=plan verifies row-set filters and legacy single-row-set dashboards generally, but not shared filter/selection handlers on consolidation, viz-filter source, and Normal Grid Shift+Click paths"
tier: domain_tagged
applies_to_keywords: [filter, selection, normal grid, consolidation, viz filter, shift click]
minimum_keyword_overlap: 2
applies_when: [feature changes shared filter, selection, or request-building code used by both a new partition mode and existing grid surfaces, the same handlers support consolidation filters, source-target filters, or multi-select gestures]
applies_when_logic: any
skip_if: [implementation is fully isolated to the new mode and does not touch shared handlers or request builders]
target_category: Regression / Known Risks
placeholders: [shared_handlers, legacy_surfaces]
scenario_template: "After enabling the new mode, exercise <shared_handlers> on both the new partitioned grid and <legacy_surfaces>. Expect existing filter, selection, and request-builder behavior to remain unchanged."
acceptance_invariants: [Consolidation or replacement filters do not produce partial failures in row-set mode, Source-target visualization filters build the correct request with row-set context, Legacy Normal Grid selection gestures such as Shift+Click still work after shared handler changes, Regression checks include both partitioned and non-partitioned surfaces that share the code path]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
New grid modes often touch shared request builders or selection utilities. If QA only verifies the new mode, regressions can leak into legacy surfaces or rare filter types.

## Worked example
BCIN-8310 is a Normal Grid selection regression tracked under this feature, while BCFR-5018 and BCIN-8315 show row-set-specific shared filter/request-builder failures.
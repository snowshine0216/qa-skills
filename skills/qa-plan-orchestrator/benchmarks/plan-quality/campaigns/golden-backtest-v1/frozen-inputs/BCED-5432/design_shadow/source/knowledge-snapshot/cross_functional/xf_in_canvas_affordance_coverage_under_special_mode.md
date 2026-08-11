---
pattern_id: xf_in_canvas_affordance_coverage_under_special_mode
title: In-canvas affordances (viz maximize, lock page, grid render, drill) must be explicitly verified under every new feature mode
applies_when: feature introduces a new mode that wraps an existing dossier/canvas/document view AND the underlying canvas has in-canvas affordances (viz maximize, view-mode toggles, drill, sort, lock page size, grid actions) that were already supported in the non-mode rendering
skip_if: the new mode renders a non-canvas surface (a list, a form, a summary card) OR the in-canvas affordances are intentionally hidden in the mode with a documented out-of-scope decision
scenario_template: "Render <canvas_object> in <feature_mode>. Exercise each in-canvas affordance: <in_canvas_affordances_list>. For each affordance, expectation: behaves identically to non-mode rendering, OR is visibly disabled with a documented reason. No affordance is silently broken or grayed-out-without-reason."
placeholders: [canvas_object, feature_mode, in_canvas_affordances_list]
acceptance_invariants: [Visualization rendering (grid, chart, KPI) renders identically in feature-mode and non-mode, Viz-level actions (maximize, drill, sort) function or are disabled with a documented reason, View-mode controls (lock page size, page-fit) function or are disabled with a documented reason, Any difference between mode and non-mode rendering is enumerated in the plan's out-of-scope section, not discovered as a defect]
target_category: Functional
applies_to_scenario_keywords: [grid, render, maximize, drill, sort, lock page, viz, panel, in-canvas]
applies_to_feature_keywords: [personal view, bookmark, preview mode, edit mode, dossier, dashboard]
tier: core
source_evidence: [BCDA-9155 / BCFR-4999 — Grid did not display correctly inside Personal View, BCDA-9155 / BCFR-5001 — viz maximize to entire page did not work in Personal View, BCDA-9155 / BCDA-9643 — View mode button 'lock page size' is greyed out in Personal View without a stated reason]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

A new feature mode wraps an existing canvas (dossier, dashboard, document). The plan covers the new mode-specific affordances (Convert, mode badge, mode-only toolbar entries) and the toolbar-level gating (Undo, Redo, Reset). What it usually misses is the in-canvas affordances that the underlying canvas already supports: viz maximize, drill, sort, lock page size, grid render details. These affordances run through different code paths than the toolbar and may regress silently in mode.

## Why the QA plan typically misses it

Plans treat the canvas as a black box ("the dashboard renders") and focus on the new affordances. In-canvas affordances are presumed to behave identically to the non-mode rendering, but the mode often changes the dossier context (read-only flag, shortcut state, manipulation history) in ways that subtly break in-canvas code.

## How to apply

Enumerate every in-canvas affordance that the canvas supports. For each, add a single scenario in the new feature mode. Either it works identically, or it is disabled with a documented reason; the third state (silently broken) is the defect class this pattern guards against.
---
pattern_id: xf_first_paint_affordance_visibility_under_async_row_init
title: Row-level affordances (icons, badges, action buttons) must be visible on first paint, not gated behind async row-init
applies_when: feature adds per-row affordances (icons, badges, action buttons) to a list surface AND row affordances are computed asynchronously (per-row API call, per-row classification, lazy state hydration)
skip_if: row affordances are derived from data already present in the initial list response (no per-row async step)
scenario_template: "Open <list_surface>. Inspect each row's affordances on first paint (do not scroll, do not refresh). Expectation: every row's affordances are visible at first paint; no row shows a missing-affordance state that resolves only on subsequent interaction."
placeholders: [list_surface]
acceptance_invariants: [Per-row affordances render on first paint, not after a delay or after user interaction, Re-opening the surface 3-5 times in a row shows consistent affordance visibility — no intermittent missing-icon state, Scrolling away and back does not change whether the affordance is present (no scroll-triggered hydration that lazily fills in), If an affordance depends on async data, a placeholder skeleton is shown until the affordance resolves, never an empty cell]
target_category: Regression
applies_to_scenario_keywords: [icon, row, first paint, blade, list, intermittent, race, visible]
applies_to_feature_keywords: [subscription, blade, row, personal view, bookmark]
tier: edge
source_evidence: [BCDA-9155 / BCDA-9613 — View Personal View icon and unsubscribe icon intermittently missing on the subscription blade row; defect noted 'high occurrence' indicating a race condition in row-init, "[object Object]"]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 2
created_at: 2026-05-23T01:20:42.000Z
---

## What this pattern is

List surfaces compute per-row affordances asynchronously: an icon may depend on a per-row classification call, a permissions check, or a lazy state lookup. When the row paints before the async resolution, the affordance is missing. The defect is intermittent because it depends on the relative timing of the row paint and the async resolution.

## Why the QA plan typically misses it

Plans test the row in a steady state (one open, one inspection) and the race window is brief. The defect surfaces only on repeated opens or on slow machines.

## How to apply

Add one scenario: re-open the list surface 3-5 times in succession and verify per-row affordances are visible on every first paint. Assert no missing-icon state. For affordances that genuinely need async resolution, require a placeholder skeleton rather than an empty cell.
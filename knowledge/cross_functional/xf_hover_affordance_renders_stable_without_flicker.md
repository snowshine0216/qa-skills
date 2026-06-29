---
pattern_id: xf_hover_affordance_renders_stable_without_flicker
title: Hover-triggered affordances (tooltips, popovers) must render stably in their final position without flicker, twinkle, or reposition reflow
applies_when: feature adds hover-triggered transient affordances (tooltips, popovers, hover cards) to rows of a listing or tree that the user moves the pointer across
skip_if: feature adds no hover-triggered transient affordance OR the affordance is statically positioned with no measure-then-reposition step
scenario_template: "Hover the pointer over <hovered_target> so its <transient_affordance> appears, then move across several adjacent rows. Expectation: the affordance fades in directly at its final position and stays stable — no twinkle/flicker, no first-paint at a wrong position followed by a visible jump to the correct one, and no flashing as the pointer moves between adjacent rows."
placeholders: [hovered_target, transient_affordance]
acceptance_invariants: [The hover affordance appears directly at its final position with no visible reposition jump, There is no flicker / twinkle on first appearance or while the affordance is shown, Moving the pointer across adjacent rows does not cause the affordance to flash or rebuild jarringly, The affordance dismisses cleanly when the pointer leaves, with no residual ghost]
target_category: Tree View UI Consistency and Icon Behavior
applies_to_scenario_keywords: [tooltip, hover, flicker, twinkle, popover, reposition, stable]
applies_to_feature_keywords: [object browser, tree view, tooltip, report editor]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

Hover affordances like tooltips often measure their content, paint at a provisional position, then reposition to their final spot — producing a visible twinkle or jump on first appearance, especially as the pointer sweeps across adjacent rows. The contract is a stable fade-in directly at the final position with no flicker.

## Why the QA plan typically misses it

Visual-stability of transient hover affordances is rarely a standalone scenario; the plan verifies tooltip *content* if at all, not the absence of flicker on appearance and on row-to-row movement.

## How to apply

For every hover affordance the feature adds, add a scenario that hovers a row and sweeps across neighbors, asserting the affordance appears at its final position without twinkle, flicker, or a reposition jump, and dismisses cleanly.
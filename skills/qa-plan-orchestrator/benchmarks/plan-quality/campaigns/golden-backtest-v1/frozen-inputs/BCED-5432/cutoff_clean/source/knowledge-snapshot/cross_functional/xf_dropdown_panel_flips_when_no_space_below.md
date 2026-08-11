---
pattern_id: xf_dropdown_panel_flips_when_no_space_below
title: Dropdown and popover panels must flip to render above the trigger when there is insufficient space below the viewport
applies_when: feature exposes a dropdown, popover, date picker panel, tooltip, or floating panel that opens relative to a trigger element AND the trigger can be positioned anywhere in the viewport (including near the bottom of the visible area)
skip_if: feature has no floating panel OR the panel always opens in a fixed location independent of the trigger position OR the trigger is pinned to a region that always has space below it
scenario_template: "Scroll or position the page so the <floating_panel_trigger> sits near the bottom edge of the viewport with insufficient room below it for the panel's natural height. Click the trigger. Expectation: the panel flips upward and renders above the trigger, fully visible inside the viewport; no clipping, no scrollbar inside the panel for content that should fit, no off-screen overflow."
placeholders: [floating_panel_trigger]
acceptance_invariants: [Floating panels detect insufficient space below the trigger and flip to render above when needed, Panel content is fully visible inside the viewport after flipping; no clipping at the top edge, Flip decision is recomputed if the user resizes the window or scrolls before opening, Behavior is consistent across supported browsers (overflow detection should not rely on engine-specific behavior)]
target_category: UI
applies_to_scenario_keywords: [dropdown, popover, tooltip, date picker, viewport overflow, flip, open upward]
applies_to_feature_keywords: [picker, selector, panel, menu, calendar, color picker]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:28.402Z
---
## What this pattern is

Floating panels (dropdowns, popovers, date pickers) typically open below their trigger. When the trigger is near the bottom of the viewport, the natural panel position clips off-screen. A complete implementation detects the available space and flips the panel above the trigger; an incomplete implementation lets the panel render off-screen, where the user cannot see or interact with most of it.

## Why the QA plan typically misses it

QA scripts open floating panels in a clean viewport where space is abundant. The failure mode requires the tester to deliberately scroll, resize, or position the trigger at an edge — a permutation rarely enumerated unless the plan calls it out.

## How to apply

For every floating panel the feature introduces, add one scenario that positions the trigger near the bottom edge of the viewport (via scroll or window resize) and asserts the panel flips upward and remains fully visible.
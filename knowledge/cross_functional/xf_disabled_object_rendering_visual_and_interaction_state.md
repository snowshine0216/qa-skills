---
pattern_id: xf_disabled_object_rendering_visual_and_interaction_state
title: Disabled / non-loadable objects must render with the correct disabled visual and interaction state — muted text, blocked cursor, no expand affordance, and no expansion attempt
applies_when: feature renders a listing/tree that can contain objects which are disabled, non-loadable, or otherwise non-expandable (e.g. sibling hierarchies under a constrained dimension, objects the user cannot open) alongside enabled objects
skip_if: every object in the listing is always enabled and expandable OR the feature renders no disabled-object state
scenario_template: "Browse to <listing_surface> in a configuration that contains <disabled_object_class> (e.g. sibling hierarchies under a SAP MDX dimension, non-loadable objects). For each disabled object inspect its rendered state. Expectation: disabled text uses the muted/disabled color token (not the enabled color), the cursor over it shows the not-allowed/blocked affordance, and a non-expandable disabled object renders as a leaf (no expand arrow) and cannot be expanded by click or keyboard."
placeholders: [listing_surface, disabled_object_class]
acceptance_invariants: [Disabled object text renders with the muted/disabled color token, visibly distinct from enabled siblings, The pointer cursor over a disabled object shows the not-allowed / blocked affordance, A disabled non-loadable object renders as a leaf node — no expand arrow / caret is shown, Attempting to expand a disabled object (click or keyboard) is a clean no-op with no error, spinner, or broken tree, Enabled siblings in the same listing are unaffected and keep their normal styling and expand behavior]
target_category: Disabled Object Rendering
applies_to_scenario_keywords: [disabled, not-allowed, cursor, leaf, expand arrow, gray, muted, mdx, sap]
applies_to_feature_keywords: [object browser, tree view, mdx, hierarchy, report editor]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

Listings and trees often mix enabled objects with objects that are disabled or non-loadable — for example sibling hierarchies under a SAP MDX dimension that cannot be browsed, or objects the user cannot open. A disabled object has both a visual contract (muted text color token, not-allowed cursor) and an interaction contract (no expand caret, no expansion attempt). Implementations frequently get the enabled rendering right and leave disabled objects styled as if enabled — full-color text, default cursor, an expand arrow that produces a failed load when clicked.

## Why the QA plan typically misses it

The plan exercises browse and drill on enabled hierarchies and treats disabled objects as out of the happy path. It does not enumerate the disabled-object class or assert the muted color, the blocked cursor, the leaf rendering, and the no-op expansion. These defects only surface when a configuration that actually produces disabled objects (a SAP MDX cube) is in the test set.

## How to apply

Include a fixture that produces disabled/non-loadable objects in the listing. For each, assert the disabled color token, the not-allowed cursor, the absence of an expand caret on non-loadable nodes, and that clicking or keyboard-expanding the node is a clean no-op while enabled siblings remain normal.
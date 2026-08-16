---
pattern_id: xf_action_button_gated_during_initial_render_not_only_inflight
title: Action buttons must be disabled during initial page render, not only during the action's own in-flight window
applies_when: feature exposes an action button on a surface that has a non-trivial initial render (data fetch, dossier load, layout settle) AND the action depends on state that is populated by the same initial render
skip_if: the action button is hidden during initial render OR the action is independent of the render state (e.g., 'Cancel' or 'Go back')
scenario_template: "Open <surface> with an observably slow initial render. Before the render settles, click <action_button>. Expectation: the click is ignored (button is in a visibly disabled state, or the click no-ops); no action is dispatched; no error is thrown; the action becomes available only after render settles."
placeholders: [surface, action_button]
acceptance_invariants: [Action button is in a visibly disabled state (or hidden) until the initial render settles, A click during the pre-render window does not dispatch the action backend call, A click during the pre-render window does not throw a JS error or log a stack trace, After render settles, the button transitions to enabled in the same render — there is no stuck-disabled state]
target_category: Regression
applies_to_scenario_keywords: [click, convert, save, add, load, render, page loading, during load, before render]
applies_to_feature_keywords: [personal view, bookmark, convert, add to library, save]
tier: edge
source_evidence: [BCDA-9155 / BCDA-9632 — clicking Convert to Bookmark while the page was still loading produced unexpected behavior; the design called for the click to be a no-op (matching the existing Add to Library button)]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T01:20:42.000Z
---
## What this pattern is

There are two distinct windows where an action button can be clicked prematurely: (1) the action's own in-flight window (already covered by the standard 'disabled while in-flight' gating); (2) the initial page render window before the state the action depends on is populated. Plans usually cover (1) and miss (2).

## Why the QA plan typically misses it

Plans test 'click Convert while another Convert is in-flight' but assume the page has rendered first. The first-paint window is short and easy to miss in manual testing unless the render is throttled.

## How to apply

For every new action button, add one scenario that throttles initial render and clicks during the loading window. Assert no-op behavior and clean enabled-transition once render settles.
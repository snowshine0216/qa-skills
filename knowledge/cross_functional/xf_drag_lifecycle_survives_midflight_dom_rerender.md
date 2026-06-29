---
pattern_id: xf_drag_lifecycle_survives_midflight_dom_rerender
title: A drag-and-drop gesture must survive mid-flight DOM re-renders and be tested across cancel, invalid-drop, and cross-boundary paths — not only the happy drop
applies_when: feature adds drag-and-drop from a surface whose rows can re-render while a drag is in progress (tooltips, hover affordances, lazy-loaded children, virtualized rows mounting/unmounting) AND a successful drop depends on the drag lifecycle (dragStart through dragEnd) completing without interruption
skip_if: feature has no drag-and-drop OR the draggable surface is fully static during a drag (no tooltip/hover/virtualized re-render can fire mid-drag)
scenario_template: "Begin a drag from <draggable_source> toward <drop_target>. While the drag is in flight, trigger conditions that re-render the source subtree (hover a sibling so a <hover_affordance> mounts/unmounts, scroll so virtualized rows recycle). Expectation: the drag is not prematurely ended by the re-render — the gesture continues until the user releases. Then exercise the full lifecycle matrix: a valid drop completes; ESC / drop outside any valid target cancels cleanly with no orphaned drag state; a cross-boundary drop is handled per spec."
placeholders: [draggable_source, drop_target, hover_affordance]
acceptance_invariants: [A subtree re-render during the drag (tooltip mount/unmount, virtualized row recycle) does not fire dragEnd before the user releases the pointer, A valid drop completes and produces the documented result, Drag cancellation via ESC or a drop outside every valid target leaves no orphaned drag state, no stuck ghost, and a responsive surface, Cross-boundary drags (out of the source container, across folders/panels) are handled per spec with no premature termination, Transient affordances suppressed during the drag (tooltip hidden, not unmounted) reappear correctly after the drop]
target_category: Drag-and-Drop in Object Browser Tree
applies_to_scenario_keywords: [drag, drop, dragend, tooltip, cancel, esc, rerender, virtualized, cross-boundary]
applies_to_feature_keywords: [object browser, tree view, drag, drop, report editor, filter]
tier: core
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

Drag-and-drop is a stateful gesture spanning dragStart, drag, and dragEnd. If anything unmounts or re-renders the draggable's subtree during the drag — a tooltip DOM node being removed, a virtualized row recycling, lazy children mounting — the browser can fire `dragEnd` before the user releases the mouse, silently aborting the drop. The fix is to keep such nodes mounted (toggling `visible: false`) rather than unmounting them mid-drag. The QA risk is that the happy-path drop works in a quiet tree but fails the moment a hover or scroll perturbs the DOM during the drag.

## Why the QA plan typically misses it

Plans script drag-to-drop-zone as a single clean motion: press, drag, drop, assert predicate. They do not perturb the source mid-drag, do not test ESC/invalid-drop cancellation, and do not test cross-boundary drops. The premature-dragEnd defect is invisible unless the drag is deliberately interrupted by a re-render.

## How to apply

For every drag the feature introduces, add a lifecycle matrix: happy drop, drop-outside / ESC cancel, cross-boundary drop, and a drag-with-mid-flight-rerender (hover a sibling, scroll a virtualized list) to prove dragEnd is not fired early. Assert the transient affordance suppressed during the drag reappears after release.
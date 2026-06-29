---
pattern_id: xf_current_container_context_syncs_to_selected_item_parent
title: The current-folder / container context must sync to the parent of a selected item even when the item lives in a different container than the one currently highlighted
applies_when: feature tracks a current-container / selected-folder context separately from item selection AND a user can select an item whose parent container differs from the currently highlighted container (cross-folder selection, child-in-other-folder selection)
skip_if: feature has no separate current-container concept OR selection is always confined to the currently highlighted container
scenario_template: "With <container_a> currently highlighted as the current container, select <item_in_container_b> whose parent is a different container. Expectation: the current-container context updates to <container_b> (the selected item's parent) — matching the legacy/reference surface — so the highlighted folder, breadcrumb, and any container-scoped actions reflect where the selected item actually lives, with no spurious scroll jump from the sync."
placeholders: [container_a, item_in_container_b]
acceptance_invariants: [Selecting an item whose parent differs from the current container updates the current-container context to that item's parent, The synced current-container matches the legacy/reference surface behavior for the same selection, Container-scoped UI (highlighted folder, breadcrumb, container-scoped menu actions) reflects the selected item's parent after the sync, The context sync does not produce a spurious scroll jump or move the viewport away from the selected item, Multi-select and same-container selection paths are unaffected by the cross-container sync change]
target_category: Folder Navigation and Selection State
applies_to_scenario_keywords: [current folder, selected folder, parent, cross-folder, select, sync, scroll]
applies_to_feature_keywords: [object browser, tree view, folder, report editor, selection]
tier: domain_tagged
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

A browser can track two distinct things: which container is the current/highlighted folder, and which item is selected. When a user selects an item that lives in a different container than the currently highlighted one, the current-container context must follow the selected item's parent — otherwise container-scoped affordances (the highlighted folder, breadcrumb, add-here actions) point at the wrong place. The implementation often wires this sync into the single-select handler with a flag to suppress the scroll the sync would otherwise cause; getting either half wrong (no sync, or a sync that jumps the viewport) is the defect.

## Why the QA plan typically misses it

The plan's cross-folder scenarios assert that *item selection* resets across folders, but they do not assert that the *current-folder context* re-homes to the selected item's parent, nor that the sync avoids a spurious scroll. The reference-surface (BI Web) behavior is the oracle and is not encoded.

## How to apply

Select an item whose parent differs from the highlighted container and assert the current-container context, breadcrumb, and container-scoped actions move to the item's parent, matching the legacy surface, with no scroll jump. Confirm same-container and multi-select paths are unchanged.
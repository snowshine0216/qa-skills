---
pattern_id: xf_display_mode_state_preserved_across_secondary_editor_open
title: A chosen display-mode / toggle state must survive opening and closing a secondary editor or sub-dialog, not silently reset
applies_when: feature introduces a user-chosen display-mode toggle (tree vs list, view variant) on a surface from which a secondary editor, sub-dialog, or nested authoring panel can be opened and then closed without leaving the surface
skip_if: the surface offers no display-mode toggle OR no secondary editor / sub-dialog can be opened from the surface within the same session
scenario_template: "On <toggle_surface>, set the display-mode toggle to <chosen_mode> and confirm its control reflects that mode (correct icon/label/state). Open <secondary_editor> from within the surface, then close it. Expectation: on return, the display-mode toggle still reflects <chosen_mode> — the control's icon/label has not reverted, and the surface still renders in the chosen mode."
placeholders: [toggle_surface, chosen_mode, secondary_editor]
acceptance_invariants: [The display-mode toggle control shows the same icon/label/state after the secondary editor closes as before it opened, The surface continues rendering in the chosen display mode after the secondary editor closes, No transient flip of the toggle icon occurs while the secondary editor is open or on its close, Reopening and re-closing the secondary editor repeatedly does not accumulate drift in the toggle state]
target_category: Tree View UI Consistency and Icon Behavior
applies_to_scenario_keywords: [toggle, icon, display mode, tree, list, prompt editor, reset, preserve]
applies_to_feature_keywords: [object browser, tree view, toggle, report editor, prompt]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

A display-mode toggle (tree vs list) carries a small piece of UI state that must persist while the user does other work on the same surface. Opening a secondary editor — a prompt editor, a sub-dialog — and closing it again should leave the toggle exactly as the user left it. A common defect is that the toggle control re-initializes to a default glyph (the icon reverting to a plus icon) when the secondary editor mounts, so the user's chosen mode is visually misrepresented even if the underlying mode is intact.

## Why the QA plan typically misses it

The plan covers toggle persistence across a panel close/reopen, but not across opening an unrelated secondary editor. The interaction `set toggle -> open prompt editor -> close -> inspect toggle` is not in the matrix, so an icon reset on the secondary-editor open path goes unnoticed.

## How to apply

For every display-mode toggle the feature adds, enumerate the secondary editors and sub-dialogs reachable from the same surface and assert the toggle's icon/label/state and the rendered mode are unchanged after each is opened and closed.
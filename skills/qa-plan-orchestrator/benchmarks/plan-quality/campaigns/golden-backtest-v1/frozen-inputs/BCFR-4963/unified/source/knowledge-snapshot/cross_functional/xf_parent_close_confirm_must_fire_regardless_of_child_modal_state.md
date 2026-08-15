---
pattern_id: xf_parent_close_confirm_must_fire_regardless_of_child_modal_state
title: Parent-window close confirmation must fire even when a nested editor / modal is currently open
applies_when: feature opens a primary editor window AND that primary surface can host a secondary editor / modal (prompt editor, properties editor, settings panel) at the same time AND the primary window has a confirm-to-close on close
skip_if: primary surface cannot host nested editors / modals OR the close action is disabled while a nested editor is open (by design)
scenario_template: "Open <primary_surface> and navigate into a <nested_surface> so the nested surface is currently visible. With the nested surface still open, trigger the primary close action (<primary_close_action>). Expectation: the primary's confirm-to-close dialog appears, allowing the user to discard or cancel; the close path is NOT silently swallowed by the nested modal's event handling."
placeholders: [primary_surface, nested_surface, primary_close_action]
acceptance_invariants: [The primary confirm-to-close dialog appears when close is triggered while a nested editor / modal is open, Confirming discard from the parent dialog closes both the nested surface and the primary window, Cancelling from the parent dialog leaves both the nested surface AND the primary intact and usable, The nested surface's own close handlers do not intercept or suppress the parent close confirmation]
target_category: Regression
applies_to_scenario_keywords: [close, confirm, prompt editor, nested, modal, while open, x button]
applies_to_feature_keywords: [editor, report editor, prompt editor, properties, nested]
tier: edge
source_evidence: [BCIN-7289 / BCIN-7708 — confirm-to-close report editor popup was not shown when the prompt editor was open; close path was silently suppressed by the nested editor's event handling]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:29.158Z
---
## What this pattern is

A primary editor can host a secondary editor or modal (prompt editor, object properties, share dialog). When the user triggers the primary window's close (X button, keyboard shortcut) while the nested surface is open, the parent's dirty-state confirm dialog must still fire. A common implementation gap is that the nested editor's keyboard / event listener captures the close intent and either swallows it or routes it into the nested surface's own close logic, bypassing the parent's unsaved-changes check.

## Why the QA plan typically misses it

QA plans test close-with-unsaved-changes in a simple state (no nested surface open). The composition — open nested editor + close primary — is a cross-functional matrix entry that is often skipped.

## How to apply

For every nested editor / modal that can be open simultaneously with the primary, add a 'close primary while nested is open' scenario. Assert that the parent confirm-to-close fires correctly and that confirming discard closes both surfaces.
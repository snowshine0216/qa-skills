---
pattern_id: xf_post_save_dirty_flag_clearing_atomic_with_persistence
title: Successful save must atomically clear the dirty / unsaved-changes flag — subsequent close must not prompt confirm-to-save
applies_when: feature wires a save / persistence action AND the surface tracks an unsaved-changes / dirty flag that gates a confirm-to-close (or confirm-to-leave) dialog
skip_if: feature does not track dirty state OR feature has no close-confirmation flow gated by dirty state
scenario_template: "Open <editor_surface> and make a change (e.g. <example_modification>). Save successfully via <save_action>. Without making any further changes, close the window via <close_action>. Expectation: the window closes immediately; no confirm-to-save / confirm-to-discard dialog appears because the dirty flag was cleared on save success."
placeholders: [editor_surface, example_modification, save_action, close_action]
acceptance_invariants: [After a successful save, the close action does NOT prompt a confirm-to-save dialog, The dirty flag is cleared synchronously with save success (not on a later tick that may race with close), If save fails, the dirty flag remains set (close still prompts), Repeated save → close cycles all behave consistently — no intermittent prompts on second save-then-close]
target_category: Regression
applies_to_scenario_keywords: [save, close, confirm, unsaved, dirty, after save, no prompt]
applies_to_feature_keywords: [editor, report editor, save, save as, authoring]
tier: core
source_evidence: [BCIN-7289 / BCIN-7691 — after creating a report by choosing data retrieval mode and saving it to a folder, clicking X to close still prompted the confirm-to-save dialog (dirty flag not cleared on save success)]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:29.158Z
---
## What this pattern is

A save action must produce two side effects on success: (1) the object is persisted on the server, and (2) the local dirty / unsaved-changes flag is cleared. If only #1 happens — e.g. the save handler awaits the network round-trip and exits without clearing the flag — the next close will prompt a spurious confirm-to-save dialog, even though the user already saved. In data-retrieval-mode flows, this is especially likely because save-as routes through a different code path than direct save.

## Why the QA plan typically misses it

QA plans test 'save successfully' and 'close prompts confirm if unsaved' as two separate scenarios. The composition — save, then close, expect no prompt — is sometimes covered but easy to skip because the happy path 'just works' on standard reports. The defect shows up on less-trodden paths (data-retrieval mode, subset reports, generated reports) where save routes differ.

## How to apply

For every save flow variant in the feature (direct save, save-as, save-with-prompt, save-as-template, save-in-data-retrieval-mode), add a save → close assertion: no confirm dialog appears. Cover both new-report and existing-report save paths.
---
pattern_id: xf_modal_trigger_must_be_idempotent_under_rapid_input
title: Modal-opening actions must be idempotent — rapid repeat clicks must not stack duplicate dialogs
applies_when: feature wires a UI action (close X, save, convert, delete) that opens a confirm / acknowledgement dialog AND the action target remains clickable while the dialog is opening
skip_if: the action target is disabled / hidden the moment the action fires (single-action gate already in place) OR there is no confirm dialog (action is direct)
scenario_template: "Open <surface> in a state that makes <action> show a <dialog_type> (e.g. unsaved changes). Click <action_trigger> three times in rapid succession (faster than dialog render latency). Expectation: exactly one <dialog_type> is shown; no duplicate / stacked dialogs accumulate; dismissing the single dialog returns to a clean state with no orphan modals behind it."
placeholders: [surface, action, action_trigger, dialog_type]
acceptance_invariants: [Exactly one confirm dialog is visible after N rapid clicks (N=3 to 5), No stacked / shadowed dialogs are present in the DOM after the rapid-click burst, Dismissing the dialog returns to a clean editor state — no second dialog appears underneath, Subsequent invocation of the same action (after the first dialog is dismissed) again shows exactly one new dialog]
target_category: Regression
applies_to_scenario_keywords: [rapid, click, x button, close, confirm, duplicate, stacked, multiple, popup, dialog]
applies_to_feature_keywords: [editor, report editor, close, save, convert, dialog]
tier: edge
source_evidence: [BCIN-7289 / BCIN-7709 — clicking the X (close) button multiple times in rapid succession opened multiple stacked confirm-to-close dialogs instead of one]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:29.158Z
---
## What this pattern is

A modal-opening action (close X, save, convert, delete) is typically wired as `onClick = () => setShowDialog(true)`. If the trigger target remains hit-testable while the dialog is opening, a rapid-click burst produces N independent dispatches that each push a new dialog onto the modal stack. The user sees a stack of identical confirm dialogs that must each be dismissed.

## Why the QA plan typically misses it

QA plans test 'click X, see confirm dialog' — a single interaction. The defect requires deliberately fast repeated clicks, which is not in the standard happy-path script. The defect is high-likelihood on slow machines where dialog render latency widens the race window.

## How to apply

For every modal-opening action in the feature (close, save, save-as, convert, delete, retry), add a rapid-click scenario (3-5 clicks within 200ms). Assert exactly one dialog and clean DOM. The fix is typically a single-flight guard — disable the trigger or set a 'dialog opening' flag the moment the first click fires.
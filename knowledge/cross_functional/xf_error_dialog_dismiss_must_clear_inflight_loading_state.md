---
pattern_id: xf_error_dialog_dismiss_must_clear_inflight_loading_state
title: Dismissing an error dialog must clear any in-flight loading state — editor must not be stuck spinning after OK
applies_when: feature surfaces a long-lived editor / authoring surface that issues asynchronous data-retrieval or save operations AND those operations can fail in a way that opens a modal error dialog while a loading indicator is still showing
skip_if: feature has no loading indicator OR feature has no error dialogs that interrupt in-flight operations (pure synchronous UI)
scenario_template: "Open <editor_surface>. Trigger an operation that issues an async request and shows a <loading_indicator> (e.g. <triggering_operation>). Cause the operation to fail such that an error dialog is shown while loading is still in flight (e.g. <error_condition>). Click OK / Dismiss on the error dialog. Expectation: the loading indicator clears, the editor returns to a usable interactive state, and the failed operation does not remain pinned as 'in progress'."
placeholders: [editor_surface, loading_indicator, triggering_operation, error_condition]
acceptance_invariants: [Dismissing the error dialog removes any loading spinner / progress indicator that was active when the error fired, Editor is interactive (menus, toolbar, content area all respond) immediately after dismiss, No 'stuck loading forever' state — user does not need to refresh / re-open / re-login to recover, A subsequent retry of the same operation (or a different operation) works without intermediate page reload]
target_category: Error Handling / Recovery
applies_to_scenario_keywords: [error, dismiss, ok, loading, spinner, infinite, stuck, recover, session, timeout, retrieval]
applies_to_feature_keywords: [editor, report editor, authoring, dossier, save, data retrieval, session]
tier: core
source_evidence: [BCIN-7289 / BCIN-7693 — session-out in new report editor showed 'unknown error'; dismissing the dialog left the editor stuck in loading forever, "BCIN-7289 / BCIN-7698 — 'cannot remove attribute due to view filter' error: after dismiss, the editor kept loading forever instead of returning to interactive state"]
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-05-23T02:02:29.158Z
---
## What this pattern is

When an async operation (save, data retrieval, attribute mutation, session refresh) fails, two things must happen on dismiss: the error dialog closes AND the loading state that was visible at the moment of failure clears. A common implementation gap is wiring the error dialog's OK to only dismiss the modal, leaving the upstream `isLoading` Redux/state bit set. The editor then renders as if the operation is still in flight, no interactive surface responds, and the only recovery path is a hard refresh.

## Why the QA plan typically misses it

QA plans test happy-path operations and test that error dialogs *appear* with the right message. They rarely test the post-dismiss interactive state. The defect is invisible in a screenshot — only behavioral testing (try to click a toolbar item after dismiss) catches it.

## How to apply

For every async operation that can show a modal error, add a post-dismiss assertion: after OK, the loading indicator is gone AND a follow-up interaction (menu click, toolbar action, attribute add) completes successfully. The two known repro paths from this feature are session expiry and view-filter attribute removal; both produced identical 'stuck loading' symptoms with different upstream causes — meaning the cleanup gap is in the shared dismiss handler, not in either error site.
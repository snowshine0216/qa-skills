---
title: Library Web Multi-Select — Context-Menu State Isolation and Batch Snapshot Creation
type: domain
tags: [library, dashboard, consumption, navigation, regression, mstr, qa, ui, snapshot]
source: qa-plan-orchestrator/BCIN-8729
source_files: []
source_history: [qa-plan-orchestrator/BCIN-8729, qa-plan-orchestrator/BCIN-8038]
created_at: 2026-06-16T04:47:46.719Z
updated_at: 2026-07-07T07:19:48.259Z
status: reviewed
---


Two distinct Library web multi-select behaviors are captured here. The first (BCIN-8729) is a context-menu state-isolation defect: when several normal cubes are multi-selected and the user opens the context menu on an *unselected* mosaic model, the menu must reflect only that mosaic's single-item selection state — not the ambient multi-selection — so it correctly offers "Edit in New Tab" rather than the multi-selection action set. The second (BCIN-8038) is a new feature, "Support to create snapshots with multiple selections," which extends single-object snapshot creation into a bounded 10-item batch reachable from two entry points (a 5-tab toolbar dialog and a 6-tab context-menu dialog), gated by four AND-ed display conditions, and executed as a sequential per-item create with history-list polling, one-by-one prompt dialogs, and a three-state batch notification. The two topics share the Library multi-selection surface but address different failure modes; both are preserved in full below.

## Key Facts

### Context-Menu Multi-Selection State Isolation (BCIN-8729)

- The defect: opening a context menu on an unselected mosaic model while other objects are multi-selected caused the multi-selection context menu to bleed through and appear instead of the single-item context menu.
- AC1: When normal cubes are multi-selected, the context menu on an unselected mosaic model must show "Edit in New Tab" (single-item action), not the multi-selection action set.
- AC2: The multi-selection context menu must not appear when right-clicking an unselected mosaic model; only the single-selection context menu applies.
- Scope of fix is specific to mosaic model objects; normal cubes participating in the multi-selection are unaffected.
- Fix: PR #23458 merged into m2021; verified fixed in build 11.6.0700.00573 (26.07).
- Parent feature: BCIN-8039 (multi-select open / edit-in-new-tab for Library objects). QA story: BCIN-8743.
- QA plan scope: 26 scenarios across 10 layers — EndToEnd (3), Core Functional Flows (6), Error Handling/Recovery (2), Regression/Known Risks (7), Compatibility (4), Security (2), i18n (2), Accessibility (2), Performance/Resilience (2), Out of Scope/Assumptions (4).
- Regression risk concentrates in the "Regression/Known Risks" layer (7 scenarios), indicating this context-menu selection-state boundary is a historically fragile area.

### Multi-Select Batch Snapshot Creation (BCIN-8038)

- Feature: BCIN-8038 "Support to create snapshots with multiple selections" extends Library web snapshot creation from a single object to a batch of selected objects.
- **Two entry points with different dialog surfaces:**
  - Toolbar entry shows a **5-tab** snapshot dialog.
  - Context-menu entry shows a **6-tab** dialog — the extra tab is **Browse Folders** (destination picker), which the toolbar flow omits.
- **Four AND-ed display conditions** gate visibility of the multi-select snapshot action; all four must be true simultaneously (a conjunction, not a fallback chain — any single failing condition hides the action).
- **10-selection cap:** the batch is bounded to at most 10 selected items. Selecting beyond 10 must be prevented/blocked rather than silently truncated — verify the boundary at exactly 10 and at 11.
- **Sequential per-item create workflow:** snapshots are created one item at a time (not a single bulk transaction), each followed by **5-second polling of the history list** to confirm the new snapshot materialized before advancing to the next item.
- **One-by-one prompt dialogs:** prompted objects surface their prompt dialog individually per item during the batch — the run pauses at each prompted object rather than collecting all prompts up front.
- **Three-state batch notification** reports the aggregate outcome: all-success, partial-success (some items failed), and all-failure are distinct terminal states; partial-success must enumerate which items failed.
- **Borrowed defect experience (no native QA history):** BCIN-8038 inherits risk from predecessor BCIN-721 / F43903. The six known single-snapshot defects map to multi-select analogs and should be re-verified per item in the batch context: **BCIN-794, BCIN-792, BCIN-779, BCIN-776, BCIN-773, BCIN-624**.
- **Multi-select regression amplification:** because the batch loops the single-item create, any predecessor defect that was intermittent for a single object can become deterministic or compounding across a 10-item batch (e.g., a prompt-dialog or history-poll edge case now recurs up to 10 times). Test each borrowed defect both as the first item and as a mid-batch item.

## Related

- [[open-and-edit-in-new-tab-for-multi-selected-library-objects-BCIN-8039]]
- [[copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819]]
- [[import-prompt-progress]]
- [[session-timeout-handling]]

## Evidence

- BCIN-8729 bug report and acceptance criteria (AC1, AC2) as described in the QA plan orchestrator run for BCIN-8729.
- PR #23458 merged into m2021; build 11.6.0700.00573 (26.07) used as verification baseline for BCIN-8729.
- QA story BCIN-8743 covers the full 26-scenario BCIN-8729 test plan referenced above.
- BCIN-8038 QA planning run — "Support to create snapshots with multiple selections" (Library web multi-select batch snapshot creation): entry points (toolbar 5-tab vs context-menu 6-tab incl. Browse Folders), four AND-ed display conditions, 10-selection cap, sequential per-item create with 5-second history-list polling, one-by-one prompt dialogs, three-state batch notification.
- Predecessor BCIN-721 / F43903 single-snapshot defect corpus — borrowed defect mapping: BCIN-794, BCIN-792, BCIN-779, BCIN-776, BCIN-773, BCIN-624 and their multi-select analogs.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
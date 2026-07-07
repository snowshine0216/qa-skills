---
title: Multi-Select Batch Snapshot Creation (Library Web)
type: domain
tags: [mstr, library, qa, ui, snapshot]
source: qa-plan-orchestrator/BCIN-8038
source_files: []
created_at: 2026-07-06T00:00:00Z
updated_at: 2026-07-06T00:00:00Z
status: draft
---


BCIN-8038 ("Support to create snapshots with multiple selections") extends Library web snapshot creation from a single object to a batch of selected objects. Two entry points expose the flow with slightly different dialog surfaces, a set of four AND-ed display conditions gate when the action appears, and the batch is bounded to a 10-selection cap. Under the hood the feature performs a sequential per-item create with 5-second history-list polling, one-by-one prompt dialogs, and a three-state batch notification. Because the feature has no prior QA history of its own, its defect risk is inherited from the predecessor single-snapshot work (BCIN-721 / F43903), whose six known snapshot defects map directly onto multi-select analogs.

## Key Facts

- **Two entry points with different dialog surfaces:**
  - Toolbar entry shows a **5-tab** snapshot dialog.
  - Context-menu entry shows a **6-tab** dialog — the extra tab is **Browse Folders** (destination picker), which the toolbar flow omits.
- **Four AND-ed display conditions** gate visibility of the multi-select snapshot action; all four must be true simultaneously for the action to appear (the condition is a conjunction, not a fallback chain — any single failing condition hides the action).
- **10-selection cap:** the batch is bounded to at most 10 selected items. Selecting beyond 10 must be prevented/blocked rather than silently truncated — verify the boundary at exactly 10 and at 11.
- **Sequential per-item create workflow:** snapshots are created one item at a time (not a single bulk transaction), each followed by **5-second polling of the history list** to confirm the new snapshot materialized before advancing to the next item.
- **One-by-one prompt dialogs:** prompted objects surface their prompt dialog individually per item during the batch — the run pauses at each prompted object rather than collecting all prompts up front.
- **Three-state batch notification** reports the aggregate outcome: all-success, partial-success (some items failed), and all-failure are distinct terminal states; partial-success must enumerate which items failed.
- **Borrowed defect experience (no native QA history):** BCIN-8038 inherits risk from predecessor BCIN-721 / F43903. The six known single-snapshot defects map to multi-select analogs and should be re-verified per item in the batch context:
  - **BCIN-794**
  - **BCIN-792**
  - **BCIN-779**
  - **BCIN-776**
  - **BCIN-773**
  - **BCIN-624**
- **Multi-select regression amplification:** because the batch loops the single-item create, any predecessor defect that was intermittent single-object can become deterministic or compounding across a 10-item batch (e.g., a prompt-dialog or history-poll edge case now recurs up to 10 times). Test each borrowed defect both as the first item and as a mid-batch item.

## Related

- [[import-prompt-progress]]
- [[session-timeout-handling]]

## Evidence

- BCIN-8038 QA planning run — "Support to create snapshots with multiple selections" (Library web multi-select batch snapshot creation): entry points (toolbar 5-tab vs context-menu 6-tab incl. Browse Folders), four AND-ed display conditions, 10-selection cap, sequential per-item create with 5-second history-list polling, one-by-one prompt dialogs, three-state batch notification.
- Predecessor BCIN-721 / F43903 single-snapshot defect corpus — borrowed defect mapping: BCIN-794, BCIN-792, BCIN-779, BCIN-776, BCIN-773, BCIN-624 and their multi-select analogs.

## Usage

Compiled by qa-plan-orchestrator LLM compile step for source `qa-plan-orchestrator/BCIN-8038`.
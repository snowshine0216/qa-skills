---
title: Library Web Multi-Select and Report Authoring — State Isolation, Batch Snapshots, and Advanced Sort Editor
type: domain
tags: [library, report, dashboard, consumption, authoring, navigation, snapshot, metric-editor, bi-web, regression, i18n, accessibility, workstation, ui, mstr, qa]
source: qa-plan-orchestrator/BCIN-8729
source_files: []
source_history: [qa-plan-orchestrator/BCIN-8729, qa-plan-orchestrator/BCIN-8337]
created_at: 2026-06-16T04:47:46.719Z
updated_at: 2026-07-14T08:34:00.154Z
status: reviewed
---



This article consolidates three MicroStrategy Library web features that all live on the shared authoring/consumption surface but address different behaviors and failure modes. **BCIN-8729** is a context-menu state-isolation defect: when several normal cubes are multi-selected and the user opens the context menu on an *unselected* mosaic model, the menu must reflect only that mosaic's single-item selection state — offering "Edit in New Tab" rather than the multi-selection action set. **BCIN-8038** ("Support to create snapshots with multiple selections") extends single-object snapshot creation into a bounded 10-item batch reachable from two entry points, gated by four AND-ed display conditions, and executed as a sequential per-item create with history-list polling, one-by-one prompt dialogs, and a three-state batch notification. **BCIN-8337** ("Advanced Sort Editor — Column-Axis Metric Sort") brings Library web Report the ability to sort report rows by a metric that lives on the column axis via the Advanced Sort Editor — web parity of the Developer/Workstation Report Editor > Data > Sorting behavior, gated to Library Report mode only for release 26.08. All three touch shared multi-selection or sort-editor code, so regression discipline is a recurring theme; each topic is preserved in full below.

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

### Advanced Sort Editor — Column-Axis Metric Sort (BCIN-8337)

- **What ships:** Library web Report can sort rows by a metric on the column axis via the Advanced Sort Editor — parity of Developer/Workstation Report Editor > Data > Sorting. Target release 26.08.
- **Version skew to watch:** the customer full-parity ER (BCIN-7389, Bundesagentur für Arbeit, case CS1013982) targets 26.09, one release ahead of the 26.08 BCIN-8337 delivery.
- **Requirement provenance:** BCIN-8337 has an empty description; substance is in child BCIN-9017 (implementation) and BCIN-7389 (customer ER). 6 acceptance criteria (AC1–AC6) were derived from BCIN-7389; 40 testable design contracts (CT1–CT40) were extracted from the design doc.
- **Scope gate (design-authoritative):** feature is gated to Library Report mode only — a feature gate of `library-report check + 26.08 version check + include-column-metrics flag`. Modern Grid in Dashboard/Dossier and old Web are **explicitly excluded** this release ("maybe extend to modern grid, TBD"). Design scenario 5 asserts Dashboard/Dossier shows NO column-axis metric sort options.
- **Coverage reconciliation:** Report surface gets POSITIVE coverage. Modern Grid in Dashboard is covered as a NEGATIVE/guardrail surface (verify the feature is correctly absent). Dashboard positive coverage is recorded under Out of Scope.
- **Shared-backend regression is real:** the change touches shared sort-editor backend that the Report path uses — a new sort-editor bean-helper overload, an advanced-sort data transform, a shared advanced-sort-layout hierarchical-checkbox change, plus two document-controller null-safety crash guards. Shared-path regression risk exists even though the old-Web end-user surface is excluded.
- **Sort-key encoding (load-bearing):** the column-axis metric sort key encodes the metric GUID plus the row-element context, format `4!{metricGUID}!!!{rowElemList}!2`; the selector displays `{MetricName}; {rowDisplayPath}`.
- **Selector shape:** a **two-level selector** (metric → row-element context) appears when metrics sit on the column axis; a **flat dropdown** remains for metrics on the row axis (unchanged path).
- **Developer parity reference (sourced separately, not in the design doc):** Developer's Sorting dialog Columns tab exposes Sort By (metric), Criteria (which metric/intersection), Order (ascending/descending), and Total Position; ties fall through hierarchical keys to the default order; the sort persists on the report definition and takes precedence on re-execution — this grounds the Library save/round-trip requirement.
- **Guardrail (must-not-break):** existing "sort by column → attribute" already works and must remain untouched. The change is additive (a column-metrics unit builder) and is tested as a regression, not redesigned.
- **i18n + accessibility required:** the Advanced Sort Editor / two-level selector adds and changes UI strings, so German customer-locale i18n coverage and accessibility coverage (keyboard + screen reader) are mandated.
- **QA plan shape:** 67 scenarios across all 10 canonical layers; 16 fixtures — 9 report layouts (incl. degenerate, hierarchical, tie, and no-sort-data cases), 1 negative modern-grid dashboard, author + viewer users, German/English locale users, and 26.08 + pre-26.08 builds.
- **Known gap:** Figma frame capture was unavailable (Chrome had no remote-debug port), so the exact gesture that opens the Advanced Sort Editor is unverified against the design frames.

## Related

- [[open-and-edit-in-new-tab-for-multi-selected-library-objects-BCIN-8039]]
- [[copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819]]
- [[import-prompt-progress]]
- [[session-timeout-handling]]
- [[capability-matrix-advanced-sort]]
- [[report-editor-selectors]]
- [[sortable-element-list-in-the-report-view-filter-editor-bcin-8211-BCIN-8211]]
- [[language-preference-requires-relogin]]

## Evidence

- BCIN-8729 bug report and acceptance criteria (AC1, AC2) as described in the QA plan orchestrator run for BCIN-8729.
- PR #23458 merged into m2021; build 11.6.0700.00573 (26.07) used as verification baseline for BCIN-8729.
- QA story BCIN-8743 covers the full 26-scenario BCIN-8729 test plan referenced above.
- BCIN-8038 QA planning run — "Support to create snapshots with multiple selections" (Library web multi-select batch snapshot creation): entry points (toolbar 5-tab vs context-menu 6-tab incl. Browse Folders), four AND-ed display conditions, 10-selection cap, sequential per-item create with 5-second history-list polling, one-by-one prompt dialogs, three-state batch notification.
- Predecessor BCIN-721 / F43903 single-snapshot defect corpus — borrowed defect mapping: BCIN-794, BCIN-792, BCIN-779, BCIN-776, BCIN-773, BCIN-624 and their multi-select analogs.
- qa-plan-orchestrator/BCIN-8337 — Confluence design doc (page 6441893983).
- design_contracts CT1–CT40 (extracted design contracts) for BCIN-8337.
- Jira BCIN-8337 (parent, empty description), BCIN-9017 (implementation story), BCIN-7389 (customer ER, Bundesagentur für Arbeit, case CS1013982; AC1–AC6).
- developer_parity_research (Developer Sorting dialog Columns tab: Sort By / Criteria / Order / Total Position).
- figma_metadata for BCIN-8337 (frame capture unavailable — no Chrome remote-debug port).

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
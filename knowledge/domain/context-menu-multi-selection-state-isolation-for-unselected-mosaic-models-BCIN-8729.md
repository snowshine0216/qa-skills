---
title: Context Menu Multi-Selection State Isolation for Unselected Mosaic Models
type: domain
tags: [library, dashboard, consumption, navigation, regression]
source: qa-plan-orchestrator/BCIN-8729
source_files: []
created_at: 2026-06-16T04:47:46.719Z
updated_at: 2026-06-17T07:45:50.679Z
status: reviewed
---



When multiple normal cubes are selected in the Library and the user opens the context menu on an unselected mosaic model, the context menu must reflect only the single-item selection state of that mosaic model, not the ambient multi-selection state. This bug (BCIN-8729) caused the multi-selection context menu to bleed through to the unselected mosaic, incorrectly offering multi-selection actions instead of the single-item actions (including "Edit in New Tab"). The fix was merged into m2021 via PR #23458 and is verified in build 11.6.0700.00573 (26.07). The parent feature enabling multi-select open/edit-in-new-tab is BCIN-8039; the QA story is BCIN-8743.

## Key Facts

- The defect: opening a context menu on an unselected mosaic model while other objects are multi-selected caused the multi-selection context menu to appear instead of the single-item context menu.
- AC1: When normal cubes are multi-selected, the context menu on an unselected mosaic model must show "Edit in New Tab" (single-item action), not the multi-selection action set.
- AC2: The multi-selection context menu must not appear when right-clicking an unselected mosaic model; only the single-selection context menu applies.
- Fix: PR #23458 merged into m2021; verified fixed in build 11.6.0700.00573 (26.07).
- Parent feature: BCIN-8039 (multi-select open/edit in new tab for Library objects).
- QA plan scope: 26 scenarios across 10 layers — EndToEnd (3), Core Functional Flows (6), Error Handling/Recovery (2), Regression/Known Risks (7), Compatibility (4), Security (2), i18n (2), Accessibility (2), Performance/Resilience (2), Out of Scope/Assumptions (4).
- Regression risk is highest in the "Regression/Known Risks" layer (7 scenarios), indicating this context menu selection-state boundary is a historically fragile area.
- The fix is specific to mosaic model objects; normal cubes participating in the multi-selection are unaffected.

## Related

- [[open-and-edit-in-new-tab-for-multi-selected-library-objects-BCIN-8039]]
- [[copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819]]

## Evidence

- BCIN-8729 bug report and acceptance criteria (AC1, AC2) as described in the QA plan orchestrator run for BCIN-8729.
- PR #23458 merged into m2021; build 11.6.0700.00573 (26.07) used as verification baseline.
- QA story BCIN-8743 covers the full 26-scenario test plan referenced above.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
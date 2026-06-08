---
title: Open and Edit in New Tab for Multi-Selected Library Objects
type: domain
tags: [library, dashboard, navigation, authoring, consumption, report]
source: qa-plan-orchestrator/BCIN-8039
source_files: []
created_at: 2026-06-08T07:48:14.603Z
updated_at: 2026-06-08T07:48:14.603Z
status: draft
---


BCIN-8039 introduces "Open in New Tab" and "Edit in New Tab" context menu entries on Library Home for multi-selected dashboards, reports, and documents, enabling users to view or edit several objects simultaneously in separate browser tabs or windows. The feature is scoped exclusively to the Library Home first-party (FA) surface and is intentionally absent from all embedding and add-in surfaces. A hard cap of MAX_TABS=10 suppresses both context menu entries whenever more than ten objects are selected, preventing browser tab floods. Three acceptance criteria drive the feature: adding the new context menu options after multi-selection (AC1), simultaneous multi-object viewing and editing in separate Library windows (AC2), and parallel report execution in Library (AC3).

## Key Facts

- **Surface scope**: "Open in New Tab" and "Edit in New Tab" are available only on Library Home (FA surface); both entries are explicitly excluded from all embedding and add-in surfaces.
- **MAX_TABS=10 cap**: When the multi-selection count exceeds 10 objects, both context menu entries are suppressed entirely; the threshold is a named design constant and a testable boundary.
- **URL encoding**: Tabs are opened using `viewMedia` URL encoding; correct parameter construction is a design contract (CT1–CT41 coverage).
- **Pendo tracking**: Two analytics events are expected on each invocation — `LIBRARY_ITEM_CONTEXT_MENU_OPEN_IN_NEW_TAB` and `LIBRARY_ITEM_CONTEXT_MENU_EDIT_IN_NEW_TAB`; absence of these events is a regression signal.
- **Privilege boundary**: View-only users must not be able to invoke "Edit in New Tab"; the context menu entry must be absent or disabled for users lacking edit privileges. This was a blocking finding (BF-1) in phase 5a review.
- **Plan scale**: Final validated QA plan covers 49 scenarios across 10 canonical top layers, including 3 end-to-end journey-typed scenarios; 35 mandatory coverage candidates and 38 scenario units were mapped in phase 3.
- **Design contracts**: 41 design contracts (CT1–CT41) were identified from Confluence and Jira evidence; all are required to be covered before the plan is considered complete.
- **QA pipeline halts**: The orchestration run encountered three validation-failed halts — phase 4b (silent privilege-boundary coverage regression), phase 5a (missing context audit row and removed scenario without source evidence), and phase 6 (unchanged rewrite claim). These are process signals indicating the privilege boundary and embedding-exclusion scenarios require explicit traceability.
- **Phase 5a blocking findings**: BF-1 duplicate privilege boundary scenario, BF-2 non-canonical top-layer assignments, BF-3 missing artifact lookup; all three must be resolved before the plan can proceed to execution.
- **Parallel execution**: AC3 explicitly requires that multiple reports can execute in parallel when opened via this feature; parallel execution load and ordering behavior are in scope for regression.

## Related

- [[browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624]]
- [[copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819]]
- [[xf_mode_flag_leaks_across_navigation_entry_points]]
- [[xf_browser_refresh_on_orphaned_navigation_state]]
- [[xf_action_button_gated_during_initial_render_not_only_inflight]]
- [[xf_parent_close_confirm_must_fire_regardless_of_child_modal_state]]

## Evidence

- `jira_issue_BCIN-8039.md` — primary Jira ticket with AC1–AC3 and feature description (phase 1 Jira sub-agent output)
- `jira_related_issues_BCIN-8039.md` — related issue linkage from Jira (phase 1 Jira sub-agent output)
- `confluence_design_BCIN-8039.md` — design documentation including MAX_TABS constant, surface exclusions, and viewMedia URL scheme (phase 1 Confluence sub-agent output)
- `design_contracts_BCIN-8039.md` — full CT1–CT41 design contract enumeration covering visibility rules, Pendo events, embedding exclusions, and privilege boundary (phase 1 Confluence sub-agent output)
- `phase3_output.md` — coverage mapping: 35 mandatory candidates (C1–C35), 38 scenario units (S1–S38), 3 AC traceability rows
- `phase4a_output_r1.md` — 44 scenarios across 39 subcategories with full CT1–CT41 design contract coverage
- `phase4b_output_r1.md` — 51 executable scenarios across all canonical top layers; Journey Synthesis Table (10 rows)
- `phase5a_review_output_r1.md` — blocking findings BF-1 (duplicate privilege boundary), BF-2 (non-canonical layers), BF-3 (missing artifact lookup); disposition: return phase5a
- `halt_phase4b.md` — validation failure: silent coverage regression on "Privilege Boundary — View-Only User Cannot Edit via Edit in New Tab" scenario
- `halt_phase5a.md` — validation failure: missing context audit row and removed scenario without source evidence
- `halt_phase6.md` — validation failure: rewrite claim fragment unchanged between before/after drafts

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
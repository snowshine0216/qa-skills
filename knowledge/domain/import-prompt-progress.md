---
title: Prompt Element Import and Hierarchy Element Browsing
type: domain
tags: [prompt, report, authoring, import, attribute-editor, view-filter, report-filter, navigation, selector, regression, i18n, accessibility, performance, security]
source: qa-plan-orchestrator/BCED-4945
source_files: ""
source_history: [qa-plan-orchestrator/BCED-4945, qa-plan-orchestrator/BCIN-7624]
created_at: 2026-04-10T14:30:00Z
updated_at: 2026-06-17T07:45:50.679Z
status: reviewed
---


# Prompt Element Import and Hierarchy Element Browsing

This article covers two related MicroStrategy element-handling capabilities. First, prompt element import: only 2 of 6 prompt types support "Allow element import" (Attribute Qualification and Hierarchy Qualification), with an import progress indicator that polls via a REST API endpoint. Second, the BCIN-7624 feature for browsing attribute elements inside a User Hierarchy: a hierarchical tree view in the BI Web filter qualification panel that supports incremental scroll fetch, multi-select with cross-fetch persistence, drag-and-drop and right-click add-to-filter (edit mode only), live search, and drill-down that stops at leaf nodes and locked attributes. The combined QA coverage spans the 6-prompt-type matrix plus 96 scenarios across 10 canonical layers, tracking defects BCIN-8247, BCIN-8241, and BCIN-8235 as analog gate regression watches.

## Key Facts

### Prompt type support for element import

- **Attribute Qualification prompt**: supports "Allow element import" checkbox on the Qualification tab.
- **Hierarchy Qualification prompt**: supports "Allow element import" checkbox on the Qualification tab.
- **Metric Qualification prompt**: has a Qualification tab but does NOT have the import checkbox.
- **Element List prompt**: no Qualification tab at all.
- **Value Prompt**: no Qualification tab at all.
- **Object Prompt**: no Qualification tab at all.
- Only 2 of the 6 prompt types support "Allow element import" (Attribute Qualification and Hierarchy Qualification).
- The import progress indicator uses a REST API polling mechanism.
- Import state interacts with save behavior (see related articles).

### Hierarchy tree view and navigation (BCIN-7624)

- **Tree view & object path display**: the panel renders a hierarchical tree; the current drill path is always shown to orient the user within the hierarchy.
- **Entry constraint — leaf & locked stop drill-down**: navigating to a leaf node or a locked attribute terminates further drill; the UI must clearly indicate the stop condition.
- **Search**: live incremental search returns results as the user types.

### Fetch, selection, and filter behavior (BCIN-7624)

- **Incremental fetch on scroll**: elements beyond 100 are loaded lazily on scroll; fetch must complete in <2 s; multi-select state must survive across incremental loads (BCIN-8241 regression watch).
- **Drag-and-drop is edit-mode only**: DnD to the filter qualification panel is blocked in view mode; right-click "Add to Filter" is the alternative path.
- **Filter append logic**: when the same attribute already exists at root level in the filter, added elements are appended rather than creating a duplicate filter entry.

### Regression watches (analog gates)

- **DateTime attribute (BCIN-8247, HIGH × 3 gates)**: three scenarios gate on BCIN-8247 being resolved before the DateTime add-to-filter path is considered passing.
- **Selection state (BCIN-8241, HIGH × 1 gate)**: one scenario gates on BCIN-8241 for selection persistence after incremental scroll.
- **String attribute right-click filter (BCIN-8235)**: fixed defect; covered as a regression watch to confirm the fix holds.

### Cross-cutting quality attributes (BCIN-7624)

- **Error recovery**: server error during browse and filter-qualification creation failure both require graceful UI recovery with actionable messaging.
- **Security**: hierarchy access is restricted by entitlements; view-mode DnD prevention is enforced at the UI layer.
- **i18n**: non-English UI labels and non-ASCII element values must display correctly and survive round-trip into filter qualifications.
- **Accessibility**: full keyboard navigation through the hierarchy tree and screen-reader announcements for expand/collapse and selection state are required.
- **Performance baseline**: initial hierarchy panel render must complete in <3 s; each incremental fetch in <2 s under nominal load.
- **Deployment parity**: on-premises and cloud deployments are both in scope; no BI Web–specific divergence is expected.
- **Scope boundary**: BCIN-7565 (custom hierarchy element refresh) is partially deferred; scenarios dependent on that fix are tagged Out-of-Scope P3.

## Related

- [[import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945]]
- [[prompt-file-import-datatransfer]]
- [[report-editor-selectors]]
- [[session-timeout-handling]] — session expiry can interrupt long-running imports
- [[language-preference-requires-relogin]]
- [[system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681]]

## Evidence

- **BCED-4945** — original Jira ticket mapping all 6 prompt types and their "Allow element import" support.
- **BCIN-7624** — Primary Jira story: Browse Attributes Elements inside a User Hierarchy. Design doc: https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/6139642126/BCIN-7624+Browse+Attribtues+Elements+inside+a+User+Hierarchy
- **BCIN-7391** — Core parent story underpinning the hierarchy browsing capability.
- **BCIN-7565** — Custom hierarchy element refresh (partially deferred); Out-of-Scope P3 scenarios tagged accordingly.
- **BCIN-8235** — Fixed defect: string attribute right-click add-to-filter; covered as regression watch (FR-5 quality refactor).
- **BCIN-8241** — Open defect (HIGH): selection state lost after incremental scroll; analog gate applied to one scenario (FR-3 quality refactor).
- **BCIN-8247** — Open defect (HIGH): DateTime attribute add-to-filter failure; analog gate applied to three scenarios (FR-2 quality refactor).
- QA plan phases 1–6 completed; 96 scenarios, 30 subcategories, 10 canonical layers; 7 few-shot rewrites applied in Phase 6 quality refactor; 0 blocking checkpoints, 11 advisory checkpoints.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
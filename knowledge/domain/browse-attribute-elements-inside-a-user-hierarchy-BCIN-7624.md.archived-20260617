---
title: Browse Attribute Elements Inside a User Hierarchy
type: domain
tags: [report, prompt, attribute-editor, view-filter, report-filter, authoring, navigation, selector, regression, i18n, accessibility, performance, security]
source: qa-plan-orchestrator/BCIN-7624
source_files: []
created_at: 2026-05-18T04:12:46.208Z
updated_at: 2026-05-18T04:12:46.208Z
status: draft
---


The BCIN-7624 feature enables users to browse attribute elements inside a User Hierarchy through a hierarchical tree view within the BI Web filter qualification panel. Users can incrementally fetch elements via scroll, perform multi-select with persistence across fetches, drag-and-drop or right-click to add elements to filters (edit mode only), and search elements with live incremental results. Drill-down stops at leaf nodes and locked attributes. The QA plan covers 96 scenarios across 10 canonical layers and tracks three open/recently-fixed defects (BCIN-8247, BCIN-8241, BCIN-8235) as analog gate regression watches.

## Key Facts

- **Tree View & Object Path Display**: The panel renders a hierarchical tree; the current drill path is always shown to orient the user within the hierarchy.
- **Incremental fetch on scroll**: Elements beyond 100 are loaded lazily on scroll; fetch must complete in <2 s; multi-select state must survive across incremental loads (BCIN-8241 regression watch).
- **Entry constraint — leaf & locked stop drill-down**: Navigating to a leaf node or a locked attribute terminates further drill; the UI must clearly indicate the stop condition.
- **Drag-and-drop is edit-mode only**: DnD to the filter qualification panel is blocked in view mode; right-click "Add to Filter" is the alternative path.
- **Filter append logic**: When the same attribute already exists at root level in the filter, added elements are appended rather than creating a duplicate filter entry.
- **DateTime attribute regression (BCIN-8247 × 3 gates)**: Three scenarios gate on BCIN-8247 being resolved before the DateTime add-to-filter path is considered passing.
- **Selection state regression (BCIN-8241 × 1 gate)**: One scenario gates on BCIN-8241 (HIGH) for selection persistence after incremental scroll.
- **String attribute right-click filter (BCIN-8235)**: Fixed defect; covered as a regression watch to confirm the fix holds.
- **Error recovery**: Server error during browse and filter-qualification creation failure both require graceful UI recovery with actionable messaging.
- **Security**: Hierarchy access is restricted by entitlements; view-mode DnD prevention is enforced at the UI layer.
- **i18n**: Non-English UI labels and non-ASCII element values must display correctly and survive round-trip into filter qualifications.
- **Accessibility**: Full keyboard navigation through the hierarchy tree and screen-reader announcements for expand/collapse and selection state are required.
- **Performance baseline**: Initial hierarchy panel render must complete in <3 s; each incremental fetch in <2 s under nominal load.
- **Deployment parity**: On-premises and cloud deployments are both in scope; no BI Web–specific divergence is expected.
- **Scope boundary**: BCIN-7565 (custom hierarchy element refresh) is partially deferred; scenarios dependent on that fix are tagged Out-of-Scope P3.

## Related

- [[import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945]]
- [[import-prompt-progress]]
- [[prompt-file-import-datatransfer]]
- [[report-editor-selectors]]
- [[session-timeout-handling]]
- [[language-preference-requires-relogin]]
- [[system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681]]

## Evidence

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
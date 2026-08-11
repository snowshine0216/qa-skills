## 📊 QA Summary

### 1. Feature Overview

| Field | Value |
| --- | --- |
| Feature | BCIN-8337 |
| Release | 26.08 |
| QA Owner | |
| SE Design | |
| UX Design | https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3?node-id=150-1553&t=YF5nKJMRHdacM77e-1 |

### 2. Background & Solution

- **Background:** The Advanced Sort Editor allows users to define sort rules for report grids. Previously, metric-based column sorting was only available when metrics were on the row axis. When metrics were placed on the column axis - a valid layout with attributes on rows and metrics across columns - no metric-based sort options were available for the column axis. This feature adds column-axis metric sort support so users can sort columns by metric values in this layout configuration.
- **Scope:** Backend (biweb) - SortEditorBeanHelper, AdvSortDataTransform; Frontend (mojojs) - DocController, SortRulesPanel, TwoLevelSelect (new component), AdvancedSortLayout.
- **Problem:** The existing code path in SortEditorBeanHelper.getReportColSortUnits() enumerates attribute/consolidation/dimension units on column titles. If metricsIsOnRow and rowTitles.size()==1, it calls addRowMetricsUnits(). There is no handling for metrics on the column axis. This asymmetry meant users could sort by row-axis metric values but not column-axis metric values.
- **Solution — Backend (biweb):** SortEditorBeanHelper gains a new overload getReportColSortUnits(vb, appContext, includeColMetrics) that detects metricsIsOnCol via template.getAxis(DssXmlAxisNameColumns).containsMetrics(). When both metricsIsOnCol and includeColMetrics are true, it calls the new addColMetricsUnits() method, which collects metric headers from column headers (leaf-level entries where isLastRow() && headerType == DssXmlTypeMetric), builds row-element combinations by walking the parent chain for each row header (semicolon-separated, ancestors first), generates a sort key in the format 4!{metricGUID}!!!{rowElemList}!2, and generates a display string in the format {MetricName}; {rowDisplayPath}. AdvSortDataTransform reads includeColMetrics from the request keys and passes it to the overloaded getReportColSortUnits; the RWGridStyle task (getAdvSortData) then includes col-axis metric sort options in the existing cols array.
- **Solution — Frontend (mojojs):** DocController adds includeColMetrics: true to the getAdvSortData request when mstrApp.isLibraryReport, adds null-safety for gridInfo.sorts access, and adds a null guard in addOPToAxisItems for a missing items array. SortRulesPanel detects grouped column-axis metric options by checking if any option's sort key matches the pattern 4!{guid}!!!{elems}!2, and renders the new TwoLevelSelect component instead of the flat Select dropdown when such options exist. TwoLevelSelect provides a metric selector (Level 1, deduplicated by metric GUID, label before "; " in the display string) and a row-context selector (Level 2, filtered to the selected metric's options, label after "; "); changing Level 1 auto-selects the first row-context option of the new metric group. AdvancedSortLayout fixes hierarchical sort checkbox logic: visibility condition becomes hrlPref !== '0' && hrlPref !== null (previously hrlPref === '1'), and submit sends rp: hrlSortChecked ? '1' : '0' instead of always '0'.
- **Out of Scope:** Feature is gated to Library Report mode only (mstrApp.isLibraryReport) — Dashboard/Dossier and old Web are excluded from this release; a future modern-grid extension is under consideration but not scheduled for this release. The existing sort key format and IServer sort protocol are reused, so no server-side (IServer) changes are required beyond the Web layer.

### 3. Code Changes Summary

| Repository | PR | Type | Defects Fixed | Risk Level | Notes |
| --- | --- | --- | --- | --- | --- |
| mstr-kiai/admin-rest | #10947 | Feature PR | — | LOW | Created by haoxu_mstr for m2021 on 2026-06-21; closed ~4 minutes later, never merged. Superseded by PR #10948 in the same repository. |
| mstr-kiai/admin-rest | #10948 | Feature PR | — | MEDIUM | Merged replacement for closed PR #10947; adds includeFormValues query parameter to GET /attributes/{id}/elements, paired with a same-day frontend PR in react-qualification-panel#616. |
| mstr-kiai/productstrings | #16166 | Feature PR | — | LOW | Created by haoxu_mstr for m2021 on 2026-07-06; adds the localized 'Criteria' column-title string used by the Advanced Sort Editor. |
| mstr-kiai/mojojs | #9850 | Feature PR | — | MEDIUM | Created by haoxu_mstr for m2021 on 2026-07-15; fixes rp param propagation on multi-xtab sort, locks the hierarchical-sort checkbox in outline mode, and adds a 'None' subtotal default to the Advanced Sort dialog. |
| mstr-kiai/mojojs | #9889 | Defect Fix | BCIN-9098 | MEDIUM | Fixes delete-icon padding in the wide grid layout of the Advanced Sort editor; also reverts a regression accidentally introduced by PR #9872 in TwoLevelSelect's isCriteriaDisabled condition. |
| mstr-kiai/biweb | #33420 | Defect Fix | BCIN-9100 | MEDIUM | Widens the condition in SortEditorBeanHelper.getReportColSortUnits so row-axis metrics are surfaced as sortable even when other row attributes are present. |
| mstr-kiai/mojojs | #9857 | Defect Fix | BCIN-9115 | LOW | Sets explicit width/min-height on the Advanced Sort React editor container to prevent it rendering collapsed on Android WebView for outline reports. |
| mstr-kiai/biweb | #33436 | Defect Fix | BCIN-9142 | MEDIUM | Adds sort options for row-metric x attribute-element combinations and independent per-axis hierarchical sort (rp/colRp) across the legacy Mojo and modern-grid SDK paths. |
| mstr-kiai/mojojs | #9872 | Defect Fix | BCIN-9145 | HIGH | Fixes stale TwoLevelSelect activeGUID state on tab switch and splits the rp flag into rp/colRp across the React-to-Mojo stack; 2nd of 3 PRs touching AdvancedSortLayout.tsx within 3 weeks, with an unresolved automated-review stale-state concern. |
| mstr-kiai/biweb | #33442 | Defect Fix | BCIN-9184 | MEDIUM | Deduplicates sort-option generation in SortEditorBeanHelper.addRowMetricsWithRowElements for grids with more than one metric placed on rows. |
| mstr-kiai/biweb | #33447 | Defect Fix | BCIN-9189 | MEDIUM | Handles the empty-row-header case for column-metric sort units and adjusts the Metric vs MetricHierarchical sort-type selection logic for per-axis rp/subtotal combinations. |
| mstr-kiai/mojojs | #9904 | Defect Fix | BCIN-9204 | MEDIUM | Splits hierarchical-sort UI state initialization into its own effect and adds an outline-mode rpValue override in AdvancedSortLayout.tsx; 3rd merged PR touching this file in under 3 weeks. |

### 4. Overall QA Status

- **Test Status:** Pass with Conditions — 1 open P3 defect remains in progress against the outline-mode hierarchical sort flow (BCIN-9206); all 7 P1 defects identified in this scope are resolved, and all other QA scope tracked in the 76-scenario plan is complete pending this item's resolution.
- 18 defects were identified in the BCIN-8337 defect-analysis scope: 17 resolved (Done) and 1 open (In Progress).

**Open Defects**

1 defect remains open in the BCIN-8337 scope: a P3 issue where hierarchical sort with a "None" subtotal does not work correctly in outline mode. All P1 defects identified in this scope have been resolved (six fixed, one Will Not Fix), so the open item has low functional impact and is scoped to a single mode.

| Issue Key | Issue Summary | Priority |
| --- | --- | --- |
| BCIN-9206 | [Advanced Sort][Outline] Hierarchical Sort with 'None' subtotal in outline mode cannot work well | P3 |

### 5. Defect Status Summary

| Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 0 | 1 | 1 |
| Resolved | 0 | 7 | 0 | 10 | 17 |
| Total | 0 | 7 | 0 | 11 | 18 |

**Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical or P2/Medium defects were identified in this batch.

### 6. Test Coverage

- **End-to-End (2 scenarios):** Full author journeys validating column-axis metric sort and hierarchical group-total sort end-to-end — defining the sort, applying it, saving the report, reopening it, and re-running it.
- **Core Functional Flows (29 scenarios):** Two-level selector (metric + row-context) behavior across all ten metric data types and grid positions, sort-criteria element-context scoping, Level 1/Level 2 selector interaction and metric deduplication, hierarchical group-total sort ordering and checkbox default/persistence, and sort-key encoding and grid-reorder behavior.
- **Error Handling / Recovery (4 scenarios):** Null-safety hardening when saved sort data or the axis items list is absent, and async load-failure recovery — error-dialog dismissal clears in-flight loading state, and a failed sort-options fetch surfaces actionable detail rather than a blank panel.
- **Regression / Known Risks (29 scenarios):** Row-axis metric sort regression baseline across all data types and grid positions, sort-mode and structure regression (quick-sort, advanced multi-key, hierarchical group-total, rank-shortcut; flat, cross-tab, hierarchical-nested, subtotaled, with-page-by structures), object-type sort regression (derived metric, metric (OP), derived attribute, custom group, multi-form attribute, consolidation), design-contract internal-model parity, and post-save dirty-flag integrity.
- **Compatibility (8 scenarios):** Feature gating and surface exclusion (26.08+ Library Report and Dashboard/Dossier modern grid vs. pre-26.08 build, classic old Web, and classic Web report run), and cross-platform parity against the Developer and Workstation baselines.
- **Security (1 scenario):** Authoring privilege boundary — column-axis metric sort authoring controls are confirmed unavailable to a Library user without report-authoring rights.
- **i18n (1 scenario):** German-locale author sees localized two-level selector strings with no raw resource-key flash.
- **Accessibility (1 scenario):** Two-level selector keyboard navigation and screen-reader role/label/state verification.
- **Performance / Resilience (1 scenario):** Column-axis metric sort responsiveness on a large metrics-on-columns grid — selector open time and grid reorder time within the standard interactive response budget.

### 7. Performance

N/A

### 8. Security / Compliance

N/A

### 9. Regression Testing

- **Row-axis metric sort baseline (12 scenarios):** Confirms the pre-existing flat-dropdown row-axis sort across all ten metric data types and grid positions is unchanged by the new column-axis metric sort path.
- **Sort-mode and structure regression (9 scenarios):** Quick-sort, advanced multi-key sort, hierarchical group-total sort, and rank-shortcut modes, plus flat, cross-tab, hierarchical-nested, subtotaled, and with-page-by report structures, verified against the shared sort-editor backend.
- **Object-type sort regression (6 scenarios):** Derived metric, metric (OP), derived attribute, custom group, multi-form attribute, and consolidation sort types verified for no regression on the shared backend.
- **Design-contract parity and dirty-flag integrity (2 scenarios):** Applied sort ordering checked against the design-contract internal model (confluence_raw_6441893983.md), and the post-save dirty flag confirmed to clear atomically so no spurious confirm-to-save prompt appears on report close.
- **Defect-driven regression signal:** 17 of the 18 tracked defects are resolved (Done), including all 7 P1s — BCIN-9100, BCIN-9108, BCIN-9135, BCIN-9142, BCIN-9184, and BCIN-9187 (fixed), plus BCIN-9136 (Will Not Fix); 1 P3 defect remains open (BCIN-9206, hierarchical sort with "None" subtotal in outline mode) and should be re-verified before sign-off.

### 10. Automation Coverage

- will be automated in Q3

### 11. Known Limitations

- N/A
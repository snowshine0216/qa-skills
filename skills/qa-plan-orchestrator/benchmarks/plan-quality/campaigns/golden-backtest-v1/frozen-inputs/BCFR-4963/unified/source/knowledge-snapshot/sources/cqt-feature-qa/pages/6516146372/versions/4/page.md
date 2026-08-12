## 📊 QA Summary

### 1. Feature Overview

| Field | Value |
| --- | --- |
| Feature | BCIN-8171 |
| Release | 26.08 |
| QA Owner | |
| SE Design | |
| UX Design | https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3?node-id=234-6124&t=8tcFym3F9SKy0Drb-0 |

### 2. Background & Solution

- **Background:** Users want the ability to display object information in the Library Report object browser, mirroring the grid display available in Strategy Developer. Grid display enables a richer user experience with sortable metadata columns. Feature targets release 26.08 and applies to all deployment types (VM and Container).
- **Problem:** The Library Report Object Browser currently renders objects as a flat virtual list without contextual metadata columns. Users cannot view attributes such as Owner, Type, Creation Time, Modification Time, Access level, or Description alongside object names, and cannot sort by these attributes or personalize column visibility — a significant experience gap compared to the Strategy Developer object browser.
- **Solution:** Grid mode renders the object list as an ag-Grid table instead of the virtual flat list, activated when `isGridMode={true}` is passed to `ObjectBrowser/FilterableObjectList`. Seven columns are defined: name (locked visible), type, owner, acg (access), dateCreated, dateModified, description. Attribute forms appear as individual separate columns. Users can toggle column visibility via the ag-Grid sidebar panel; preferences are persisted to localStorage key `objectBrowserGridColumnOptions`. Administrators configure default visible columns via the Application Editor (`initialDisplayedColumns` prop). Each column supports ascending/descending sort with text, number, and date comparators. Column widths are resizable and persisted. User preferences override admin defaults.

### 3. Code Changes Summary

| Repository | PR | Type | Defects Fixed | Risk Level | Notes |
| --- | --- | --- | --- | --- | --- |
| mstr-modules/react-object-browser | #464 | Defect Fix | BCIN-9129 | HIGH | Fixes sibling hierarchy enable state for SAP reports in Object Browser. |
| mstr-modules/react-report-editor | #1606 | Defect Fix | BCIN-9129 | MEDIUM | Dependency bump in react-report-editor pulling in BCIN-9129 fix from react-object-browser. |
| mstr-modules/react-object-browser | #471 | Defect Fix | BCIN-9130 | MEDIUM | Fixes column header truncation after switching from tree to flat view in Object Browser grid. |
| mstr-modules/react-object-browser | #466 | Defect Fix | BCIN-9131 | HIGH | Restores sort state when navigating back to parent folder from attribute children in data explorer. |
| mstr-modules/react-object-browser | #467 | Defect Fix | BCIN-9163 | LOW | Disables grid column header context menu in Object Browser host context. |
| mstr-modules/react-report-editor | #1608 | Defect Fix | BCIN-9163 | LOW | Dependency bump in react-report-editor including BCIN-9163 context menu disable fix. |
| mstr-modules/react-object-browser | #473 | Defect Fix | BCIN-9167 | HIGH | Fixes application crash when switching folders in popup tree after a search in Object Browser. |
| mstr-modules/react-object-browser | #469 | Defect Fix | BCIN-9169 | LOW | Fixes display of detailed prompt subtype in Library Object Browser to match Developer view. |
| mstr-kiai/productstrings | #16299 | Defect Fix | BCIN-9169 | LOW | Product string additions for detailed prompt subtype labels supporting BCIN-9169 fix. |
| mstr-modules/react-object-browser | #472 | Defect Fix | BCIN-9170 | LOW | Fixes Python query report incorrectly displaying type as FFSQL Report in Object Browser. |
| mstr-modules/react-object-browser | #470 | Defect Fix | BCIN-9172 | LOW | Fixes MDX folder/cube/dimension objects showing '8' as type value in Object Browser. |
| mstr-modules/react-qualification-panel | #643 | Defect Fix | BCIN-9176 | HIGH | Fixes Incorrect Date/Time value error when adding date attribute elements to report filter from Object Browser. |

### 4. Overall QA Status

- **Test Status:** Pass with Conditions — 1 defect remains open: BCIN-9130 (P1 — column header truncation when switching from tree to flat view).
- **Total test scenarios:** 45 (17 P1, 28 P2) across 8 QA plan sections covering EndToEnd, Core Functional Flows, Error Handling, Regression, Compatibility, Security, i18n, and Accessibility.
- **Feature scope:** Library Report Object Browser grid mode for release 26.08, targeting all deployment types.

### 5. Defect Status Summary

| Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 0 | 0 | 0 |
| Resolved | 0 | 4 | 1 | 4 | 9 |
| Total | 0 | 4 | 1 | 4 | 9 |

**Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical or P2/Medium defects were identified in this batch.

### 6. Test Coverage

- **EndToEnd (3 scenarios):** Three end-to-end journeys covering full browse-and-select workflows with metadata display (AC1: browse and sort object meta-information as in Strategy Developer; AC2: metadata displays and sorts ascending/descending like Developer; AC3: every supported object type displays its meta-information in Library).

- **Core Functional Flows (35 scenarios):** The largest section, covering grid mode rendering toggle (`isGridMode`), seven-column default visibility with locked Name column, Access Granted bit-description display formatting (Full Access, partial rights, no-translation), column show/hide persistence to localStorage (`objectBrowserGridColumnOptions`), ascending/descending sort with folder-first invariant, element list column building from `formValues` with incremental pagination, row and first-column interaction scope including drag-and-drop and hover affordance, cross-surface setting propagation between report editor and Web-Dossier, Application Editor admin default column configuration, data explorer API enrichment, and object-type coverage across 10 object types. Includes 4 cross-functional scenarios: drag lifecycle survival during DOM re-render (XF), hover affordance render stability (XF), object set membership parity across presentation modes (XF), and ACL-gated browse parity with legacy reference surface (XF).

- **Error Handling / Recovery (2 scenarios):** Covers folder-contents load failure (meaningful error message with retry path, visually distinct from empty folder) and element-list batch load failure on scroll (actionable error message rather than silent stop, retry path available).

- **Regression / Known Risks (1 scenario):** Post-m2021 branch-repoint regression smoke covering object tree load, folder expand, and single/multi-select object selection.

- **Compatibility (1 scenario):** Grid object browser enabled by default across all 7 deployment offers (MCE-VM, MEP-OnPrem, MCG-Container, MCE-GCP-Container, VMWare-Tanzu-Container, CMC-Container, MCP-VM) plus release version support on the standard compatibility matrix.

- **Security (1 scenario):** Limited user sees only permitted objects and cannot widen rights from the browser; ACL-gated browse parity with the Strategy Developer reference surface (XF cross-functional pattern).

- **i18n (1 scenario):** Column headers and date values render in the active interface locale (LOC_German vs LOC_English); Access Granted value is confirmed not translated (raw bit description retained across locales).

- **Accessibility (1 scenario):** [PENDING — QA plan accessibility scenario details were not expanded in the planner artifact seed; section count from distribution table confirms 1 scenario planned.]

### 7. Performance

*N/A*

### 8. Security / Compliance

- **Tested — Privilege boundary:** Verified that a limited user (USR_LimitedACG) sees only objects they are already permitted to access. The Access Granted column reports existing rights and provides no control to grant or widen access from inside the browser.
- **Tested — ACL parity with legacy reference surface (XF):** Verified that partial-permission objects are reachable in the Library object browser under exactly the same conditions as in the Strategy Developer reference surface, with no additional parent-folder browse check introduced by the new grid surface.

### 9. Regression Testing

- **Regression scope:** Post-m2021 branch-repoint regression smoke executed on ENV_2608_m2021 after the react-object-browser m2021 branch was introduced (change 462, BCIN-9006).
- **Smoke scenarios covered:** Object tree loads with top-level folders visible; folders expand to show children on click; single-object selection and multi-object selection both function correctly with no regression introduced by the branch switch.
- **Defect-fix regression:** 8 defects resolved (BCIN-9129, BCIN-9131, BCIN-9163, BCIN-9167, BCIN-9169, BCIN-9170, BCIN-9172, BCIN-9176) were verified as fixed via their respective PRs. Fix PR for the 1 remaining open defect (BCIN-9130) has been submitted but not yet merged; regression verification is pending merge.

### 10. Automation Coverage

We will refactor existing automation to be adapted to this UI change

### 11. Known Limitations

N/A
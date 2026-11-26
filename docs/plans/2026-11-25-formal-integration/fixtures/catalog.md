# Fixture catalog for the Bombadil known-bug backtest (T3.1)

Source of truth: [catalog.json](catalog.json) (`formal-fixture-catalog/v1`). Check it with
`node skills/qa-test-plan/scripts/check-fixture-catalog.mjs`, which validates the catalog and resolves every source
through `strategy-object-inventory query` (read-only).

**Status:** design only. Nothing has been built yet. In T3.5 the coordinator builds each copy once in the dedicated
lane account's My Reports, then records it with `strategy-object-inventory record`, filling `object_id` and
`open_url`.

**Environment:** tec-l-1183620, MicroStrategy Library, project MicroStrategy Tutorial
(B7CA92F04B9FAE8D941C3E9B7E0CD754).

**Apps:**
- Build in the default application (grid mode), so that build-time removals never go through the report-mode "x".
- Run in `APP_FORMAL_BACKTEST_ReportMode`, created in T3.5.

**Copy names and folders:**
- Copy names follow `RPT_FORMAL_<Fn>_<slug>`.
- Copies go in `Profiles/{lane} ({lane})/My Reports`.
- Never save a source report.

## Overview

| Id | Bug class | Defects aimed at | Source (inventory) | Copy |
|---|---|---|---|---|
| F1 | Metric used by a derived metric; derived-metric removal | BCIN-10869, BCIN-10870 | RPT_BCIN6386_Standard (16DD31EC…) | RPT_FORMAL_F1_derived_metric_dependent |
| F2 | View filter on a grid attribute | BCIN-10867, BCIN-10868 | RPT_BCIN6386_Standard (16DD31EC…) | RPT_FORMAL_F2_view_filter_grid_attribute |
| F3 | Threshold on a metric | BCIN-10886 | RPT_BCIN6386_NoDeps (DFA6E008…) + threshold | RPT_FORMAL_F3_threshold_metric_dependent |
| F4 | Page-by; failed or slow template update | BCIN-10888, BCIN-10935 | RPT_BCIN6386_NoDeps (DFA6E008…) | RPT_FORMAL_F4_page_by |
| F5 | Metric Names with several metrics; bursts | BCIN-10935 | RPT_BCIN8337_MetricsOnColumns (6EC6D9DE…) | RPT_FORMAL_F5_metric_names_several_metrics |
| F6 | Consolidation and custom group (units outside the model) | none (widening) | RPT_BCIN6386_Special (4D9CCA09…) + custom group from RPT_BCIN8337_CustomGroupGrid (83E13DD8…) | RPT_FORMAL_F6_consolidation_custom_group |
| F7 | Last object of a new Blank Report | BCIN-10911, BCIN-10875 (Fixed, control) | built-in Blank Report | RPT_FORMAL_F7_blank_report_template |
| F8 | Model-exact: 1 attribute + 1 metric | none (trace validation) | BCDA12015_CategoryRevenue (0D43B376…) | RPT_FORMAL_F8_minimal_one_attribute_one_metric |

Full object ids are in catalog.json. All six inventory sources resolved on 2026-11-25.

## Triggers from Jira (read-only, 2026-11-25)

| Defect | Resolution | Fixture | Triggering condition |
|---|---|---|---|
| BCIN-10867 | Will Not Fix | F2 | View filter Category in {Books, Electronics} plus derived metrics; EDITOR ⋮ > Remove All is refused by the view filter. After OK, the derived metrics have left the chips and Report Objects but are still grid columns, Undo is enabled, and Close gives no save prompt. |
| BCIN-10868 | Will Not Fix | F2 | "x" on Region (unsaved), then "x" on Category, which is refused (view filter); OK; File > Close shows no save prompt and the Region removal is lost. |
| BCIN-10869 | Will Not Fix | F1 | "x" on Cost while DM_Margin uses it is refused; after OK the Report Objects, All Objects and Editor panels vanish until the report is reopened. |
| BCIN-10870 | Will Not Fix | F1 | In report mode, "x" on DM_Margin leaves Undo enabled, and Undo restores it. |
| BCIN-10875 | Fixed (26.12) | F7 | Blank Report, add Category, "x": the loading icon never clears. Kept as a regression control. |
| BCIN-10886 | Will Not Fix | F3 | With a threshold on Revenue based on Cost, "x" on Cost is accepted silently. After Save As and reopen: "Metric has empty definition". |
| BCIN-10888 | Will Not Fix | F4 | Block the next PUT api/model/reports/<id>; "x" on Year fails ("Failed to fetch"); unblock; "x" on Region; Close shows no save prompt and Region comes back. |
| BCIN-10911 | Will Not Fix | F7 | Report mode, Blank Report + Category, Resume Data Retrieval, "x" on Category: the drop zones and Report Objects are empty, but the old grid ("4 Rows, 0 Columns") stays. Data Pause mode is clean. |
| BCIN-10935 | Will Not Fix | F4, F5 | With a 3 s delay on the template PUT: "x" on Region, then "x" on Category while that update is pending. The Category chip vanishes, no request is sent, and the chip comes back with no feedback. |

## Build steps (after Save As into My Reports)

- **F1:** Clear the view filter. Make sure Rows = Region, Category and Metrics = Revenue, Cost, DM_RevShare,
  DM_Margin; create DM_Margin = Revenue − Cost, or a DM_RevShare that uses Revenue, if either is missing. Remove any
  page-by, sort, threshold or subtotal. Save, then reopen to verify.
- **F2:** Make sure the view filter is exactly Category in {Books, Electronics}, with the same grid and derived
  metrics as F1. Remove any page-by, sort, threshold or subtotal. Save, then reopen to verify.
- **F3:** Confirm Page-by Year, Rows Region and Category, and Metrics Revenue, Cost, Profit. On Revenue, add one
  threshold whose condition is based on Cost. Save, then reopen to confirm it renders.
- **F4:** Confirm the layout and change nothing (Page-by Year; Rows Region, Category; Metrics Revenue, Cost,
  Profit).
- **F5:** Keep Metric Names on Columns. Make Metrics exactly Revenue, Cost, Profit and Rows exactly Category, adding
  or removing (Remove from Report) as needed. Remove any page-by, filter, sort or threshold.
- **F6:** Read the name of the custom group in RPT_BCIN8337_CustomGroupGrid (read-only, never saved). Add that
  custom group to Rows of the F6 copy, and keep the source's consolidation, hierarchy, derived metric and page-by.
  Write the real unit names into the record notes.
- **F7:** Create New > Report > Blank Report, add Category to Rows, and Save As. Each run also creates its own
  unsaved blank report.
- **F8:** Make Rows = Category and Metrics = Revenue. Remove every other object with **Report Objects > Remove from
  Report**, so that Report Objects lists exactly Category and Revenue. Remove any page-by, filter, threshold, sort,
  subtotal or derived metric. Save, then reopen to verify. The unit map for trace validation is Category → A,
  Revenue → M, and Metric Names → M.

## Bombadil focus and properties

| Id | Data | Actions | Properties |
|---|---|---|---|
| F1 | resumed | chipX, undoRedo, addBack, removeAll, closeDontSave | INV_RFR_RESETS_UNDO, INV_GONE_STAYS_GONE, INV_GRID_IN_REPORT, PANELS_VANISH, SERVER_ERROR_DIALOG |
| F2 | resumed | chipX, removeAll, undoRedo, closeDontSave, addBack | INV_ASK, INV_RFR_RESETS_UNDO, INV_GRID_IN_REPORT, STALE_GRID, SERVER_ERROR_DIALOG |
| F3 | resumed | chipX, removeAll, undoRedo, closeDontSave | INV_GONE_STAYS_GONE, INV_GRID_IN_REPORT, SERVER_ERROR_DIALOG |
| F4 | resumed | chipX, failTemplateUpdate, slowTemplateUpdate, rapidBurst, pauseResume, closeDontSave | INV_ASK, INV_GONE_STAYS_GONE, CLICK_DROPPED, SERVER_ERROR_DIALOG, SPINNER_NEVER_CLEARS |
| F5 | resumed | chipX, dragOut, rapidBurst, slowTemplateUpdate, undoRedo, addBack, closeDontSave | INV_GONE_STAYS_GONE, INV_GRID_IN_REPORT, INV_RFR_RESETS_UNDO, CLICK_DROPPED, STALE_GRID |
| F6 | resumed | chipX, removeAll, dragOut, undoRedo, addBack, closeDontSave | INV_GONE_STAYS_GONE, INV_GRID_IN_REPORT, STALE_GRID, SERVER_ERROR_DIALOG |
| F7 | resumed | createBlankReport, chipX, pauseResume, addBack, closeDontSave | STALE_GRID, SPINNER_NEVER_CLEARS, INV_GONE_STAYS_GONE |
| F8 | resumed | chipX, removeAll, undoRedo, addBack, pauseResume, closeDontSave | INV_RFR_RESETS_UNDO, INV_ASK, INV_GONE_STAYS_GONE, INV_GRID_IN_REPORT |

Where the names come from:
- **Actions:** the T3.2 controls, plus three added for this catalog: `failTemplateUpdate`, `slowTemplateUpdate`
  (network seams on PUT api/model/reports/*) and `createBlankReport`.
- **Properties:** the T3.3 model rules and product oracles, plus `CLICK_DROPPED` (BCIN-10935: an action that sends
  no request and is not visibly blocked).

## Inventory record (written by the coordinator after building)

```json
{"name": "RPT_FORMAL_F8_minimal_one_attribute_one_metric", "object_type": "report", "object_id": "<32-hex id after build>",
 "folder_path": "Profiles/<lane> (<lane>)/My Reports", "owner": "<lane>", "project": "MicroStrategy Tutorial",
 "capabilities": ["formal-fixture", "one-attribute-one-metric", "model-units-exact"], "open_url": "<Library URL after build>",
 "source": "created", "created_by_run": "formal-integration-T3.5", "feature_tags": ["BCIN-6386", "formal-backtest"],
 "notes": "F8 copy of BCDA12015_CategoryRevenue (0D43B3765D4B04E09D438FA611B6A7EA): ..."}
```

Run `bash skills/strategy-object-inventory/scripts/run.sh record --env-id tec-l-1183620 --json '<record>'` once per
fixture. The merge key is (folder_path, name), so the eight records add eight rows and change nothing else. The
catalog keeps `object_id` and `open_url` null, and the validator requires that, until the coordinator fills them.

## Open items

- **F3:** no threshold report exists in the inventory, so F3 adds a threshold to a copy of RPT_BCIN6386_NoDeps.
- **F6, prompted reports:** prompted reports are not part of F6. The model fixture has Prompted = FALSE, and a
  prompt would add an answer step to every open. The candidate if one is wanted is RPT_NormalElementPrompt
  (Shared Reports/BCIN-9446, 61AAD41909469AD01590CBAC71ACD863), as a separate fixture run with Prompted = TRUE.
- **F7, which template:** F7 reads "blank report from a template" as the built-in Blank Report, which is the path
  both BCIN-10911 and BCIN-10875 use. TPL_BCIN6386 (06B6358E6C44CABFA8313A861FF81E73) is in the inventory, but its
  content is not recorded. A template-based variant needs the owner to name the template.
- **Layouts not recorded:** the inventory has no layout notes for RPT_BCIN6386_Standard, RPT_BCIN6386_Special,
  RPT_BCIN8337_MetricsOnColumns, RPT_BCIN8337_CustomGroupGrid or BCDA12015_CategoryRevenue. The build steps check
  each copy against the definition and adjust it. F6 can only name its units after the build.
- **BCIN-10875** is Fixed (26.12), not Will Not Fix. It is a regression control.
- **BCIN-10886** breaks only after Save As, which the D6 blocklist keeps out of Bombadil. An accepted Cost removal
  on F3 is therefore a lead, replayed by hand on a scratch copy.
- **Query ranking:** `query --keywords <name> --limit 1` can rank another row first. For example, RPT_BCIN6386_NoDeps
  outranks RPT_BCIN6386_Standard through its `standard-report` capability. Resolve sources by exact
  (folder_path, name), as the checker does.

**Purpose:** BI Web (mstrWeb) derived elements: where the Custom Sort entry point actually lives, the Derived Elements dialog's Definition/Properties tabs, and the run-mode Save-As path that avoids overwriting the source report.
**Related:** [./report-authoring.md](./report-authoring.md), [./report-save.md](./report-save.md), [./report-export.md](./report-export.md), [../library/report-authoring/custom-sort-derived-elements.md](../library/report-authoring/custom-sort-derived-elements.md)

## There is NO "Custom Sort..." menu item anywhere in mstrWeb. The derived-element entry point is Sort ▸ Custom... in the INTERACTIVE grid view; report DESIGN MODE has no derived-element entry at all.

```text
# Interactive grid (evt=4001 run view): right-click attribute header (REAL mouse) → menu:
#   Sort ▸ (Ascending/Descending/Custom...), Sort Grid..., Insert Metric, Move, Filter On...,
#   Keep on grid, Remove from Grid, Advanced formatting..., Thresholds, Rename...,
#   Attribute Forms, Derived Elements..., Edit Links...
# "Sort ▸ Custom..." opens the classic "Derived Elements" dialog (Design-mode template grid
# context menu offers only Sort Grid... = classic Advanced Sorting — wrong feature).
```

Evidence: run 20261105-0952 on RPT_DI_Subset_original (5BAA5950334C74DEF848A48E903FCB3D), mstrWeb 2021 UI on tec-l-1183620. Design-mode menu dumped: Sort Grid.../Insert Metric/Move/Keep on grid/Remove from Grid/Attribute Forms — no derived-element path; grid-view menu carries `Sort ▸ Custom...` and `Derived Elements...`.

## The Derived Elements dialog: Custom Sort is auto-CHECKED; the Properties tab mirrors Library's Options panel under different control names.

```text
Dialog rows: "Custom Sort" (checkbox CHECKED on open, summary = all element labels) + "All Others" (unchecked).
Tabs: Definition (search / unused elements / Selected list) | Properties.
Properties controls (DOM ids are stable):
  Derived Element behavior: radios {Consolidate items into one derived element, Keep individual items separate(✓ default)}
  Subtotal behavior:        select#deAggregation value 1|2|3 —
      1 "Use this element when calculating subtotals" (default)
      2 "Use the individual items that comprise this element when calculating subtotals"
      3 "Do not use this element when calculating subtotal"
  All Other behavior:       radios #deLevelDontInclude (✓ default) / #deLevelInclude
Set via JS: HTMLSelectElement native value setter + change event; radio .click(); verify by reading back.
OK/Apply/Cancel are mstrmojo table-buttons — programmatic clicks no-op; real-mouse click required.
```

Evidence: run 20261105-0952 swept all 6 Subtotal×AllOther combinations per attribute across Departure Hour / Airline Name / Year; dropdown value-set + radio click verified by read-back before every OK. One cell's OK appeared to "stick" — the dialog was actually mid-close (mstrmojo keeps the node in DOM); poll visibility (`getBoundingClientRect().height>0`) up to ~24s before declaring failure.

## Run-mode Save As: the toolbar has no Save-As; flip `force-save-as` and click Save — the two-OK Save Report dialog from report-save.md is the submit path.

```bash
# run-mode toolbar titles: Save / Undo / Redo / Design / Grid / Graph / Grid and Graph (NO Save-As)
playwright-cli --raw eval '() => { microstrategy.bones.UniqueReportID.features["force-save-as"]=true; return "flipped"; }'
# real-mouse click the [title="Save"] toolbar button → Save Report dialog:
#   #saveAsReportName (fill), select[name=oeFolderID] (default = report's current folder),
#   submit via input[id="26003"] — NEVER "#ok" (see report-save.md)
# success signal is page TEXT, not URL: "<name> has been saved successfully."
```

Evidence: run 20261105-0952 saved 18 `RPT_DI_CS_<Attr>_<Combo>_Web` reports into DE-Subset-DI; every save produced the success message with the exact new name; href after save stays a bare mstrWeb URL (no reportID), so URL-based save verification false-negatives.

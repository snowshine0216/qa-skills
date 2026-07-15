**Purpose:** Core Library 26.07 dashboard lifecycle — create, add page, navigate pages, change visualization type, build a report-backed dataset, add data, and Save As to a folder. Plus the save-path and prompt-on-first-run invariants.
**Related:** [./README.md](./README.md), [./create-flow.md](./create-flow.md), [./insert-toolbar.md](./insert-toolbar.md), [./verification.md](./verification.md), [../selector-catalog.md](../selector-catalog.md), [../filter-panel.md](../filter-panel.md), [../search-box-selector.md](../search-box-selector.md), [../report-authoring.md](../report-authoring.md), [../../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md), [../../_shared/selector-recipe.md](../../_shared/selector-recipe.md), [../../_shared/prompt-on-first-run.md](../../_shared/prompt-on-first-run.md), [../../../interaction-skills/waits.md](../../../interaction-skills/waits.md)

> **Pre-flight:** decide the dataset before any "Create New" → "Dashboard" click — see [`../../_shared/dashboard-preflight.md`](../../_shared/dashboard-preflight.md).
## Saving a PROMPTED dashboard shows a 'Prompt options' dialog BEFORE the User Comments dialog

```text
div.mstrmojo-Button-text:has-text('Save')  // Prompt options primary button, then .mstrmojo-UserCommentDialog appears
```

Evidence: Clicked Save on an existing prompted dashboard (DSH_Prompted) in the Library 26.07 editor. First a mstrmojo 'Prompt options' dialog appeared (Keep this object prompted / use current answers as default / discard; Don't ask me again). Clicking its Save then surfaced the User Comments dialog (.mstrmojo-UserCommentDialog).
## User Comments save-dialog selectors and verbatim strings (Library dashboard editor)

```text
.mstrmojo-UserCommentDialog  |  title: .mstrmojo-Editor-title  |  desc: .mstrmojo-UserCommentDialog-description  |  textarea[placeholder='Optional description of changes']  |  buttons: div.mstrmojo-Button-text:has-text('Save'|'Cancel')
```

Evidence: User Comments save dialog inspected in the Library 26.07 dashboard editor. Title leaf .mstrmojo-Editor-title = 'User Comments'; description leaf .mstrmojo-UserCommentDialog-des... = 'The comment should describe changes made to the object'; textarea rows=5 clientHeight=72 placeholder='Optional description of changes'; checkbox 'Don't show it again'; footer buttons Cancel + Save (.mstrmojo-Button-text).
## Save As shows User Comments as an inline section inside the 'Save Dashboard' dialog, not as the separate 'User Comments' modal used by plain Save

```text
.mstrmojo-Editor-title = 'Save Dashboard'; section label .mstrmojo-Label 'User Comments'; textarea[placeholder='Optional description of changes'] rows=3
```

Evidence: File > Save As... on a Library 26.07 dashboard opens the 'Save Dashboard' dialog (.mstrmojo-Editor-title = 'Save Dashboard'). It embeds the User Comments UI INLINE as a section: a .mstrmojo-Label 'User Comments' plus a multi-row textarea (rows=3, clientHeight=69, placeholder 'Optional description of changes'). The standalone-Save modal's description line 'The comment should describe changes made to the object' is NOT present in the Save As dialog.
## Create a dashboard

Canonical path (Template picker → `Blank Dashboard`, then attach a dataset after the editor opens) is in [`./create-flow.md`](./create-flow.md). Standard with-dataset flow:

```bash
playwright-cli click e<create-new-ref>    # "Create New"
playwright-cli click e<dashboard-ref>     # "Dashboard"
playwright-cli click e<dataset-checkbox>  # checkbox for the desired dataset row
playwright-cli click e<create-btn-ref>    # "Create" (getByRole('button',{name:'Create',exact:true}))
# Editor opens at <id>/edit?isNew=true
```

**Gotcha:** `File > New Dashboard` inside the editor navigates back to Library home (closes the dashboard) — **never use for batch creation**; `goto` the Library URL + the Create New flow instead.

## Add a page

```bash
playwright-cli --raw eval '() => { document.querySelector(".item.btn.addPage").click(); return "ok"; }'
# New page auto-activates as the current canvas
```

## Navigate between pages (edit mode)

Design-mode CONTENTS page rows are `div.item.unit > span.txt`. Navigate **only** via a trusted Playwright click on the row's `span.txt` (or snapshot ref) — pixel `mousemove/down/up` is silently ignored and `click <x> <y>` crashes the CLI. Confirm via the selected `.item.unit` row (`current-display selected`) or `.macro-current-page-name`, **never** `document.title` (it lags until Save). Full mechanic: [`../../../interaction-skills/waits.md`](../../../interaction-skills/waits.md) § "Library dashboard editor".

## Change visualization type

The "Visualization Options" button is hidden — hover the visualization group to reveal it.

```bash
playwright-cli hover e<viz-group-ref>   # group "Visualization 1"
playwright-cli click e<viz-opts-ref>    # "Visualization Options"
playwright-cli click e<change-viz-ref>  # "Change Visualization..."
playwright-cli click e<tab-ref>         # "Bar" | "KPI" | "Line" | "Pie" | "Map" | "More" | "Custom"
playwright-cli click e<subtype-ref>     # "Vertical Bar Chart" etc.
```

> Sub-type inventory: [`../../_shared/visualization-catalog.md`](../../_shared/visualization-catalog.md) § "Visualization type inventory".

## Add data to a visualization

Double-click attributes/metrics in the Datasets panel to add them to the default slot.

```bash
playwright-cli click e<datasets-ref>    # Datasets panel (left sidebar)
playwright-cli dblclick e<attr-ref>     # e.g. "Airline Name"
sleep 1
# Take a fresh snapshot — refs regenerate between binds
playwright-cli dblclick e<metric-ref>   # e.g. "Number of Flights"
```

> **Refs regenerate between binds** — fresh snapshot before each next double-click. Cross-surface rule: [`../../_shared/visualization-catalog.md`](../../_shared/visualization-catalog.md) § "Binding rule".

## Build a report-backed dataset for a custom attribute set

When a scenario needs a specific attribute (e.g. Customer with 50+ values) and no suitable report exists, create the report first (Create New → Report → Blank Report → add attribute + metric → Save As to folder; see [`../report-authoring.md`](../report-authoring.md)), then attach it via **Existing Dataset** in the dossier editor (drill the folder tree → double-click folder → click report row → Select). The Existing Dataset picker browses folder trees only — it cannot search by attribute, so building a dedicated report is faster than hunting.

## Selector creation — 4-step recipe

> Cross-surface recipe + verify-via-API rule: [`../../_shared/selector-recipe.md`](../../_shared/selector-recipe.md). Library mapping:

- **Insert** — 5 subtypes via toolbar `authoring-toolbar-filter` submenu → [`../selector-catalog.md`](../selector-catalog.md) § "Insert menu". Filter Panel sidebar → [`../filter-panel.md`](../filter-panel.md).
- **Bind source** — pixel-mouse drag is canonical → [`../selector-catalog.md`](../selector-catalog.md) § "Source binding". Search Box style → [`../search-box-selector.md`](../search-box-selector.md).
- **Link targets** — `.btn-select-targets` + sequential pixel-click + Apply (Library does NOT auto-target on-page vizes in 26.07) → [`../selector-catalog.md`](../selector-catalog.md) § "Target binding".
- **Verify** — `.btn-select-targets` is removed from the DOM after Apply persists → [`../selector-catalog.md`](../selector-catalog.md) § "Has-targets indicator" and [`./verification.md`](./verification.md).

## Save As to a folder

> **Save path invariant:** `Ctrl+S` (ControlOrMeta+s) does **NOT** persist in the Library 26.07 editor — only File menu → Save (a real Playwright click on the menu item) writes to the server. Any save+reload-dependent check that relies on `Ctrl+S` silently loses its edits.

The File menu appears in the snapshot as a **child line** under a cursor=pointer parent — match by line text, not a single regex:

```python
def find_file_ref(snap):
    for l in snap.splitlines():
        if ': File' in l and 'generic' in l:
            refs = re.findall(r'\[ref=([\w]+)\]', l)
            if refs:
                return refs[-1]  # last ref on the line = the File element
    return None
```

```python
pc('click', find_file_ref(snapshot())); time.sleep(0.8)               # open File menu
save_as = re.findall(r'generic \[ref=([\w]+)\]: Save As', snapshot()) # label is "Save As" (no ellipsis)
pc('click', save_as[0]); time.sleep(2)
name_tb = re.findall(r'textbox \[ref=([\w]+)\]: New Dashboard', snapshot())
pc('fill', name_tb[0], 'my-dashboard-name')                           # default value is "New Dashboard"
save_btn = re.findall(r'button \"Save\" \[ref=([\w]+)\]', snapshot())
pc('click', save_btn[0]); time.sleep(3)                               # title changes to the new name
```

**Gotchas:**
- Accessibility label is `Save As` (no `...`) — `Save As\.\.\.` will not match.
- The "Save in:" row shows the last-used folder (persists across dashboards in a session) — confirm it before clicking Save. Recent folders appear as direct clickable options in the dropdown.

## Prompt panel on first run after Save As

> Cross-surface rule (Save As preserves prompt configuration; the dashboard re-presents the prompt panel on first run): [`../../_shared/prompt-on-first-run.md`](../../_shared/prompt-on-first-run.md).
<!-- TODO: re-verify Library 26.06 selector-ref naming + "Run Dashboard" surface for Library-saved dashboards (behavior is server-side; per-build evidence missing). -->

## Evidence

Session 2026-04-25 — `airline-viz-dashboard` (ID 096CC744F642E7EEF93D68A4E3C5DBE5) saved to Tutorial > Shared Reports > _strategy-test > dashboard; 14 pages, one per visualization type.

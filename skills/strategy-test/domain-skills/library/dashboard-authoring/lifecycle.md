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
## Library dashboard Save-As differs from the documented report flow in four ways that each cause a silent wrong-folder or wrong-name save. (1) The File-menu item is labelled 'Save As...' WITH the ellipsis on this build - lifecycle.md's existing note says the label is 'Save As' with no ellipsis, so a 'Save As' exact-match lookup can miss it; match on a 'Save As' prefix instead. (2) The name input is pre-filled with the SOURCE object's name (mordenGridColumnSets), not the 'New Dashboard' default documented for the create flow - saving without editing silently makes a same-named twin. (3) The control right of the 'Save in:' value inside .mstrmojo-OB-titleTable renders as button '&nbsp;' and is an UP-ONE-LEVEL navigator, not a dropdown: clicking it walked dashboard -> xuyin -> 02_Users -> Shared Reports, one level per click. (4) The folder list is TYPE-FILTERED to the object type being saved, so a folder holding 28 reports displays '(Empty)' when saving a dashboard. That '(Empty)' is the single most misleading signal in the flow - it reads as 'wrong folder' and invites a pointless re-navigation, when it actually means 'no sibling of this type here'. Trust the .mstrmojo-OB-titleTable leaves, never the list body, to confirm the destination.

```text
# 1. File menu -> Save As...  (label carries the ellipsis on Library 26.07)
#    snapshot line: `generic [ref=eNNN]: Save As...`

# 2. Dialog identity + destination + name, all in one assertion:
playwright-cli --raw eval '() => {
  const t = document.querySelector(".mstrmojo-OB-titleTable");
  const saveIn = [...t.querySelectorAll("*")]
    .filter(e => e.children.length === 0 && e.textContent.trim())
    .map(e => e.textContent.trim());          // => ["Save in:", "<folder>"]
  const name = document.querySelector(".mstrmojo-SaveAsEditor-nameInput");
  return JSON.stringify({
    title: document.querySelector(".mstrmojo-Editor-title").textContent.trim(), // "Save Dashboard"
    saveIn,
    nameVal: name.value,                       // pre-filled with the SOURCE name
    focused: document.activeElement.className.slice(0, 40)
  });
}'

# 3. Climb to the target folder: the '&nbsp;' button = UP ONE LEVEL (one click per level)
#    button "&nbsp;" inside .mstrmojo-OB-titleTable

# 4. Descend: scrollIntoView -> gate on elementFromPoint -> single real click
playwright-cli --raw eval '() => {
  const row = [...document.querySelectorAll(".mstrmojo-OBList table")]
    .find(t => (t.textContent||"").trim() === "an earlier run");
  row.scrollIntoView({block: "center"});
  const r = row.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
  return JSON.stringify({safeToClick: row.contains(hit)});  // false => curtain, do NOT click
}'

# 5. Name: use fill (NEVER Ctrl+A - mstrmojo steals it as OBList type-ahead), then RE-ASSERT
#    both nameVal and saveIn via step 2 immediately before clicking Save.

# '(Empty)' folder body while Save in: shows the right folder == correct, type-filtered view:
#   an earlier run held 28 reports + 0 dashboards -> dashboard Save-As listed '(Empty)'.
```

Evidence: an earlier run Stage-5 object creation; Library 26.07 on tec-l-1183620; Save-As copy of dashboard mordenGridColumnSets (5883ABC46940C1DDA52C40B04DA9B229) -> BCIN8337-Dashboard-ModernGridViz (BFC91D3B95413E4A67FBEE86BD531A80) into Public Objects/Reports/an earlier run.
## Dashboard (dossier) Change Journal is readable in Workstation with type=55 (reports use type=3); Save-with-comment writes a 'Change'/'Save Objects' row with the comment verbatim in the comments column.

```text
goto /apps/workstation/#/properties/<objId>?type=55&projectId=<pid>&tab=changeJournal ; document.getElementById('changeJournal').contentDocument.querySelectorAll('.ag-center-cols-container .ag-row .ag-cell[col-id]') -> objectName/changeType/user/transactionType/date/comments
```

Evidence: Saved dashboard D01 (A7CCE0B94B4AAB317932FFBA3B6DC352, MicroStrategy Tutorial proj BDC3377F7A465C4B51CA23A3ABAA951E) with a comment. Change Journal read via Workstation URL /apps/workstation/#/properties/<objId>?type=55&projectId=<pid>&tab=changeJournal (iframe#changeJournal). Top row: objectName=D01, changeType=Change, user=aexpm, transactionType='Save Objects', comment verbatim 'BCED-5432 QA round1: set Titles to 2 Lines on Visualization 1'.
## The Library dashboard editor's top-right Save button is `div.item.btn.save-button` (a DIV, not a <button>); button:has-text('Save') matches nothing.

```text
playwright-cli --raw eval '() => { document.querySelector(".item.btn.save-button").click(); return "saved"; }'
```

Evidence: Library 26.07 dashboard editor top-right Save control. A `button:has-text('Save')` selector matched ZERO elements; the actual node is a DIV.
## Library 26.07 CONSUMPTION mode has a navbar button [data-feature-id=navbar-duplicate] (aria-label='Duplicate') that opens the SAME mstrmojo Save-As editor as the authoring editor's File > Save As - .mstrmojo-Editor-title = 'Save Dashboard', name input .mstrmojo-SaveAsEditor-nameInput pre-filled with the SOURCE name, and an .mstrmojo-OB-titleTable 'Save in' folder browser. So a whole clone-rename-refile is doable from view mode without ever entering the editor. Two traps carried over from the Save-As flow: (1) the folder LIST BODY lags the destination by several seconds - right after the double-click into the target folder the body still showed the PARENT's children while .mstrmojo-OB-titleTable already read the new folder; trust the titleTable, and re-poll the body only as a secondary confirmation. (2) The Save button is a div .mstrmojo-Button-text, not a <button>, so a `dlg.querySelectorAll('button')` sweep of the Save-As editor returns the paging controls plus 'Create Folder'/'Save'/'Cancel' text nodes rather than a clickable Save.

```text
# Clone a dashboard from CONSUMPTION mode (no editor entry)
playwright-cli click '[data-feature-id="navbar-duplicate"]'   # -> 'Save Dashboard' (mstrmojo-SaveAsEditor)

# Enter the destination folder: real-pointer double-click (see interaction-skills/waits.md)
playwright-cli mousemove "$X" "$Y"; sleep 1
playwright-cli mousedown; playwright-cli mouseup
playwright-cli mousedown; playwright-cli mouseup      # no sleep between pairs

# Destination is authoritative in the titleTable; the list body lags ~5-8s
playwright-cli --raw eval '() => {
  const t = document.querySelector(".mstrmojo-OB-titleTable");
  return [...t.querySelectorAll("*")].filter(e=>e.children.length===0 && e.textContent.trim()).map(e=>e.textContent.trim());
}'   # => ["Save in","an earlier run"]

playwright-cli fill '.mstrmojo-SaveAsEditor-nameInput' 'DSH_SnapshotCapable'
# Save is a DIV, not a <button>
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-SaveAsEditor .mstrmojo-Button-text")].filter(e=>e.offsetHeight>0).find(e=>e.textContent.trim()==="Save").click()'
# -> navigates to the NEW object id; document.title becomes 'DSH_SnapshotCapable | Chapter 1 | Page 1'
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit DSH_SnapshotCapable; cloned DSH_BasicGrid (F8D85E4B0D446C6C209089A8DA93A811) -> DSH_SnapshotCapable (8B00C5A16F49008BAFFC13B917D0E1AC) into Shared Reports/an earlier run; screenshots 003/004/005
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

### Menubar items are `a.item.<action>` — NOT `div`, NOT `mnu--*`

```text
div.item.mb.file  →  a.item.saveAs        // menubar entries are <a> inside .mstrmojo-ui-Menu-item-container
```

Editor **menubar** entries are `<a>` elements carrying `item <action>` classes, and they do **not** use the
`mnu--*` classes that **grid context menus** use. A `div.item.saveAs` selector, or an `a[class*=mnu--]` scan,
matches nothing and reads as a **false "Save As absent"**. Full File menu: `newVI`, `save`, `saveAs`,
`rename`, `certify`, `setAsTemplate`, properties, `close`.

```bash
playwright-cli click 'div.item.mb.file'   # open File menu
playwright-cli click 'a.item.saveAs'      # act on the ANCHOR
playwright-cli --raw eval '() => document.querySelector(".mstrmojo-SaveAsEditor-nameInput").value'
```

**Save As does not append "copy".** For an **already-saved** dashboard the proposed name defaults to the
**source's own name, byte-identical** — so Save As silently creates a same-named sibling unless you supply an
explicit new name. (A never-saved dashboard defaults to `New Dashboard`, per the recipe above.) Always `fill`
the name and re-assert it before committing.

**An invisible curtain can block a plainly-visible button.** A hidden (`offsetHeight === 0`)
`.mstrmojo-Editor-wrapper` — e.g. the latent *Create Folder* editor inside `.mstrmojo-SaveAsEditor` — still
keeps a `.mstrmojo-Editor-curtain` that intercepts pointer events, so Playwright times out clicking a Cancel
button that is clearly on screen. Navigating away discards the dialog without saving. Do **not** force-click
near the Save button to escape a curtain-blocked dialog. The curtain doubles as a reliable modal-open
detector: `document.elementFromPoint(x, y)` returns `mstrmojo-Editor-curtain` while a modal is up, which also
explains silent no-ops on the Objects panel.

Evidence: BCIN-8337 recon on `Advanced Sort Test Dashboard` (`C6905BA4FA4929EC00121BBC1BBB8632`), Library
26.07 / MicroStrategy Tutorial. File menu enumerated as `a.item.*`; `.mstrmojo-SaveAsEditor` proposed name
read back byte-identical to the source title; Cancel click timed out against an `offsetHeight:0`
wrapper's curtain.

## Prompt panel on first run after Save As

> Cross-surface rule (Save As preserves prompt configuration; the dashboard re-presents the prompt panel on first run): [`../../_shared/prompt-on-first-run.md`](../../_shared/prompt-on-first-run.md).
<!-- TODO: re-verify Library 26.06 selector-ref naming + "Run Dashboard" surface for Library-saved dashboards (behavior is server-side; per-build evidence missing). -->

## Evidence

Session 2026-04-25 — `airline-viz-dashboard` (ID 096CC744F642E7EEF93D68A4E3C5DBE5) saved to Tutorial > Shared Reports > _strategy-test > dashboard; 14 pages, one per visualization type.

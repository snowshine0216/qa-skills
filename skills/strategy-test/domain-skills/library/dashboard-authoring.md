**Purpose:** End-to-end workflows for creating and configuring Dashboards (Dossiers) in Library — dataset selection, page management, visualization type changes, Save As to a specific folder, and durable findings about toolbar gating and PV-vs-shortcut isolation.
**Related:** [./dashboard-authoring/](./dashboard-authoring/) (Library-26.07 sub-topics — Read [./dashboard-authoring/README.md](./dashboard-authoring/README.md) for the index), [./selector-catalog.md](./selector-catalog.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [./personal-views.md](./personal-views.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)
**Cross-surface rules (read FIRST):**
- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before any "Create New" → "Dashboard" click
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
- [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule

> **Pre-flight required:** see [`../_shared/dashboard-preflight.md`](../_shared/dashboard-preflight.md) before any "Create New" → "Dashboard" click. The "Blank Dashboard" path also forces a dataset choice on first save.

> **Library 26.07 advanced authoring** (free-form layout, groups, panel stacks, multi-page/chapter, default-grid handling, verification) lives in the [./dashboard-authoring/](./dashboard-authoring/) sub-folder. Selector authoring (5 Filter submenu subtypes, target binding, vis-as-filter, product gaps) lives in [./selector-catalog.md](./selector-catalog.md). Use this file for the core lifecycle (create, add page, change viz, add data, Save As) and the PV / toolbar invariants.

## Library auto-persists per-user shortcut state per (user, dashboard) — opening a Personal View of the same dashboard does NOT overwrite or mutate the user's saved shortcut state.

```text
// Verify shortcut survived PV: after re-navigating to /MicroStrategyLibrary/app/<prj>/<dsh>/<state-hash>, the FilterBox selections persist and the Reset button is ENABLED (label changes from 'in original status' to plain 'Reset'). URL hash segment (e.g. /K53--K46) is the Library state token — same for baseline and for shortcut state; the per-user state is stored server-side keyed by user+dashboard.
```

Why: Confirms a real product invariant: PV save-state isolation is correct on Library. Without this scenario, PV-related regressions could silently mutate shortcuts and waste user filter work. Tests assuming a fresh dashboard always reverts to baseline after PV must adjust — Library does NOT revert; BI Web does.
Evidence: <run-id> scenario-58: applied Atlanta-deselect on DSH_BasicGrid normal view (Library), opened PV_RemoveControl_Single, re-opened DSH_BasicGrid normal view — filter still applied (12 selected, $7,514). Reset button enabled confirming divergence-from-baseline state.

## Library dashboard toolbar uses tabindex=0 for enabled controls and tabindex=-1 for disabled controls — Tab traversal correctly skips disabled buttons, but disabled controls REMAIN programmatically focusable via .focus() and remain inert (Enter/Space no-op) when force-focused.

```text
// Disabled toolbar contract (Library): aria-disabled='true' AND class 'disabled' AND tabindex='-1'
// Enabled: aria-disabled='false' (or null) AND tabindex='0'
() => Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute('aria-label'), tabIndex: e.getAttribute('tabindex'), ariaDisabled: e.getAttribute('aria-disabled') }))
// Force-focus + keypress probe (verifies inert):
const undo = document.querySelector('.mstr-nav-icon[aria-label="Undo"]'); undo.focus();
// then: playwright-cli press Enter / Space — state should be unchanged
```

Why: Future accessibility / keyboard-parity scenarios can rely on this three-pronged contract: tabindex governs Tab traversal, aria-disabled drives screen-reader announcement, .disabled class drives styling. All three are kept in sync. Disabled controls are also confirmed keyboard-inert even when forcibly focused — i.e., the gating is enforced at the handler level, not only at the tab-skip level. Complements scenarios 60/61 which only tested mouse path.
Evidence: scenario-65 keyboard accessibility probe on DSH_BasicGrid (Library) — Tab walk starting from TOC button cleanly skipped disabled toolbar items (Undo, Redo, Filter).

## Create a new dashboard

### With a dataset (standard flow)

From Library home → "Create New" → "Dashboard" menuitem.

```bash
playwright-cli click e<create-new-ref>    # button "Create New"
playwright-cli click e<dashboard-ref>     # menuitem "Dashboard"
# "Add Data" tab is active — datasets listed in a grid
playwright-cli click e<dataset-checkbox>  # checkbox for the desired dataset row
playwright-cli click e<create-btn-ref>    # button "Create" (exact: true)
# Editor opens at K53--K46/edit?isNew=true
```

**Gotcha:** The Create button text is "Create" (exact match required — `getByRole('button', {name:'Create', exact:true})`).

### Blank dashboard (no dataset — preferred for batch creation)

The "Create New" navbar button and "Dashboard" menu item both have stable `data-feature-id` attributes. Use JS eval to avoid ref churn:

```python
# Step 1 — Navigate to Library (goto is reliable; "Go back to navigation" button is fragile)
pc('goto', 'https://<host>/MicroStrategyLibrary/app')
time.sleep(3)

# Step 2 — Open Create New dropdown
pc('eval', 'document.querySelector(\'[data-feature-id="navbar-create-new"]\').click()')
time.sleep(1)

# Step 3 — Click Dashboard menu item (note the em-dash — in the feature-id)
pc('eval', 'document.querySelector(\'[data-feature-id="create-new-dashboard—navbar"]\').click()')
time.sleep(1.5)

# Step 4 — Click "Blank Dashboard" button (navigates directly; no Create button needed)
snap = snapshot()
blank_refs = re.findall(r'button \"Blank Dashboard\" \[ref=([\w]+)\]', snap)
pc('click', blank_refs[0])
time.sleep(2)
# Editor opens at K53--K46/edit?isNew=true — ready for Save As
```

**Gotchas:**
- `File > New Dashboard` inside the editor navigates back to Library home (closes current dashboard). **Never use for batch creation** — use `goto` + the Create New flow above instead.
- After clicking "Blank Dashboard", the page navigates immediately. No separate "Create" button appears.
- When creating multiple dashboards in sequence, always call `goto` the Library URL first — do not rely on the "Go back to navigation" back-button (it may not appear or may be slow).

## Add a page

```bash
playwright-cli --raw eval '() => {
  document.querySelector(".item.btn.addPage").click();
  return "ok";
}'
# New page is automatically activated and becomes the current canvas
```

## Navigate between pages (edit mode)

The design-mode CONTENTS left-tree page rows are `div.item.unit > span.txt` (same DOM shape as the DATASETS panel). They navigate **only** via a trusted Playwright click on the row's `span.txt` (or snapshot ref) — pixel `mousemove/down/up` is silently ignored by the row handler, and `click <x> <y>` crashes the CLI. After switching, confirm via the selected `.item.unit` row (`current-display selected`) or `.macro-current-page-name`, **never** `document.title` (it lags until Save). Full mechanic + gotchas: [`../../interaction-skills/waits.md`](../../interaction-skills/waits.md) § "Library dashboard editor".

## Change visualization type

The "Visualization Options" button is hidden by default — hover over the visualization group to reveal it.

```bash
playwright-cli hover e<viz-group-ref>   # group "Visualization 1"
playwright-cli click e<viz-opts-ref>    # button "Visualization Options"
playwright-cli click e<change-viz-ref>  # menuitem "Change Visualization..."
playwright-cli click e<tab-ref>         # tab "Bar" | "KPI" | "Line" | "Pie" | "Map" | "More" | "Custom"
playwright-cli click e<subtype-ref>     # button "Vertical Bar Chart" etc.
```

> Sub-type inventory (Grid / KPI / Bar / Line / Pie / Map / More / Custom): see [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Visualization type inventory".

## Create a report first when you need a custom attribute set

When a dossier scenario needs a specific attribute (e.g. Customer with 50+ values) and no suitable report already exists in the target folder, create the report first via Library (Create New → Report → Blank Report), save it to the target folder, then use "Existing Dataset" in the dossier editor to select it.

```python
# Step 1 — create and save the report (see Library report-authoring.md)
pc('goto', f'{LIB_URL}/app')
# ... Create New → Report → Blank Report → add attribute + metric → Save As to folder

# Step 2 — back in the dossier editor, open Existing Dataset picker
pc('click', existing_dataset_btn_ref)
# Navigate folder tree → double-click target folder → click the report row → click Select
```

**Why:** The "Existing Dataset" picker only browses folder trees; it cannot browse by attribute. Building a dedicated report first is faster than hunting for a pre-existing one.

## Add data to a visualization

Double-click attributes/metrics in the Datasets panel to add them to the default slot.

```bash
# Open Datasets panel (left sidebar icon)
playwright-cli click e<datasets-ref>   # generic "Datasets" [cursor=pointer]

# Add attribute then metric (take fresh snapshot between — refs change after each add)
playwright-cli dblclick e<attr-ref>    # e.g. "Airline Name"
sleep 1
# Take fresh snapshot — refs changed
playwright-cli dblclick e<metric-ref>  # e.g. "Number of Flights"
```

> **Refs regenerate between binds** — take a fresh snapshot before each next double-click. Cross-surface rule: [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Binding rule".

## Selector creation is a 4-step recipe

> See [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface recipe and the verify-via-API rule.

**Library mapping:**
- Step 1 (Insert) — 5 subtypes via toolbar `authoring-toolbar-filter` submenu; see [`./selector-catalog.md`](./selector-catalog.md) § "Insert menu". Filter Panel sidebar specifics live in [`./filter-panel.md`](./filter-panel.md).
- Step 2 (Bind source) — pixel-mouse drag is canonical; see [`./selector-catalog.md`](./selector-catalog.md) § "Source binding". Search Box style specifics live in [`./search-box-selector.md`](./search-box-selector.md).
- Step 3 (Link targets) — `.btn-select-targets` + sequential pixel-click + Apply. Library does NOT auto-target on-page vizes in 26.07; see [`./selector-catalog.md`](./selector-catalog.md) § "Target binding".
- Step 4 (Verify) — `.btn-select-targets` is removed from the DOM after Apply persists; see [`./selector-catalog.md`](./selector-catalog.md) § "Has-targets indicator" and [`./dashboard-authoring/verification.md`](./dashboard-authoring/verification.md).

## Save As to a specific folder

Uses Ctrl+S for in-place save after the first Save As. First save requires the dialog:

### Finding the File menu ref

The File menu in the snapshot appears as a **child line** under a cursor=pointer parent:
```
- generic [ref=eXXXX] [cursor=pointer]:       ← parent container (empty label)
  - generic [ref=eYYYY] [cursor=pointer]: File ← THIS is the clickable File element
```

Pattern to find it in Python:
```python
def find_file_ref(snap):
    for l in snap.splitlines():
        if ': File' in l and 'generic' in l:
            refs = re.findall(r'\[ref=([\w]+)\]', l)
            if refs:
                return refs[-1]  # last ref on the line = the File element itself
    return None
```

**Do NOT** match on `generic \[ref=\w+\] \[cursor=pointer\]: File` with a regex — the element label text is on the same line but the `[cursor=pointer]` may not be. Use the line-text approach above.

### Save As flow

```python
# 1. Open File menu
file_ref = find_file_ref(snapshot())
pc('click', file_ref)
time.sleep(0.8)

# 2. Click Save As (label in accessibility tree is "Save As" — no ellipsis)
snap2 = snapshot()
save_as_refs = re.findall(r'generic \[ref=([\w]+)\]: Save As', snap2)
pc('click', save_as_refs[0])
time.sleep(2)

# 3. Fill name (default text is "New Dashboard")
snap3 = snapshot()
name_tb = re.findall(r'textbox \[ref=([\w]+)\]: New Dashboard', snap3)
pc('fill', name_tb[0], 'my-dashboard-name')

# 4. Save (folder remembers last location — no need to navigate if reusing same folder)
snap4 = snapshot()
save_btn = re.findall(r'button \"Save\" \[ref=([\w]+)\]', snap4)
pc('click', save_btn[0])
time.sleep(3)
# Page title changes to the new name — verify with snapshot
```

**Gotchas:**
- The accessibility tree label is `Save As` (no `...`). Regex `Save As\.\.\.` will not match.
- The "Save in:" row shows the last-used folder — it persists across dashboards in the same session. Confirm it shows the right folder before clicking Save.
- Name textbox default value is `New Dashboard`. Use `pc('fill', ref, name)` to replace it (no need to triple-click or Ctrl+A).

**Shortcut:** Recent folders appear as direct clickable options in the Save in: dropdown (e.g., "dashboard", "report", "My Reports"). Click directly to skip double-click navigation.

## Prompt panel on first run after Save As

> See [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md) for the cross-surface rule (Save As preserves prompt configuration; the dashboard re-presents the prompt panel on first run).

<!-- TODO: re-verify Library 26.06 mechanics — selector ref naming and "Run Dashboard" button surface for Library-saved dashboards have not been captured in a session yet. Behavior is server-side, so the rule is expected to apply, but per-build evidence is missing. -->

## Evidence

Session 2026-04-25 — `airline-viz-dashboard` (ID: 096CC744F642E7EEF93D68A4E3C5DBE5) saved to MicroStrategy Tutorial > Shared Reports > _strategy-test > dashboard. 14 pages, one per visualization type, all using `airline dataset with filter`.

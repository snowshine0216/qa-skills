**Purpose:** Library 26.07 — most reliable Create Dashboard path (Template picker → Blank Dashboard) and the canonical Existing Dataset attach flow after the editor opens.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./insert-toolbar.md](./insert-toolbar.md), [../../_shared/dashboard-preflight.md](../../_shared/dashboard-preflight.md)
## Dashboard object browser (Add Existing Objects) browses hierarchies/attributes via legacy /servlet/taskProc, NOT the REST /api/hierarchies endpoints used by the Report-editor Data Explorer.

```text
grep -cE 'servlet/taskProc' net.log => 35 ; grep -cE '/api/hierarchies|dataExplorer|/attributes' net.log => 0 ; attribute node img class = 'mstrmojo-TreeNode-state leaf'
```

Evidence: In the dashboard (Web-Dossier / mstrmojo) authoring editor, opening 'Add Existing Objects' and expanding the Customers hierarchy produced 35 POST /servlet/taskProc calls and ZERO REST /api/hierarchies/{id}/attributes or /api/hierarchies/{id}/dataExplorer across 93 total requests. Member attributes render as mstrmojo-TreeNode-state 'leaf' nodes (span.mstrmojo-TreeNode-text.attribute) with no expand caret, so there is no element-level drill and dataExplorer is never invoked. The only /api/model call was reports/{id}/instances (grid data), unrelated to hierarchy browse.
## Create New > Dashboard/Report does NOT inherit the project you are browsing - the 'Create ... in' project selector remembers the last project used for CREATION, per user, across navigation and reloads. Navigating to /app/<tutorialProjectId> first does not change it. The failure is silent and expensive: the Blank-Dashboard editor opens with a plausible URL, and the only tell is that Add Existing Objects lists a foreign hierarchy set (here '03. Materialbezogen / BCIN-7540 / CLIENTAUTODATA / Compose / Test Data' instead of Tutorial's 'Customers / Geography / Products / Promotions'). The URL's first GUID IS the project id, so compare it against the expected project GUID before building anything. The selector is an antd Select (input[role=combobox].ant-select-selection-search-input) whose host is .ant-select.project-selector; after selecting, the host's innerText becomes '<projectGuid>\n<projectName>', which is the cheapest positive assertion available.

```text
# 1. Assert the project BEFORE clicking Blank Dashboard / Blank Report
playwright-cli --raw eval '() => document.querySelector(".ant-select.project-selector").innerText.trim()'
# => "ab"   <-- wrong project, the editor would be built against it

# 2. Switch it (antd Select; options are portalled .ant-select-item-option)
playwright-cli --raw eval '() => { const i=document.querySelector(".ant-select-selection-search-input[role=combobox]"); i.closest(".ant-select").setAttribute("data-qa-projsel","1"); }'
playwright-cli click '[data-qa-projsel="1"]'; sleep 3
playwright-cli --raw eval '() => { [...document.querySelectorAll(".ant-select-item-option")].filter(e=>e.offsetHeight>0).find(e=>e.textContent.trim()==="MicroStrategy Tutorial").setAttribute("data-qa-tut","1"); }'
playwright-cli click '[data-qa-tut="1"]'; sleep 6
playwright-cli --raw eval '() => document.querySelector(".ant-select.project-selector").innerText.trim()'
# => "B7CA92F04B9FAE8D941C3E9B7E0CD754\nMicroStrategy Tutorial"   <-- guid + name confirms

# 3. Post-hoc tell if you skipped step 1: the editor URL's FIRST guid is the project id
#    /app/<projectId>/<objectId>/K53--K46/edit?isNew=true
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_EmailBursting attempt 2, Library 26.08 tec-l-1183620; screenshots 013/014
## Add Data > 'Existing Objects...' is the way to build a dashboard dataset straight from SCHEMA attributes (no pre-built report needed) - it opens 'Add Existing Objects' with a hierarchy tree, an object-type dropdown, a 'Drag objects here.' target (.mstrmojo-Box.datasetEditorUnitlistContainer) and a disabled Add button. Three traps. (1) Tree node labels use a NON-BREAKING SPACE (U+00A0) between words, so `.textContent.trim()==="Customer Email"` and even `/Customer Email/.test(...)` both return NOTHING while a `.map(e=>e.textContent.trim())` dump prints the label perfectly - normalise with `.replace(/\u00a0/g," ")` before matching. (2) Expanding a hierarchy pushes nodes BELOW the dialog's clipped viewport; the rect is still non-zero (e.g. cy 972 on a 1050-high viewport) so a click there lands outside the dialog - always scrollIntoView({block:'center'}) then re-read the rect and gate on elementFromPoint. (3) Neither a real-pointer double-click on the node nor `playwright-cli drag <src> <dst>` adds the object; only a hand-rolled pixel drag (mousedown, 3-4 intermediate mousemoves, mouseup) lands it, after which the target reads 'Clear All (1)|<object>' and Add loses its 'disabled' class. The SAME hand-rolled drag is also the only thing that binds a dataset object into the canvas grid.

```text
# 0. Add Data menu -> 'Existing Objects...' (menu items are .mstrmojo-ui-Menu-item)
# 1. NBSP-safe node match + scroll into the dialog's visible band
playwright-cli --raw eval '() => { const norm=s=>s.replace(/\u00a0/g," ").trim(); const n=[...document.querySelectorAll("span.mstrmojo-TreeNode-text")].find(e=>norm(e.textContent)==="Customer Email"); n.setAttribute("data-qa-obj","1"); n.scrollIntoView({block:"center"}); }'
playwright-cli --raw eval '() => { const n=document.querySelector("[data-qa-obj=\"1\"]"); const r=n.getBoundingClientRect(); const cx=Math.round(r.x+r.width/2), cy=Math.round(r.y+r.height/2); const top=document.elementFromPoint(cx,cy); return {cx,cy,hitOk:n===top||n.contains(top)}; }'

# 2. WRONG - both are silent no-ops here:
#    real-pointer double-click on the node
#    playwright-cli drag '[data-qa-obj="1"]' '[data-qa-dropzone="1"]'
# RIGHT - hand-rolled pixel drag with intermediate moves
playwright-cli mousemove "$SX" "$SY"; sleep 1; playwright-cli mousedown; sleep 1
playwright-cli mousemove 600 540; sleep 1; playwright-cli mousemove 800 530; sleep 1
playwright-cli mousemove 960 515; sleep 1; playwright-cli mouseup

# 3. Oracle that the drop landed
playwright-cli --raw eval '() => document.querySelector(".datasetEditorUnitlistContainer").innerText.replace(/\s*\n\s*/g,"|")'
# => "Clear All (1)|Customer Email"   (before the drop it reads "Drag objects here.")
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_EmailBursting attempt 2, Library 26.08 tec-l-1183620; screenshots 015/016/017
## Two creation entry points on `Create New > Dashboard` — prefer the inner anchor

The `Create New > Dashboard` menuitem in Library 26.07 has two click targets that produce different dialogs:

| Target | Resulting dialog | Reliability |
|---|---|---|
| `li.mstrd-MenuItem` (outer LI) | "New Dashboard" Add-Data wizard — dataset checkbox + Create | Finicky — checkbox toggle silently fails in some session states (see Gotcha below) |
| `<a>` child of the same LI | Template picker — "Add Data | Select Template" tabs with `Blank Dashboard` and template tiles | Reliable; sidesteps the dataset-binding-in-dialog entirely |

**Prefer the inner anchor + Blank Dashboard.** Attach the dataset *after* the editor opens via Existing Dataset (below).

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"navbar-create-new\"]").click()'
sleep 2
playwright-cli --raw eval '() => {
  const item = Array.from(document.querySelectorAll("li.mstrd-MenuItem")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Dashboard");
  item.querySelector("a").click();  // click the anchor, NOT the LI
}'
sleep 5
# Template picker now open
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("button")).find(b => b.offsetHeight > 0 && b.textContent.trim() === "Blank Dashboard").click()'
# Editor opens at `<dashboard-id>/edit?isNew=true` with one default `Visualization 1` Grid placeholder
```

### Gotcha — Add Data tab single-click does not toggle the checkbox

In the LI-path "New Dashboard" wizard, single-clicking the row text (NOT the checkbox cell) of a dataset highlights the row but leaves the checkbox unchecked. Clicking `Create` then proceeds with **no dataset bound** — the editor opens blank, and you need to attach via Existing Dataset anyway. This is the reason the Template picker + Existing-Dataset-after-open path is the recommended two-step recipe.

## Attach a dataset via Existing Dataset (after editor opens)

The picker is the canonical attach surface once the editor is open. Direct clicks (not pixel-mouse) work for navigation here.

```bash
# Open Existing Dataset picker
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-add-data\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Existing Dataset...").click()'
sleep 3
```

### Picker mechanics

- **"Save in:" dropdown** at the top toggles the listing root: `My Reports` vs `Shared Reports`.
- Folders within each root are **flat-listed alphabetically**; double-click navigates into a folder.
- The **up-arrow** button (right of the location label) navigates one level up. **No breadcrumb is rendered.**
- The dataset row is selected with a single click; the bottom `Select` button commits.

```bash
# Double-click a folder by name (dispatched MouseEvent path — direct .click() works here)
playwright-cli --raw eval '() => {
  const t = Array.from(document.querySelectorAll("table")).filter(t => t.offsetHeight > 0).find(t => t.textContent.trim() === "<folderName>");
  const r = t.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + r.width/2, clientY: r.y + r.height/2, detail: 2, view: window };
  ["mousedown","mouseup","click","dblclick"].forEach(t2 => t.dispatchEvent(new MouseEvent(t2, opts)));
}'

# Single-click the dataset row, then click Select
playwright-cli --raw eval '() => {
  const t = Array.from(document.querySelectorAll("table")).filter(t => t.offsetHeight > 0).find(t => t.textContent.trim() === "<datasetName>");
  const r = t.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + r.width/2, clientY: r.y + r.height/2, view: window };
  ["mousedown","mouseup","click"].forEach(t2 => t.dispatchEvent(new MouseEvent(t2, opts)));
}'
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("div.mstrmojo-Button")).find(b => b.offsetHeight > 0 && b.textContent.trim() === "Select").click()'
# Datasets sidebar populates within ~5s — poll `.mstrmojo-RootView-datasets` textContent length
```

### Gotcha — the Search box does NOT filter the picker listing

The picker has a `Search...` textbox (`.mstrmojo-SearchBox-input.focus-visible`) that accepts typed text but does **not** trigger any filter on the visible listing — the listing stays alphabetical of the current folder regardless of the search text. Cross-folder discovery by name is not supported by the picker UI in 26.07.

**Pre-flight: locate the dataset's actual folder before opening the picker.** For datasets owned by a non-current user (e.g. `Normal report - bxu` when logged in as `mstr1`), the conventional location is `Shared Reports > <ownerName> > 02. Reports`. **Skip the search box and drill folders.**

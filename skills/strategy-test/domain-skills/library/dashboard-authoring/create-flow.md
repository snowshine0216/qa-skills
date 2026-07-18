**Purpose:** Library 26.07 — most reliable Create Dashboard path (Template picker → Blank Dashboard) and the canonical Existing Dataset attach flow after the editor opens.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./insert-toolbar.md](./insert-toolbar.md), [../../_shared/dashboard-preflight.md](../../_shared/dashboard-preflight.md)
## Dashboard object browser (Add Existing Objects) browses hierarchies/attributes via legacy /servlet/taskProc, NOT the REST /api/hierarchies endpoints used by the Report-editor Data Explorer.

```text
grep -cE 'servlet/taskProc' net.log => 35 ; grep -cE '/api/hierarchies|dataExplorer|/attributes' net.log => 0 ; attribute node img class = 'mstrmojo-TreeNode-state leaf'
```

Evidence: In the dashboard (Web-Dossier / mstrmojo) authoring editor, opening 'Add Existing Objects' and expanding the Customers hierarchy produced 35 POST /servlet/taskProc calls and ZERO REST /api/hierarchies/{id}/attributes or /api/hierarchies/{id}/dataExplorer across 93 total requests. Member attributes render as mstrmojo-TreeNode-state 'leaf' nodes (span.mstrmojo-TreeNode-text.attribute) with no expand caret, so there is no element-level drill and dataExplorer is never invoked. The only /api/model call was reports/{id}/instances (grid data), unrelated to hierarchy browse.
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

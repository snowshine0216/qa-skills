**Purpose:** BI Web ObjectBrowser dialog (`mstr583` family) — widget map, search vs browse mode, 50-item pagination. Used by every BI Web flow that picks a dataset, a destination folder, or any saved object via this dialog.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./filter-panel.md](./filter-panel.md), [./report-authoring.md](./report-authoring.md), [./document-authoring.md](./document-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## ObjectBrowser widget map (mstr583)

| Widget ID | Type | Role |
|-----------|------|------|
| `mstr583` | mstrmojo-ObjectBrowser | Dialog container |
| `mstr590` | mstrmojo-OBListItemIcon | Up/back button (disabled at root) |
| `mstr604` | mstrmojo-SearchBox | Search input (`input.mstrmojo-SearchBox-input`) |
| `mstr604sbSearch` | button | Search/clear icon |
| `mstr607` | Booklet | List container — `turnFwd()`, `turnBack()`, `turn()` |
| `mstr613` | button | First-page arrow |
| `mstr614` | button | Previous-page arrow |
| `mstr615` | button | Next-page arrow |
| `mstr616` | button | Last-page arrow |
| `mstr617` | label | Page indicator ("of N pages") |

**Gotcha:** IDs are stable per session; re-read on full reload or after server upgrade.

## Search mode vs browse mode

ObjectBrowser has two distinct states. **Always stay in browse mode to navigate folders.**

- **Browse mode** (default): folder tree visible, all pagination buttons active.
- **Search mode**: entered after triggering a keyup on the search input. Searches **object names** (reports/datasets) — NOT folder names. Pagination buttons (`mstr615`, `mstr616`) are disabled in search mode.

```javascript
// Check current mode:
document.getElementById("mstr617").textContent;
// "of 3 pages" → browse mode
// "of 0 pages" → search mode, no folder results

// Clear search and return to browse mode (captureDomEvent required):
mstrmojo.all["mstr604"].captureDomEvent(
  "click",
  document.getElementById("mstr604sbSearch"),
  { type: "click", target: document.getElementById("mstr604sbSearch") }
);
```

**Gotcha:** Searching "strategy-test" returns 0 results — search does not scan folder names. Use pagination in browse mode to reach folders starting with "s".

## 50-item pagination

Shared Reports renders alphabetically, 50 items per page. On a populated server:
- Page 1 covers roughly A–N (e.g. `_Report MDX` → `New Folder (2)`)
- Folders starting with "s" (e.g. `strategy-test`) are on page 2+

```javascript
// Enumerate visible items on current page:
const dlg = document.getElementById("mstr583");
const texts = [...new Set(
  Array.from(dlg.querySelectorAll("[class*=item],[class*=Item]"))
    .filter(n => n.offsetHeight > 0 && n.textContent.trim().length < 60)
    .map(n => n.textContent.trim())
)];

// Advance to next page (must be in browse mode):
mstrmojo.all["mstr615"].captureDomEvent(
  "click",
  document.getElementById("mstr615"),
  { type: "click", target: document.getElementById("mstr615") }
);
// Wait ~500ms, then re-enumerate
```

## Report Editor object browser — tree/list display-format toggle

The Report Editor's left **ALL OBJECTS** panel has a display-format toggle that switches the object browser between **List** mode (click a folder/hierarchy = navigate into it, replacing the view) and **Tree** mode (each node — folders, Hierarchies, user hierarchies, attributes, elements — gets an inline **expand caret ▸/▼** and expands in place). Tree mode is what surfaces the legacy hierarchical drill `Hierarchies ▸ <hierarchy> ▸ <attribute> ▸ <element> ▸ <child attribute> ▸ …`.

```javascript
// Toggle id is stable; title reflects the *target* mode you'd switch to.
const t = document.getElementById("changeFormat"); // class mstrIcon-btnChangeDisplayFormatTree ⇄ ...List; title "Tree"|"List"
t.closest("a") && t.closest("a").click();          // href: mstrWeb?...evt=83005&src=...tbObjBrwsr.pbt.83005
document.getElementById("upFolder");                // sibling "Up One Level" (mstrIcon-btnUpFolderDisabled at root)
```

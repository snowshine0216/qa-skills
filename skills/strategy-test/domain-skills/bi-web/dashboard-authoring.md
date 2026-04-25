**Purpose:** BI Web dashboard authoring — create a new dashboard, add an existing report as a dataset via the ObjectBrowser dialog, handle the auto-opened modal, navigate folders with pagination.
**Related:** [./README.md](./README.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)

## Create dashboard and add dataset — full workflow

```javascript
// 1. Navigate to BI Web home (already logged in)

// 2. Open New Dashboard: File > New > Dashboard (or click the "New Dashboard" button)
//    Page title becomes "New Dashboard. <name>" once the editor is open

// 3. The DATASETS panel auto-launches an "Add Existing Objects" modal (widget: mstr418)
//    Close it before proceeding — it blocks further interaction:
mstrmojo.all["mstr418"].close();

// 4. In the DATASETS panel, click "Existing Dataset" (or "Add Dataset" > "Existing Dataset")
//    The ObjectBrowser dialog opens (widget: mstr583)
```

```bash
# 5. (Optional) Switch location via the header dropdown
playwright-cli click "text=Shared Reports"   # opens location picker
playwright-cli click "text=My Reports"       # switches to personal folder

# 6. Paginate to find the target folder (see Pagination section below)

# 7. Navigate into the folder — double-click
playwright-cli dblclick "text=strategy-test"

# 8. Single-click the report to highlight, then click Select
playwright-cli click "text=My Prompted Report"
playwright-cli click "text=Select"
```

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


## Attribute prompt panel when running a saved dashboard

When a newly-saved dashboard was built from a prompted report, BI Web re-presents the prompt panel on first run. This is expected — the server requires a prompt answer before rendering the grid.

```bash
# After clicking "Run newly saved dashboard", the prompt panel appears automatically.
# Inspect the snapshot file to find the current "Run Dashboard" button ref:
ls -t .playwright-cli/*.yml | head -1 | xargs grep -E 'Run Dashboard.*ref=|button.*Run Dashboard' | head -3

# Answer the prompt (list-box: Available | Selected columns)
# Attributes are pre-selected from the original run — verify via snapshot before proceeding
# Click the Run Dashboard button (ref is session-dependent, e.g. e131):
playwright-cli click "e131"
# Dashboard grid renders with the prompt answer applied
```

**Why:** File > Save As preserves the original prompt configuration. The "Run Dashboard" button at the bottom of the prompt row is distinct from the Save As dialog's "OK" — do not confuse the two. Refs are dynamic; always read them from the latest snapshot file rather than hardcoding.


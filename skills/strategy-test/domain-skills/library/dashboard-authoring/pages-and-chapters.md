**Purpose:** Library 26.07 — chapter/page management during authoring, the new-page free-form reset gotcha, the sidebar swap to TOC after add-page/add-chapter, and the view-mode TOC dropdown for navigation.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./layout-modes.md](./layout-modes.md), [./insert-toolbar.md](./insert-toolbar.md), [./verification.md](./verification.md)

## Add Chapter / Add Page — authoring-toolbar buttons

Both respond to `.click()` directly (no pixel-mouse needed for these two). After click, `.macro-current-chapter-name` and `.macro-current-page-name` update synchronously. `Add Page` inserts the new page **immediately after the currently-active page** and switches focus to it, so building sequentially (rename current → add → rename new → …) yields correct TOC order with no reorder step (drag-reorder of TOC rows is not automatable here).

```bash
# New chapter = new Page 1 inside the chapter; editor switches focus to it
playwright-cli --raw eval '() => document.querySelector(".item.btn.addChapter").click()'

# New page added after the active page; editor switches focus to it
playwright-cli --raw eval '() => document.querySelector(".item.btn.addPage").click()'

# Confirm context
playwright-cli --raw eval '() => ({
  chapter: document.querySelector(".macro-current-chapter-name")?.textContent,
  page:    document.querySelector(".macro-current-page-name")?.textContent
})'
```

| Element | `data-feature-id` | Sub-class |
|---|---|---|
| Add Chapter button | `authoring-toolbar-add-chapter` | `.item.btn.addChapter` |
| Add Page button | `authoring-toolbar-add-page` | `.item.btn.addPage` |

### Saving — File→Save is a `.mtxt` item, PIXEL-click only

The File→Save menu item is class `.mtxt`. It must be actuated by a **pixel click**: pixel-click the menubar File title to open the menu, then pixel-click the `.mtxt` "Save" item. A JS `.click()` or `:text-is` click on the Save item opens nothing and does **not** persist.

## Free-form layout RESETS to responsive on each new page

The page-level toggle (`authoring-toolbar-toggle-manual-mode`) is **per-page, not chapter-wide**. Every new page (and the new Page 1 inside a new chapter) lands in Automatic Layout — flip explicitly per page if free-form is required.

```bash
# Per-page free-form flip after adding
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]").click()'
```

**State persists after save** — see [`./layout-modes.md`](./layout-modes.md) § "Per-page layout-mode state is serialized…". The reset is session-time only.

### Authoritative free-form signal = toggle `on` class (NOT GroupContainer count)

To detect whether the current page is free-form, read the `on` class on the toggle button — it is page-scoped and survives Save+reload. Do **not** infer free-form from `.mstrmojo-GroupContainer` count: after navigating between pages, a just-visited free-form page leaves its GroupContainer mounted (`offsetHeight` may stay `>0` briefly), so counts give false positives across TOC navigation.

```bash
playwright-cli --raw eval '() => { const t=document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]"); return t && t.classList.contains("on") ? "FREE-FORM" : "auto"; }'
```

## Sidebar swap quirk after add-page / add-chapter

Clicking Add Page or Add Chapter frequently swaps the left sidebar from `Datasets` to `Contents` (TOC). The `.item.datasetsPanel` icon may still show class `on` but the dataset attribute list is hidden behind the TOC pane — drag-to-bind from a dataset row then fails with "Category not found" with no obvious cause.

**Workaround — toggle the icon twice** to restore the Datasets panel:

```bash
playwright-cli mousemove 24 152 && playwright-cli mousedown && playwright-cli mouseup
sleep 1
playwright-cli mousemove 24 152 && playwright-cli mousedown && playwright-cli mouseup
# Datasets panel reliably shows again
```

This is the #1 silent failure mode for drag-binding on newly added pages — always re-show Datasets first.

## Per-page DOM ephemerality (editor + view mode)

Library 26.07 only mounts the CURRENT page's contents into the live DOM tree. Previously-visited pages' VIBoxes and GroupContainers persist as offscreen-hidden DOM nodes (`offsetHeight === 0`) for a few seconds after navigation. Group-count verification scripts MUST filter by `offsetHeight > 0` to avoid double-counting:

```bash
playwright-cli --raw eval '() => {
  const userGroups = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .filter(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  const visibleUserGroups = userGroups.filter(g => g.offsetHeight > 0);
  return visibleUserGroups.length;   // current-page user-group count
}'
```

See [`./verification.md`](./verification.md) for the full two-pass (in-DOM vs visible) recipe.

## Rename a chapter/page — CONTENTS TOC right-click menu

Rename from the CONTENTS TOC via the row's **right-click** context menu. Context-menu items are class `.mtxt` (NOT `.mstrmojo-ui-Menu-item`). The right-click needs real OS pointer events (`mousedown right` / `mouseup right`). Clicking "Rename" focuses a `.mstrmojo-EditableLabel`; then select-all + type + Enter commits. Chapter context menu = Insert Page · Insert Chapter · Duplicate Chapter · Rename · Manage Access. Em-dash (`—`) and middot (`·`) type correctly via `playwright-cli type`.

```bash
# Right-click the TOC row (real pointer events), then locate the "Rename" .mtxt item
playwright-cli --raw eval '() => { const it=Array.from(document.querySelectorAll(".mtxt")).filter(e=>e.offsetHeight>0).find(e=>e.textContent.trim()==="Rename"); const r=it.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}; }'
# pixel-click that point → .mstrmojo-EditableLabel focuses → select-all + type + Enter
```

## View-mode TOC dropdown — for navigating saved dashboards

In view mode the Table-of-Contents dropdown is the canonical entry to switch chapter/page. Trigger element: `[aria-label="Table of Contents"]` (top header, near bookmark/history icons).

| DOM class | Role |
|---|---|
| `.mstrd-ToCDropdownMenuContainer-menuLevel1` | Chapter row — contains the chapter title + expand-toggle that lists pages |
| `.mstrd-ToCDropdownMenuContainer-menuLevel2` | Page row — clickable to navigate |

A footer label `Page N of M` appears at the bottom of the dropdown — useful for total-page verification.

```bash
# Open the TOC dropdown in view mode
playwright-cli --raw eval '() => document.querySelector("[aria-label=\"Table of Contents\"]").click()'
sleep 2

# Enumerate chapters and pages
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrd-ToCDropdownMenuContainer-menuLevel1, .mstrd-ToCDropdownMenuContainer-menuLevel2")).filter(e => e.offsetHeight > 0).map(e => ({ level: e.className.includes("Level1") ? 1 : 2, text: e.textContent.trim() }))'
```

### URL pattern after page navigation

```
/<libraryRoot>/<projectId>/<dashboardId>/<chapter-key>--<page-key>
# e.g. /W82E44266B65041FAA9AF559022F13B43--K22C997AB9D4BA5543735AE877E96F4D6
```

The bare published URL `/<projectId>/<dashboardId>` opens on the **LAST-EDITED page** (whichever was active when Save was clicked), not Chapter 1 / Page 1.

### Selecting a duplicate page label via Nth-occurrence indexing (view-mode dropdown)

In the **view-mode** dropdown, multiple chapters often share page labels (`Page 1`, `Page 2`). Prefer indexing by occurrence over exact-text match, then pixel-click the resolved point:

```bash
playwright-cli --raw eval '() => {
  const all = Array.from(document.querySelectorAll("*"))
    .filter(e => e.offsetHeight > 0 && e.children.length === 0 && e.textContent.trim() === "Page 1");
  const target = all[N];   // N=0 → C1P1, N=1 → C2P1, etc.
  const r = target.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Then pixel-click — this works for the VIEW-MODE dropdown only (see correction below for edit mode).
```

## Edit-mode page navigation needs a REAL click (NOT pixel-mouse)

In **EDIT mode**, navigating to a page in the CONTENTS TOC requires a real Playwright `click` (or `dblclick`) on the page row. A pixel `mousemove→mousedown→mouseup` at the row center only **selects** the row — it does **not** switch the canvas (`.macro-current-page-name` stays on the old page). This is the opposite of most mstrmojo gestures (toolbar submenus, tab add-btn, target-select), which need pixel-mouse. Tag the row, real-click it, then verify the switch via `.macro-current-page-name` and retry if it no-ops (clicks can no-op while the editor settles).

```bash
# Tag the target TOC row (left rail, x<360), e.g. page "1.1 Page …"
playwright-cli --raw eval '() => { const e=Array.from(document.querySelectorAll(".item.unit")).find(x=>x.offsetHeight>0 && x.getBoundingClientRect().x<360 && ((x.querySelector(".txt")||x).textContent||"").trim().startsWith("1.1 Page")); if(e){e.setAttribute("data-qa","pgnav"); return "ok";} }'
playwright-cli click '[data-qa="pgnav"]'
# Verify: .macro-current-page-name now reflects the new page; retry click if unchanged.
```

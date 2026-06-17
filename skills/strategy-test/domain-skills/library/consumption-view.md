**Purpose:** Library consumption (view-mode) mechanics — reopen a saved object, Share/export, bookmarks, and the Auto Narratives text contract. Verified live on Library 26.x (stg-env, 2026-06).
**Related:** [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [./report-authoring.md](./report-authoring.md), [../../interaction-skills/downloads.md](../../interaction-skills/downloads.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)
## Default-unpinned filter summary panel renders as a floating overlay (position:absolute, dim DossierViewCurtain backdrop) with a visible Pin button (title='Pin'); pinned state would add a --pinned modifier.

```text
bar '.mstrd-FilterSummaryBar'; expand '.mstrd-FilterSummaryBar-viewAll'; panel '.mstrd-FilterSummaryPanel'; pin '.mstrd-FilterSummaryPanel-pinButton' (title='Pin' when unpinned); curtain '.mstrd-DossierViewCurtain' (overlay-mode signal)
```

Why: Lets future runs verify pinned vs unpinned filter-summary state deterministically: presence of .mstrd-DossierViewCurtain + position:absolute + pinButton title='Pin' == default unpinned overlay; a --pinned class / docked layout + curtain absent == pinned.
Evidence: On R02_Big Amount of Filters opened in presentation/consumption mode, clicking .mstrd-FilterSummaryBar-viewAll ('View all') expanded the panel. eval reported panel computed position:absolute z-index:99, class 'mstrd-FilterSummaryPanel mstrd-FilterSummaryPanel--reportFilters' (NO --pinned modifier), a visible .mstrd-DossierViewCurtain backdrop rgba(0,0,0,0.15), and a visible .mstrd-FilterSummaryPanel-pinButton with title='Pin'. Screenshot 003 shows the panel floating over the report with a dim grey curtain over the content area and a 'Pin' tooltip/affordance.
## Pinned FilterSummaryPanel resize clamps at FLOOR=98px (NOT documented MIN=200) and CEILING=min(800,innerHeight-200); keyboard step=20px; default-on-pin = natural content height clamped, re-measured on each fresh expand->pin.

```text
.mstrd-FilterSummaryPanel-resizeHandle[role=separator][aria-valuemin][aria-valuemax][aria-valuenow]; keyboard ArrowUp/ArrowDown step 20; floor 98 ceiling min(800,innerHeight-200)
```

Why: Resolves the design-doc vs merged-code MIN discrepancy at runtime: enforced floor is 98px (matches aria-valuemin) for BOTH drag and keyboard. Future runs should assert 98, not 200, and compute ceiling from innerHeight.
Evidence: On R02_Big Amount of Filters (report, presentation/consumption mode, innerHeight=720), expanded .mstrd-FilterSummaryBar-viewAll then pinned via .mstrd-FilterSummaryPanel-pinButton (aria-label Pin->Unpin, aria-pressed false->true). Pinned panel: position static, --pinned class, no DossierViewCurtain. resizeHandle role=separator aria-orientation=horizontal tabIndex=0 aria-valuemin=98 aria-valuemax=520 aria-valuenow=490. Keyboard: ArrowDown +20px, ArrowUp -20px. Drove ArrowUp x30 -> floor held at 98px; ArrowDown x40 -> ceiling held at 520px. Mouse drag of handle below y=60 clamped at 98px; drag below window bottom clamped at 520px. Both drag and keyboard enforce the SAME bounds. innerHeight 720: effective max = min(800, 720-200) = 520, matches aria-valuemax. Unpin->re-pin restored 490 (natural content height re-measured), not the last-dragged 520 nor documented DEFAULT 400.
## Library report grid columns sort via the Shift+F10 column menu (Sort Ascending/Descending/Within/Advanced + Drill), NOT via a plain header click; ag-grid aria-sort is not updated by MicroStrategy's server-side sort.

```text
playwright-cli click <header-ref>; playwright-cli press 'Shift+F10'; // menu [role=menu] -> menuitemcheckbox 'Sort Descending' / menuitem 'Drill'
```

Why: Future runs that try to verify sort by clicking the header or reading ag-grid aria-sort will get a false negative. The real sort/drill affordance is the Shift+F10 column menu, and the menu renders fully below a pinned filter summary (not occluded).
Evidence: R02_Big Amount of Filters report grid (ag-grid) in consumption mode. A plain click on a column header only SELECTS the column (header gains [selected], aria-sort stays 'none'); it does not sort. Sort is applied via the per-column menu opened with Shift+F10 on the focused header.
## While the filter summary is pinned, the report grid reflows below the docked panel and ALL in-canvas grid affordances remain reachable and un-occluded: column-menu Sort (Shift+F10), right-click cell Drill, and the col-resize handle. Per-viz Maximize is structurally absent on a single-visualization report (only one .ag-root-wrapper / one viz), unrelated to pin state.

```text
document.elementFromPoint(handleCx, handleCy).closest('.ag-header-cell') !== null && getComputedStyle(handle).cursor==='col-resize'  // proves resize handle un-occluded by pinned panel
```

Why: Confirms the in-canvas-affordance coverage gate for the pin feature: pinned mode does not hide or block grid sort/drill/resize controls. Also documents that (a) drilling R02 raises an Application Error for every drill target (a report-level data limitation, reproduces unpinned, NOT a pin defect) and (b) single-viz reports have no Maximize affordance, so a Maximize step cannot be satisfied on R02.
Evidence: R02_Big Amount of Filters (report, consumption mode) with FilterSummaryPanel pinned (panelBottom=538). Grid (.ag-root-wrapper) reflowed to gridTop=553, sitting entirely below the docked panel, no DossierViewCurtain. All in-canvas grid affordances verified reachable below the panel: (1) column Sort via Shift+F10 column menu -> Sort Descending applied (menu re-open showed [checked] + a new 'Clear Sort' item); (2) column resize handle hit-tested topmost at its center (elementFromPoint == grid header cell), cursor=col-resize, coveredByPinnedPanel=false; (3) Drill via both the Shift+F10 column menu and a right-click cell context menu (Drill/Number Format/Copy Cell) - both opened full drill-target submenus below the panel.
## Filter Data flyout pin affordance is .mstrd-IconButton.icon-pin / .icon-unpin (aria-label Pin/Unpin), distinct from .mstrd-FilterSummaryPanel-pinButton

```text
document.querySelector('.icon-pin') // aria-label='Pin'; after click -> '.icon-unpin' aria-label='Unpin'
```

Why: Documents a second, independent pin affordance reachable via the toolbar filter funnel even when the FilterSummaryBar has not rendered. Verifies consumer-level pin/unpin works with no extra privilege gate, and gives a deterministic selector when the report grid is still executing.
Evidence: On R02 in consumption mode as consumer aexpm, the toolbar filter funnel ([class*=icon-tb_filter]) opens a 'Filter Data' flyout whose header carries a pin affordance: div.mstrd-IconButton.mstrd-DropdownMenu-headerIcon.icon-pin (aria-label='Pin'). A single click toggled it to .icon-unpin (aria-label='Unpin'); clicking again reverted to .icon-pin. No privilege prompt at any point.
## Reopen a saved object — quick-search, not the home grid

A freshly-saved object is NOT in the "Date Viewed" home grid (it sorts by view recency, and saving
does not count as viewing). Reopen via quick-search instead:

```js
// fill input[placeholder="Search"] with the object name, then click the matching result ROW —
// the clickable element is the enclosing `.mstrd-QuickSearchShortcutItem`, not the name label:
const row = [...document.querySelectorAll('.mstrd-QuickSearchShortcutItem-name')]
  .find(e => e.textContent.trim() === name)
  ?.closest('.mstrd-QuickSearchShortcutItem');
row.click();   // navigates to the object's consumption view
```

(When the object IS in the home grid, the navigating element is the `.mstrd-DossierItem-link`
anchor, not the visible name label.)

## Share menu / exports — the Share icon is a TOGGLE

The consumption-view toolbar controls are icon DIVs: Share `[class*=icon-tb_share]`, filter funnel
`[class*=icon-tb_filter]`, bookmark `[class*=icon-tb_bookmark]`. After an export, the Share menu
stays OPEN — a blind Share-icon click toggles it shut and breaks back-to-back exports. Click Share
only when the wanted item ("Export to Excel" / "Export to PDF") isn't already visible.

The export item opens an Export Settings dialog whose commit button is
`.mstrd-Button--hot.mstrd-Button--lg` (the PDF dialog also has a hot orientation toggle without
`--lg`, so require both classes). Clicking it triggers the download — capture it explicitly; the
browser's default download dir is not the run dir (see
[../../interaction-skills/downloads.md](../../interaction-skills/downloads.md)).

## Bookmarks

Bookmark icon → "Add New" → `input.mstrd-BookmarkInputBox-input` → Save. Scope the Save click to
`.mstrd-BookmarkInputBox` — the page has other "Save" buttons.

## Auto Narratives — read `.summary-container` only

The generated narrative text lives in `.summary-container`. Do NOT take the longest
`[class*=Summary]`/`[class*=narrative]` match: the outer `.autonarratives … has-header-banner`
wrapper is longer and its textContent appends a stale "Failed to generate auto narratives … try
again later" banner even after a successful generation — any error-text check against the wrapper
rejects a valid narrative. Poll `.summary-container`, require non-trivial length, and require the
text to be stable across two polls (streaming finished) before accepting.

## Evidence

ocu-sanity-test Part 1/2 bring-up, stg-env 26.x, cold-run validated 2026-06-09/10 (runs
`ocu_20260609_1357`, `ocu_20260610_1253`).

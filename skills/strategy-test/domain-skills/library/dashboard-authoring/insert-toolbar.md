**Purpose:** Library 26.07 authoring-toolbar inventory — full `data-feature-id` list, submenu vs single-click patterns, the selection-context insert rule, and per-widget insertion specifics (Text, Shape, Image, KPI, Visualization gallery).
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./layout-modes.md](./layout-modes.md), [./panel-stack.md](./panel-stack.md), [./groups.md](./groups.md), [../selector-catalog.md](../selector-catalog.md), [../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md)
## Dashboard/Web-Dossier 'Add Data -> Existing Objects' object browser is the LEGACY mstrmojo flat/tree list, NOT the ag-Grid used by the Report Editor object browser.

```text
document.querySelector('[data-feature-id=authoring-toolbar-add-data]').click(); Array.from(document.querySelectorAll('.mstrmojo-ui-Menu-item')).find(e=>e.textContent.trim()==='Existing Objects...').click(); // then assert document.querySelectorAll('.ag-root').length===0
```

Evidence: On DASH_WebDossier (OBJ_Dashboard, id A81B2D9DB44D9885F802B78131ABAEA8) in /edit mode, Add Data submenu offers 'Existing Dataset...' and 'Existing Objects...'. Clicking 'Existing Objects...' opens the 'Add Existing Objects' dialog whose object browser DOM has .ag-root=0, .ag-header-cell=0, [col-id]=0 and 7 legacy mstrmojo tables; objects render as tree-nodes with a type-filter dropdown ('Attributes') and a search box. localStorage 'mstr.report.objectBrowserGridColumnOptions' stays null before AND after opening it.
## Toolbar inventory

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("[data-feature-id^=authoring-toolbar]")).filter(e => e.offsetHeight > 0).map(e => e.getAttribute("data-feature-id"))'
```

| `data-feature-id` | idx | Behavior |
|---|---|---|
| `authoring-toolbar-visualization` | ~11 | Opens category picker (Grid/KPI/Bar/Line/Pie/Map/More/Custom) — hover `.category.<Name>` then click `.mstrmojo-VIGallery .item.ic-<VizSubtype>` |
| `authoring-toolbar-filter` | ~12 | Submenu — 5 subtypes (see [`../selector-catalog.md`](../selector-catalog.md)) |
| `authoring-toolbar-text` | ~13 | Submenu — `Text`, `Rich Text` |
| `authoring-toolbar-image` | ~14 | **Single-click** insert; opens an inline "Enter an image URL…" bar above the canvas |
| `authoring-toolbar-html-container` | ~15 | HTML Container (rich web embed) |
| `authoring-toolbar-shape` | ~16 | Submenu — `Line`, `Rectangle`, `Ellipse`, `Triangle`, `Polygon` |
| `authoring-toolbar-panel-stack` | ~17 | Submenu — `Panel Stack`, `Selector Panel`, `Form Panel` (all 3 verified — see [`./panel-stack.md`](./panel-stack.md)) |
| `authoring-toolbar-info-window` | ~18 | Dropdown — `Information Window`, `Selector Window` (options are `.mstrmojo-ui-MenuButton`, not Menu-item — see [`./information-window.md`](./information-window.md)) |
| `authoring-toolbar-auto-summary` | ~19 | Predefined NLG / Auto Summary |
| `authoring-toolbar-toggle-manual-mode` | ~27 | Free-form layout toggle — see [`./layout-modes.md`](./layout-modes.md) |
| `authoring-toolbar-add-chapter` | — | Add Chapter — see [`./pages-and-chapters.md`](./pages-and-chapters.md) |
| `authoring-toolbar-add-page` | — | Add Page — see [`./pages-and-chapters.md`](./pages-and-chapters.md) |
| `authoring-toolbar-add-data` | — | Opens Add Data submenu (`Existing Dataset...` etc.) — see [`./create-flow.md`](./create-flow.md) |

### Submenu activation pattern

For any submenu button, a single click opens the menu — it does NOT insert directly. Pick the option via `a.mstrmojo-ui-Menu-item` matched by `textContent.trim()`:

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-text\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("a.mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Text").click()'
```

**Gotcha:** treating a submenu button like an insert button (clicking it and expecting a widget on canvas) leaves the open menu in a confused state and the agent re-clicks producing nothing — always check whether the button has a submenu before assuming insert.

## Selection-context insert rule

The Insert toolbar drops the new widget into the **container of the currently-selected widget**. The mapping:

| Current selection | Insert lands at |
|---|---|
| Widget inside Panel 1 (selected) | Panel 1's containerNode |
| Widget at page-level (selected) | Page level |
| Nothing selected, or click in an empty page area that deselects everything | **Page level** (NOT inside the panel whose tab is active) |

> Clicking an empty area inside a panel often **does not** select the panel — it deselects everything and routes the next insert to the page. The reliable signal is "a widget INSIDE the target panel is selected".

```bash
# Force-select a widget inside the target panel before inserting
playwright-cli --raw eval '() => {
  const target = document.getElementById("<panel-1-widget-id>");
  const r = target.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + 20, clientY: r.y + 20, view: window };
  ["mousedown","mouseup","click"].forEach(t => target.dispatchEvent(new MouseEvent(t, opts)));
  return { selected: target.classList.contains("selected") };
}'
# Now click any Insert button — the new widget lands in the same panel.
# Verify via parent chain: closest(".mstrmojo-DocPanelStack-content") present == inside; absent == page-level.
```

## Per-widget specifics

### Visualization gallery (`authoring-toolbar-visualization`)

Category click does NOT navigate until a `mouseover`/`mouseenter` is dispatched on `.category.<Name>`, after which the subtype gallery shows. Insert via single click on `.mstrmojo-VIGallery .item.ic-<VizSubtype>`.

KPI subtype gallery (hover `.category.KPI`):

| Gallery item | Description |
|---|---|
| `.item.ic-ImageEnhancedKPI` | Image-Enhanced KPI |
| `.item.ic-KPICardVisualizationStyle` | KPI Card (clean tile with metric + delta indicator) |
| `.item.ic-MultiMetricKPI` | Multi-Metric KPI |
| `.item.ic-ComparisonKPI` | Comparison KPI |
| `.item.ic-Gauge` | Gauge |

Other category items used in BCED-4819: `.item.ic-VerticalBarChart`, `.item.ic-LineChart`, `.item.ic-VisGrid`. No bulk-insert shortcut — repeat the full path per viz.

### Text widget (`authoring-toolbar-text` → `Text`)

Inserts a `.mstrmojo-VITextBox`. Setting body content via `el.textContent = "..."` is silently discarded on save (the framework's `commitValueChange` only fires on real keyboard input through the contenteditable). The reliable path:

1. Enter edit mode on the body (`.vi-doc-tf-value-text.hasEditableText.mstrmojo-scrollNode`): **pixel-click
   once to select the VIBox, then a rapid second double-click** — this adds class `editable focus-visible`
   and sets `document.activeElement` to the body div. A lone Playwright `dblclick` (or `dblclick` on the
   selector) does **not** reliably enter edit mode. In free-form, a widget stacked above intercepts the
   click — **position/isolate the text first** (no overlap), then edit.
2. `playwright-cli type "<text>"`.
3. Click outside to commit. No explicit Save button on the widget.

Verified post-reopen text reads from `.vi-doc-tf-value-text.textContent`.

### Image widget (`authoring-toolbar-image`)

**Single-click action** — no submenu. Inserts `.mstrmojo-ImageBox` (top-level UnitContainer-root) AND simultaneously opens an inline `Enter an image URL or choose a file.` input bar with `Browse` + `OK`. URL is **optional** — leaving it empty renders a small placeholder icon, which is acceptable for structural-only fixtures. LAYERS-row icon class: `mstr-antd-icon ut102`.

To insert INSIDE a panel, apply the selection-context rule above (select a widget that's already in the target panel first).

**Setting a real image URL (verified, persists):** the URL field **validates the target is a real image
file** — a same-origin guess like `…/favicon.ico` hits the SPA HTML fallback and pops an
"Invalid URL — Please ensure that the URL points to a valid image file" dialog. A **`data:image/png;base64,…`
URI is accepted**, renders (`img.naturalWidth>0`), and survives Save+reload. The input needs real keyboard
`type` — programmatic `fill` is silently dropped. Two URL inputs coexist (the floating canvas bar at x>480
and the Format-pane "Insert Image" field at x<480) — both drive the same value; commit via either OK.

```bash
URI=$(printf 'data:image/png;base64,%s' "<base64-png>")
playwright-cli mousemove <floatInputX> <floatInputY>; playwright-cli mousedown; playwright-cli mouseup
playwright-cli press "ControlOrMeta+a"; playwright-cli press Backspace; playwright-cli type "$URI"
# click the floating bar's blue OK (ant-btn-primary at x>480)
```

### HTML Container widget (`authoring-toolbar-html-container`)

**Single-click insert, no submenu.** Inserts `.mstrmojo-HtmlBox`. The Format pane offers two modes via
tabs — **iFrame** (URL embed) and **HTML Text**. In iFrame mode, type the address into the Format-pane
`http://` **textarea** and click the full-width blue **OK**; the iframe `src` persists across Save+reload.
An external site may render an Access-Denied / 403 page (X-Frame-Options / lab proxy) — that is cosmetic;
the address is stored. Verified `https://www.microstrategy.com/` round-trips through reload.

### Shape widget (`authoring-toolbar-shape`)

Submenu — 5 types: `Line`, `Rectangle`, `Ellipse`, `Triangle`, `Polygon`. Inserts `.mstrmojo-DocShape`. LAYERS-row label uses the shape name (`Rectangle`, `Ellipse`, …) — NOT `Shape 1` / `Shape 2`. LAYERS-row icon class: `mstr-antd-icon ut101-<ShapeName>` (e.g. `ut101-Rectangle`). Selectable + groupable like any other widget.

```bash
# Enumerate shapes on canvas via LAYERS icon
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-tree-iconEle .mstr-antd-icon")).filter(e => e.offsetHeight > 0).map(e => e.className.match(/ut\d+(?:-\w+)?/)?.[0]).filter(c => c?.startsWith("ut101"))'
```

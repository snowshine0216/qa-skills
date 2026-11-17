**Purpose:** Create a new report in BI Web Design Mode — add metrics/attributes/user-hierarchies to the grid, add a prompt to the report filter, save to a folder. Covers single-hierarchy, multi-hierarchy, and same-hierarchy multi-attribute paths. (save flow → [./report-save.md](./report-save.md); fixture limits → [./report-fixture-limits.md](./report-fixture-limits.md); tutorial i18n fixtures → [./tutorial-i18n-fixtures.md](./tutorial-i18n-fixtures.md))
**Related:** [./README.md](./README.md), [./prompt-authoring.md](./prompt-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [./report-save.md](./report-save.md), [./derived-elements-dialog.md](./derived-elements-dialog.md), [./report-export.md](./report-export.md), [./report-fixture-limits.md](./report-fixture-limits.md), [./tutorial-i18n-fixtures.md](./tutorial-i18n-fixtures.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md)
## Object-browser context-menu action keys are object-type-dependent, and can be read live from the menu DOM instead of trusting the docs table. Each menu row is a `tr[li]` whose `li` attribute literally contains the call, e.g. li="microstrategy.bone('FolderObjectBrowser_display').selections.processContextMenu('aaqp');". Verified live 2026-07-16 on MSTR 11.6.0700 (tec-l-1183620): ATTRIBUTE menu = ag (Add to Grid), af (Add to Filter), aaqp (Add Qualification Prompt To Filter), aelp (Add Element Prompt To Filter). METRIC menu = ag, af, aup (Add Prompt To Filter) -- note `aup`, NOT aaqp, is the metric-qualification-prompt key. A saved PROMPT object's menu = af only. CORRECTION: the report-authoring.md action-key table lists `aaep` for Add Element Prompt; the real key is `aelp`. `aaep` does not exist in any of the three menus observed.

```text
() => {
  const out = [];
  document.querySelectorAll('[id*=_cmm] tr[li], [id*=cmm] tr[li]').forEach(tr => {
    const li = tr.getAttribute('li') || '';
    const m = li.match(/processContextMenu\('([^']+)'\)/);
    const label = (tr.querySelector('td.menu-item') || {}).textContent || '';
    if (m) out.push({key: m[1], label: label.replace(/\u00a0/g, ' ').trim()});
  });
  return out;
}
// -> [{key:'ag',label:'Add to Grid'},{key:'af',label:'Add to Filter'},{key:'aup',label:'Add Prompt To Filter'}]
```

Evidence: Right-clicked Attribute 'Category' (oid 8D679D3711D3E4981000E787EC6DE8A4) -> keys ag/af/aaqp/aelp. Right-clicked Metric 'Revenue' (oid 4C05177011D3E877C000B3B2D86C964F) -> keys ag/af/aup. Right-clicked saved prompt PMT_MetricQual_Revenue (oid 44A9985C594C17810787D49C80A59E89) -> key af only; firing af put 'Shortcut to: PMT_MetricQual_Revenue' into the REPORT FILTER.
## Open a new blank report

```bash
# Navigate to BI Web Design Mode — new blank report
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3110&src=mstrWeb.3110"
# Page title becomes "Blank Report. Strategy" when the editor loads
```

Wait until the object browser left panel and the report grid are visible before proceeding.

## Design Mode layout

| Zone | Selector hint | Purpose |
|---|---|---|
| Object browser (left panel) | `.mstrBrowser` | Browse folders; source for drag/right-click add |
| Report Filter | `row "REPORT FILTER …"` | Drag/add filter conditions and prompts |
| Report grid | `cell "Drop Metrics here to add data"` (ref=e238) | Drop metrics; shows data after run |
| View Filter | `row "VIEW FILTER …"` | Post-execution filter |

## Navigate the object browser to a folder

The object browser loads at the project root by default. Navigate to a subfolder:

```bash
# Click a visible folder link in the object browser
playwright-cli click "text=Sales Metrics"    # navigates into the folder

# Go up one level
playwright-cli click "text=Up One Level"     # ref=e373 in prior sessions (session-dependent)
```

## Add objects from object browser to grid

The verified path is: real-mouse right-click on the visible text span, then fire the **action key** on the active object browser **bone**. `captureDomEvent` and `dragTo` are both unreliable on this widget — see the gotcha below.

### Object browser bones (resolve dynamically)

BI Web 2021 exposes **two different bone names** depending on the active panel mode. Always resolve at run time before firing an action — the wrong bone returns `null` and `processContextMenu` throws `TypeError`.

| Active panel mode | Bone name | When visible |
|---|---|---|
| Standard folder browsing | `FolderObjectBrowser_display` | Schema Objects, Public Objects, plain folders |
| Data Explorer (inside a user hierarchy) | `deb_DataExplorerStyleObjectBrowser` | After entering Customers / Geography / Products / Time / any user hierarchy |

```javascript
// Pick whichever bone has selections this instant
const boneName = ['FolderObjectBrowser_display','deb_DataExplorerStyleObjectBrowser']
  .find(n => microstrategy.bone(n) && microstrategy.bone(n).selections);
const bone = microstrategy.bone(boneName);
```

### Action keys for `processContextMenu`

The right-click menu items map to short action keys. Use the key — text matching is locale-sensitive.

| Key | Menu item |
|---|---|
| `ag` | Add to Grid |
| `af` | Add to Filter |
| `aaqp` | Add Qualification Prompt |
| `aaep` | Add Element Prompt |

### Single-attribute / single-metric add — verified recipe

```bash
# 1. Locate the visible text span (third <span> child of the row, after icon spans).
#    Programmatic dispatchEvent / dblclick do NOT trigger — must use real mouse.
playwright-cli --raw eval "() => {
  const el = document.querySelector('[title=\"Attribute:  Country\"]');
  const span = el.querySelectorAll('span')[2];
  span.scrollIntoView({block:'center'});
  const r = span.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}"
# 2. Real-mouse right-click at <x>,<y>; wait ~1.5s for the menu to populate.
playwright-cli mousemove <x> <y>
playwright-cli mousedown right && playwright-cli mouseup right
# 3. Fire the action on whichever bone is active.
playwright-cli --raw eval "() => {
  const boneName = ['FolderObjectBrowser_display','deb_DataExplorerStyleObjectBrowser']
    .find(n => microstrategy.bone(n) && microstrategy.bone(n).selections);
  microstrategy.bone(boneName).selections.processContextMenu('ag');
}"
```

> **Gotcha — captureDomEvent is the wrong tool here.** The BI Web 2021 left-panel object browser does NOT register a widget in `mstrmojo.all` (no scriptClass contains `browser`), so the `captureDomEvent` pattern from [`../../interaction-skills/mstrmojo-events.md`](../../interaction-skills/mstrmojo-events.md) fails with `WIDGET_NOT_FOUND`. `dragTo` on these table rows silently no-ops as well. Pixel right-click + `processContextMenu(action)` is the only path that works.

## Multi-hierarchy: two hierarchies on the same grid

To place attributes from two **independent** user hierarchies (e.g. Geography + Time) on the same report, sequence the hierarchy entries inside the same Design Mode session. The `deb_DataExplorerStyleObjectBrowser` bone re-binds whenever a hierarchy is entered, so the same `processContextMenu('ag')` pattern works for each entry.

```bash
# 1. Enter Geography hierarchy
playwright-cli click "text=Geography"
# 2. Right-click Country (top-level Geography attribute) and Add to Grid
playwright-cli mousemove <cx> <cy>; playwright-cli mousedown right; playwright-cli mouseup right
playwright-cli --raw eval "() => microstrategy.bone('deb_DataExplorerStyleObjectBrowser').selections.processContextMenu('ag')"
# 3. Up One Level back to Hierarchies root, then enter Time
playwright-cli click "text=Up One Level"
playwright-cli click "text=Time"
# 4. Right-click Year (top-level Time attribute) and Add to Grid (same bone, same action)
playwright-cli mousemove <yx> <yy>; playwright-cli mousedown right; playwright-cli mouseup right
playwright-cli --raw eval "() => microstrategy.bone('deb_DataExplorerStyleObjectBrowser').selections.processContextMenu('ag')"
```

The two attributes render in separate row cells (Country | Year | <metric>), and when the saved report is later opened in Library Data Explorer, both hierarchies appear as independent expandable nodes.

> **Why this matters:** Each hierarchy must be **entered separately** because the panel re-binds the bone to whichever hierarchy is open. The hierarchy dropdown will not list a second hierarchy until both have been visited via click — `Up One Level` is the safe transition.

## Duplicate-attribute: multiple attributes from the **same** hierarchy

When adding two attributes that live in the **same** hierarchy (e.g. `Year` AND `Copy of Year` under `New Hierarchy`), the `deb_DataExplorerStyleObjectBrowser` bone does **not** auto-update `selections.items` between context-menu invocations. A right-click on the second attribute populates the menu DOM but leaves `selections.items` pointing at the first attribute — `processContextMenu('ag')` then silently re-adds the first attribute (or no-ops).

The fix: **left-click the row body first** to refresh the selection, then right-click and fire.

```javascript
// 1. Resolve the row container (the visible text span has a 0x0 rect; the parent DIV does not).
const span = document.querySelector('#deb_DataExplorerStyleObjectBrowser [oid="<TARGET_OID>"]');
const row  = span.closest('div, tr, li');
const r    = row.getBoundingClientRect();
const mx   = Math.round(r.x + r.width/2);
const my   = Math.round(r.y + r.height/2);
// 2. Clear any lingering context menus before clicking (they intercept pointer events).
document.querySelectorAll('[id*=cmm]').forEach(m => m.style.display = 'none');
```

```bash
# 3. Left-click to refresh selections, verify the oid flipped, THEN right-click and fire.
playwright-cli mousemove <mx> <my>; playwright-cli mousedown left; playwright-cli mouseup left
playwright-cli --raw eval "() => Object.keys(microstrategy.bone('deb_DataExplorerStyleObjectBrowser').selections.items||{})"
playwright-cli mousedown right; playwright-cli mouseup right
playwright-cli --raw eval "() => microstrategy.bone('deb_DataExplorerStyleObjectBrowser').selections.processContextMenu('ag')"
```

## Prompt type limitation: value prompts vs attribute prompts

**Value prompts (`ty="pr"`) cannot be added to the report grid in Design Mode.** Right-clicking a value prompt span in the object browser leaves the context menu table (`FolderObjectBrowser_display_cmm1`) empty — no items appear.

- Only `ty="m"` (metrics) and **attribute-based prompts** (e.g. "Choose from a list of attributes") produce context menu items when right-clicked.
- To add an attribute prompt to the grid: navigate Public Objects → Prompts, find the attribute prompt, right-click its GUID span → "Add to Grid".
- Value prompts must be added via the Report Filter area — they cannot be grid-added from the object browser.

Confirmed: `FolderObjectBrowser_display_cmm1` innerHTML stays empty after right-clicking a `ty="pr"` element.

## Save report (Save As)

BI Web 2021 Design Mode has no File menu; the Save As affordance is hidden behind a `force-save-as` feature flip on the report bone.

> **See [`./report-save.md`](./report-save.md)** — force-save-as flip, Save As dialog filling, and the two-OK-button gotcha (`id=26003` vs `#ok`).

## Known folder IDs (from env.json)

| Path | ID |
|---|---|
| `Shared Reports > _strategy-test > report` | `60723D5F6B43E7B183529B91268C29A9` |
| `Shared Reports > _strategy-test > prompt` | `6E677589CC42E49F55AEBF90AF9129B4` |
| `Shared Reports > _strategy-test > dashboard` | `06CCA1233543F4FA6F3CDA96157BBBD1` |

## Add metric to REPORT FILTER via drag — context menu blocker

When a metric has been right-clicked previously, the context menu div (`#ReportObjB1`) stays in the DOM and intercepts pointer events. `playwright-cli drag` will fail with "element intercepts pointer events". Hide the menu via JS before dragging.

```bash
# Dismiss leftover context menu before drag
playwright-cli eval '() => { document.querySelector("#ReportObjB1").style.display = "none"; return "done"; }'
# Then drag the metric from Report Objects panel to the REPORT FILTER drop zone
playwright-cli drag <metric-ref> <filter-drop-zone-ref>
```

After the drag, the REPORT FILTER shows a qualification row (e.g. "Revenue Greater than or equal to 0") with an **Apply** button. Click Apply to commit the condition before saving.

```bash
playwright-cli click <apply-button-ref>   # look for button "Apply" in the filter row
```

**Gotcha:** The context menu `#ReportObjB1` is session-persistent — check for it whenever a prior right-click occurred in the same session.

## Object browser item title quirk

Items in the object browser use double-space in the `title` attribute:
- `title="Metric:  Revenue"` (two spaces after colon)
- `title="Prompt:  My Prompt"` (two spaces after colon)

Always query with the double space: `document.querySelector('[title="Metric:  Revenue"]')`.

## Fixture limitations

Several scenarios commonly assumed to be authorable from BI Web Design Mode actually require Workstation or REST pre-creation.

> **See [`./report-fixture-limits.md`](./report-fixture-limits.md)** — authoring-limits table + zero-attribute hierarchy verification recipe.

## OOB non-ASCII fixtures in Tutorial

Tutorial ships German-named attributes and folders usable for i18n / non-ASCII display tests without authoring new fixtures.

> **See [`./tutorial-i18n-fixtures.md`](./tutorial-i18n-fixtures.md)** — fixture catalog, SQL caveat, detection recipe.

## MDX cube report editor — no object browser / no hierarchy tree

An **MDX cube** report opened in Design mode (`evt=4001&reportViewMode=1`) has **no ALL OBJECTS panel and no hierarchy tree**. The left rail exposes only the tabs `Report Objects: MDX Cube` · `Notes` · `Related Reports`, the report header reads **"Intelligent Cube Filter"** (not "Report Filter"), and the tree/list `changeFormat` toggle is absent. So the Data Explorer / attribute-element tree browse is suppressed for MDX/cube-sourced report editors — a required negative test for any tree-view feature.

```javascript
const tabs = [...document.querySelectorAll("span.mstrTabSetTab")].map(n => n.textContent.trim());
const isMdx = !tabs.includes("All Objects") && tabs.some(t => /MDX Cube/i.test(t));
const hasTreeToggle = !!document.getElementById("changeFormat"); // false for MDX reports
```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.

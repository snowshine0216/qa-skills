**Purpose:** Create a new report in BI Web Design Mode — add metrics/attributes/user-hierarchies to the grid, add a prompt to the report filter, save to a folder. Covers single-hierarchy, multi-hierarchy, and same-hierarchy multi-attribute paths; the force-save-as Save flow; and the fixture limits that force Workstation pre-creation.
**Related:** [./README.md](./README.md), [./prompt-authoring.md](./prompt-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md)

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

## Save report (Save As) — force-save-as flip

BI Web 2021 Design Mode has **no File menu**. The toolbar `Save` button (`id=tbSave`, `$obj id_mstr66`) is disabled while there are no unsaved changes, and the separate `Save As` button (`id=tbSaveAs`, sharing `cmdid='dSave'`) is hidden by the `visibleFeatures` predicate `!check-design-mode;is-viewable-report;…;force-save-as`.

To open the Save As dialog from Design Mode: flip the report bone's `force-save-as` feature to `true`, then fire the regular Save command.

```javascript
// 1. Force Save As mode on the report bone
microstrategy.bones.UniqueReportID.features['force-save-as'] = true;
// 2. Enable + fire the Save button (model.props.enabled is the source of truth;
//    the view-layer enabled may be stale).
const v = mstr.$obj('id_mstr66');
v.set('enabled', true);
v.fireCommands();
```

The Save As dialog then opens with the folder navigator. Fill the name and submit:

```bash
# 3. Fill the report name
playwright-cli fill '#saveAsReportName' 'MyReport'
# 4. Navigate to a folder via a visible folder link in the dialog
playwright-cli click "text=_strategy-test"
# 5. Submit via input[id=26003] — the type=submit OK button.
#    DO NOT click "#ok" — that targets a generic mstrMsgBox handler and does NOT submit the dialog.
playwright-cli click 'role=button[name="OK"]'
```

> **Why:** Firing Save without flipping `force-save-as` overwrites the underlying template (and can corrupt OOB templates). The Save dialog has two OK buttons that collide on text matching — only `id=26003` (type=submit) actually submits; `#ok` belongs to a generic message-box handler.

The ObjectBrowser dialog used for Save As follows the same pagination pattern as the dataset picker — see [./object-browser.md](./object-browser.md) § 50-item pagination.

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

## Fixture limitations — what BI Web Design Mode cannot author

Several scenarios commonly assumed to be authorable from BI Web actually require Workstation (or REST) pre-creation. Don't burn time hunting for a hidden affordance — recognize the limit and route the fixture creation elsewhere.

| Fixture | BI Web Design Mode | Pre-create via |
|---|---|---|
| New User Hierarchy (any attribute composition: empty, single, custom) | Read-only — no Create/New/Add on folder header, toolbar, or right-click of an existing hierarchy node (`oty=14`) | Workstation hierarchy editor |
| Locked-element-list attribute inside a user hierarchy | Lock state is invisible in DOM — every attribute row renders with identical `mstrIcon-lv-a mstrIcon-lv` class and `Browse Elements` title regardless of underlying state | Workstation hierarchy editor |
| Per-user read-only Access Control on a report (View-only, Read+Execute, no Modify) | Properties dialog (`OMD_display`) is strictly read-only — only a Cancel button, no Access Control tab, no Edit Permissions affordance. `Share ...` click is inert at the URL level. | Workstation or REST API |

### Detect zero-attribute user hierarchy (verify a pre-created fixture)

Even though BI Web cannot **author** an empty hierarchy, it can **verify** one — useful after a Workstation hand-off:

```bash
# 1. Switch the object browser to All Objects, navigate to Schema Objects > Hierarchies > Data Explorer
playwright-cli --raw eval "() => {
  const link = Array.from(document.querySelectorAll('#FolderObjectBrowser_display a'))
    .find(a => a.textContent.trim() === 'Data Explorer');
  link.click();
}"
# 2. Real-mouse left-double-click the hierarchy node (programmatic dblclick does NOT trigger)
playwright-cli mousemove <x> <y>
playwright-cli mousedown left; playwright-cli mouseup left
playwright-cli mousedown left; playwright-cli mouseup left
# 3. Wait ~3s, then read deb_DataExplorerStyleObjectBrowser to inspect the attribute list
playwright-cli --raw eval "() => document.querySelector('#deb_DataExplorerStyleObjectBrowser').innerText"
# A zero-attribute hierarchy shows ' 0 items found' under its name;
# non-empty hierarchies list each attribute on its own line.
```

> **Gotcha — stale Properties context menu.** The folder right-click menu (`folderAllModes_cmm1`) populates only on the **first** right-click. Subsequent right-clicks return an empty `cmm` container unless the prior node is removed:
> ```javascript
> document.querySelectorAll('[id^=folderAllModes_cmm]').forEach(n => n.remove());
> ```

## OOB non-ASCII attribute fixtures in Tutorial

Contrary to the common assumption that MicroStrategy Tutorial ships ASCII-only schema objects, the project includes **German-named** attributes and folders under `Schema Objects > Attributes`. Use these for i18n / non-ASCII display tests without authoring new fixtures.

| Object | Path | Notes |
|---|---|---|
| `SGB-Trägerschaft` (attribute, `oid=F1A7DE2A423CACC029D24BB0472C63A7`) | Schema Objects > Attributes > SGB-Träger | Renders in Report Filter labels and browse panel |
| `Unterbeschäftigung_AST` (metric) | Schema Objects > Metrics | German underscore-suffixed metric |
| Folders: `00_Zeit`, `01_Bank`, `Berichtsmonat`, `Datenherkunft`, `Hierarchien`, `Rechtskreis` | Schema Objects subtree | Useful for folder-rendering i18n checks |

**Caveat:** The underlying warehouse table for `SGB-Trägerschaft` (`public.vd_dwh_traegerschaft_sgb`) does NOT exist, so running the report produces a SQL error. The report **saves and displays metadata correctly** (so the browse panel / Report Filter labels render the non-ASCII characters) but cannot return rows. For element-list non-ASCII fixtures, additional schema-level inspection is needed.

```javascript
// Detection recipe: scan FolderObjectBrowser for non-ASCII names
const items = Array.from(document.querySelectorAll('a, span'))
  .filter(e => e.closest('[id*=Object]') || e.closest('[id*=Folder]'));
const nonAscii = [...new Set(
  items.map(e => e.textContent.trim())
       .filter(t => t.length > 0 && t.length < 60 && /[^\x00-\x7F]/.test(t))
)];
// Returns: ['SGB-Träger', 'SGB-Trägerschaft', 'Unterbeschäftigung_AST', 'Hierarchien', ...]
```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.

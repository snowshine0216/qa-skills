**Purpose:** Create a new report in BI Web Design Mode — add metrics/attributes to the grid, add a prompt to the report filter, save to a folder. Covers both UI flow and task-API approach.
**Related:** [./README.md](./README.md), [./prompt-authoring.md](./prompt-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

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

## Add objects from object browser (like metrics, attributes, prompts, filter etc) to grid — `captureDomEvent` approach (automation)

Direct `dispatchEvent` is blocked (`isTrusted=false`). Use the object browser widget's `captureDomEvent` to fire the context menu. See [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md) § Object browser context menu.

```javascript
// 1. Find the metric element in the object browser
const el = document.querySelector('[title="Metric:  Revenue"]');
el.scrollIntoView();

// 2. Find the widget that owns it
let browserWidget = null;
for (const k of Object.keys(mstrmojo.all)) {
  const w = mstrmojo.all[k];
  if (w && w.domNode && w.domNode.contains(el)) {
    browserWidget = w; break;
  }
}

// 3. Fire trusted contextmenu via the widget
if (browserWidget) {
  browserWidget.captureDomEvent('contextmenu', el, {
    type: 'contextmenu', target: el,
    clientX: el.getBoundingClientRect().left + 10,
    clientY: el.getBoundingClientRect().top + 5
  });
}
// Context menu appears → click "Add to Grid" (ref to be discovered per session)
```

> **Status:** `captureDomEvent` pattern is derived from mstrmojo-events.md theory — not yet live-verified for this specific element. If it works, capture the "Add to Grid" menu item ref.


## Prompt type limitation: value prompts vs attribute prompts

**Value prompts (`ty="pr"`) cannot be added to the report grid in Design Mode.** Right-clicking a value prompt span in the object browser leaves the context menu table (`FolderObjectBrowser_display_cmm1`) empty — no items appear.

- Only `ty="m"` (metrics) and **attribute-based prompts** (e.g. "Choose from a list of attributes") produce context menu items when right-clicked.
- To add an attribute prompt to the grid: navigate Public Objects → Prompts, find the attribute prompt, right-click its GUID span → "Add to Grid".
- Value prompts must be added via the Report Filter area — they cannot be grid-added from the object browser.

Confirmed: `FolderObjectBrowser_display_cmm1` innerHTML stays empty after right-clicking a `ty="pr"` element.

## Save report (Save As)

```bash
# Open Save As dialog: File > Save As
playwright-cli click "text=File"
playwright-cli click "text=Save As..."
```

In the Save As dialog:
1. Navigate to the report folder. From env.json: `Shared Reports > _strategy-test > report` (ID: `60723D5F6B43E7B183529B91268C29A9`).
2. Type the report name.
3. Click Save.

The ObjectBrowser dialog used for Save As follows the same pagination pattern as the dataset picker — see [./dashboard-authoring.md](./dashboard-authoring.md) § 50-item pagination.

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

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.

**Purpose:** Creating and configuring a Search Box selector widget (Element/Value Filter with Style = Search Box) in the Library dossier editor — inserting the widget, binding an attribute, and configuring Allow Multiple Selections / Allow Instant Search.
**Related:** [./filter-panel.md](./filter-panel.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md)

> **Selector vs Filter Panel** — a Search Box selector is a standalone filter *widget* placed on the dossier canvas (or inside a panel). It is not the same as the Filter Panel sidebar. The Filter Panel is a separate sidebar container. This file covers the widget itself. See [filter-panel.md](./filter-panel.md) to add a widget into the sidebar.

## Insert a Search Box selector on the canvas

A Search Box selector is an Element/Value Filter widget. Insert it from the filter toolbar:

```python
# Open the filter dropdown from the authoring toolbar
pc('eval', 'document.querySelector(\'[data-feature-id="authoring-toolbar-filter"]\').click()')
time.sleep(0.8)

# Click "Element / Value Filter" (the type that supports Search Box style)
pc('eval', 'document.querySelector(\'[data-feature-id="authoring-toolbar-filter-element-value"]\').click()')
time.sleep(1.5)
# Widget is now placed on the canvas showing "Drag objects here."
# The right panel switches to filter/selector properties
```

## Bind an attribute to the widget

The Style combobox stays disabled until an attribute is bound. All configuration options are locked until this step completes.

**Step 1 — Ensure a dataset is available:**

If the dossier has no dataset yet, add one first (see [dashboard-authoring.md](./dashboard-authoring.md) § Add dataset).

**Step 2 — Drag the attribute onto the widget:**

```python
snap = snapshot()
attr_ref = re.findall(r'generic "Subcategory" \[ref=(\w+)\]', snap)
drop_zone = re.findall(r'generic "Drag objects here\." \[ref=(\w+)\]', snap)
pc('drag', attr_ref[0], drop_zone[0])
time.sleep(1.5)
```

### Drag-and-drop via pixel coordinates (automation fallback)

If `playwright-cli drag` times out, use the `mousemove` + `mousedown` + staged `mousemove` + `mouseup` sequence at pixel coordinates. CDP mouse events are trusted and bypass the overlay check:

```python
src_pos = pc('--raw', 'eval', '() => { const el = Array.from(document.querySelectorAll("span.txt")).find(e => e.textContent.trim() === "Customer"); el.scrollIntoView({block:"center"}); const r = el.getBoundingClientRect(); return {x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2)}; }')
dst_pos = pc('--raw', 'eval', '() => { const el = document.querySelector(".mstrmojo-Label.dropMsg"); const r = el.getBoundingClientRect(); return {x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2)}; }')
pc('mousemove', str(src_pos['x']), str(src_pos['y']))
pc('mousedown')
pc('mousemove', str(src_pos['x']), str(src_pos['y'] - 8))  # trigger drag start
pc('mousemove', str(dst_pos['x']), str(dst_pos['y']))
pc('mouseup')
time.sleep(1.5)
```

Verify success: snapshot should show the attribute name instead of "Drag objects here." and `combobox "Style"` should be enabled (not `[disabled]`).

### Drag-and-drop failure protocol

If both `playwright-cli drag` and the pixel-coordinate sequence fail (widget still shows "Drag objects here." after 1–2 attempts each), **stop and ask the user to perform the drag manually**. Do not loop or attempt DataTransfer injection — the dossier editor requires a trusted browser drag event that the automation layer cannot reliably synthesise in all builds.

Prompt the user:

> "Drag-and-drop failed to bind the attribute to the Search Box selector widget. Please drag `<attribute name>` from the Datasets panel on the left onto the 'Drag objects here.' zone in the selector widget on the canvas, then confirm when done."

After the user confirms, take a new snapshot and verify the widget shows the attribute name (not "Drag objects here.") before continuing.

## Click "Select Target" to link the selector to a visualization

After the attribute is bound the selector widget shows a **"Select Target"** button (top-right of the widget). You must click it to link the selector to a specific visualization on the canvas — without this step the selector is unlinked and will not filter anything in view mode.

```python
# "Select Target" button uses the mstrmojo-Button-text class
pc('eval', 'Array.from(document.querySelectorAll(".mstrmojo-Button-text")).find(el => el.textContent.trim() === "Select Target").click()')
time.sleep(0.8)
# The visualization on the canvas should now highlight as the target — click it to confirm
snap2 = snapshot()
viz_ref = re.findall(r'generic "Visualization 1" \[ref=(\w+)\]', snap2)
if viz_ref:
    pc('click', viz_ref[0])
    time.sleep(0.5)
```

**Gotcha:** "Select Target" only appears after an attribute is successfully bound. If you see it before binding, the previous bind step may have silently failed — re-verify with a snapshot.

## Configure Style = Search Box

After binding, click the widget to ensure it is selected and the right panel shows Selector Options.

```python
snap = snapshot()
# Activate the Selector Options sub-tab (default when widget first selected)
sel_opts = re.findall(r'button "Selector Options" \[ref=(\w+)\]', snap)
if sel_opts:
    pc('click', sel_opts[0])
    time.sleep(0.5)

# Open the Style combobox
snap = snapshot()
style_ref = re.findall(r'combobox "Style" \[ref=(\w+)\]', snap)[0]
pc('click', style_ref)
time.sleep(0.6)

# Select "Search Box"
snap2 = snapshot()
sb_ref = re.findall(r'option "Search Box" \[ref=(\w+)\]', snap2)
if not sb_ref:
    sb_ref = re.findall(r'generic "Search Box" \[ref=(\w+)\]', snap2)
pc('click', sb_ref[0])
time.sleep(0.5)
```

**Known Style values** (available options depend on attribute type):

| Style | Notes |
|---|---|
| `Dropdown` | Default; shows a list dropdown |
| `Search Box` | Text input with suggestion list — target style for BCDA-8653 |
| `Slider` | Numeric range |
| `Date` | Date picker |
| `Checkbox` | Multi-select checkboxes |

**Gotcha:** Consolidation/Custom Group/NDE-derived attributes cannot use Search Box at all — the option is absent from the Style list.

## Allow Multiple Selections

Controls whether the user can pick more than one value. Default: checked (enabled).

```python
snap = snapshot()
multi_ref = re.findall(r'checkbox "Allow multiple selections" \[ref=(\w+)\]', snap)
# Only click to toggle if the current state differs from what the scenario requires.
# Read state: [checked] present in snapshot = enabled; absent = disabled.
```

To **enable** multiple selections (ensure checked):

```python
if multi_ref and '[checked]' not in snap[snap.find(multi_ref[0])-30:snap.find(multi_ref[0])+60]:
    pc('click', multi_ref[0])
    time.sleep(0.3)
```

## Allow Instant Search

Controls whether results filter as the user types (no OK/Cancel) or only after explicit submission (OK/Cancel buttons visible). Appears only when Style = Search Box. Default: checked (enabled).

```python
snap = snapshot()
instant_ref = re.findall(r'checkbox "Allow instant search" \[ref=(\w+)\]', snap)
# To disable (force OK/Cancel buttons): click only if currently checked
# To enable: click only if currently unchecked
```

**Gotcha:** Restricted-access (RA) attributes force this off — the checkbox is present but `[disabled]` in the snapshot. Do not click a disabled checkbox.

**Gotcha:** In some Library builds (confirmed 2026-05-03, tec-l-1183620), the "Allow instant search" checkbox does not appear at all in the Selector Options panel even when Style = Search Box. Multi-select mode with OK/Cancel buttons is the default — skip this step if the checkbox is absent from the snapshot. Do not treat its absence as a failure.

## Verify the widget is configured correctly

```python
snap = snapshot()
# Widget canvas area: shows attribute name (not "Drag objects here.")
# Right panel Style combobox: shows "Search Box"
# "Allow multiple selections" checkbox: state matches requirement
# "Allow instant search" checkbox: state matches requirement
```

In view mode the widget renders as a text search input (no dropdown arrow). With Instant Search disabled, OK and Cancel buttons appear below the search input.

## Overlay blockers

Multiple overlays intercept pointer events during dossier authoring. Dismiss them before clicking format panel elements:

```python
# Hide VIDND masks and footer (appear after drag-drop / property changes)
pc('eval', '() => { document.querySelectorAll(".mstrmojo-VIDND-mask, footer.report-footer").forEach(m => m.style.display="none"); }')

# Dismiss TypeError alert dialogs (appear when JS errors occur during style changes)
pc('eval', '() => { document.querySelectorAll(".mstrmojo-Editor-wrapper").forEach(x => x.remove()); }')
```

These are safe to run before any Format panel interaction — they do not affect dossier content.

## Resizing the filter widget container (narrow-container scenarios)

Dragging the `mstrmojo-VIDocLayoutViewer` horizontal splitter (ew-resize cursor, default x≈479) to the right changes `layoutXML.children[0].w` and persists across saves. However, in **view mode** the canvas uses `K53.fmts.width` (default ≈1394 px) and `sizeType=1` (Adaptive), so the filter expands to fill the viewport regardless of the editor-side splitter position.

To truly constrain view-mode width to ≈150 px, `K53.fmts.width` must be set via `getDimensionAndPositionAction`. Setting `FormattingSize.Width` to a pixel value (e.g. 1.5625 inches) currently causes the layout to expand back to full canvas width — treat narrow-container tests as verifying OK/Cancel button visibility in Adaptive mode rather than a fixed 150 px constraint.

```python
# Drag splitter right to narrow the editor canvas (persists in layoutXML only)
pc('mousemove', '482', '400')
pc('mousedown')
pc('mousemove', '700', '400')
pc('mousemove', '1000', '400')
pc('mousemove', '1241', '400')
pc('mouseup')
time.sleep(0.5)
# layoutXML.children[0].w is now ~150; view-mode width is still K53.fmts.width (≈1394px)
```

Confirmed 2026-05-03 (tec-l-1183620, BCDA-8653 object creation).

## Evidence

BCDA-8653 exploration session 2026-05-03 — confirmed toolbar feature-ids, drag-and-drop binding behaviour, Style combobox selector pattern, checkbox state verification approach, and canvas-narrowing splitter behaviour.

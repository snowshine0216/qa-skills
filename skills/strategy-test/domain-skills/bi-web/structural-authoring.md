**Purpose:** BI Web dashboard structural authoring — adding / renaming chapters (a.k.a. layouts) and pages, and inserting freeform overlays (text boxes, shapes) on top of visualizations.
**Related:** [./README.md](./README.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Where pages and chapters live

A new BI Web dashboard opens with **1 Chapter** containing **1 Page**. The chapter+page navigation lives in a `mstrmojo-VIPanelPortlet` whose `domNode.innerText` matches the pattern `Chapter <name>\nPage <name>`. Find it by scanning visible portlets:

```javascript
() => {
  const panels = Object.values(window.mstrmojo.all)
    .filter(w => w?.cssClass === 'mstrmojo-VIPanelPortlet' && w.domNode?.offsetHeight > 0);
  return panels.find(p => /Chapter|Layout/.test(p.domNode?.innerText || ''));
}
```

The portlet exposes one `.item.mnu` (titlebar menu trigger) and one `.item.unit` per page. The current page carries the `current-display` modifier on its `.item.unit`.

## Insert a page or a chapter

Click the portlet's `.item.mnu` to open the menu — it lists `Insert Page / Insert Chapter / Duplicate Chapter / Rename`. After the click, the newly-inserted page/chapter becomes the active one (canvas swaps to a fresh empty grid placeholder).

```javascript
// 1. Open the titlebar menu on the chapter+page portlet
() => {
  const panels = Object.values(window.mstrmojo.all)
    .filter(w => w?.cssClass === 'mstrmojo-VIPanelPortlet' && w.domNode?.offsetHeight > 0);
  const toc = panels.find(p => /Chapter|Layout/.test(p.domNode?.innerText || ''));
  const mnu = toc.domNode.querySelector('.item.mnu');
  let p = mnu; while (p && !p.id) p = p.parentElement;
  const w = window.mstrmojo.all[p.id];
  const r = mnu.getBoundingClientRect();
  w.captureDomEvent('click', mnu, { type: 'click', target: mnu, button: 0, clientX: r.left+5, clientY: r.top+5 });
}
```

```bash
# 2. Take a snapshot and click the menu item by its current ref (refs change every menu open):
playwright-cli snapshot 2>&1 | grep -nE 'Insert Page|Insert Chapter' | head -2
playwright-cli click "<ref>"
```

> **Portlet id changes after every insert.** Each insert recreates the chapter+page navigation portlet, giving it a fresh `mstrXXX` id. Re-find by scanning visible portlets — do NOT cache the portlet id across inserts. (Same lifecycle quirk as the dataset `VIUnitList` widget — see [./dashboard-authoring.md](./dashboard-authoring.md).)

## Rename a chapter or a page via EditableLabel

Chapter and page names are `mstrmojo-EditableLabel` widgets (`hasEditableText` class). They expose `set('isEditing', true)` to enter inline edit mode. The inner content is `contenteditable`; replace text with `document.execCommand('selectAll')` + `insertText`, then commit by setting `isEditing` back to `false`.

```javascript
() => {
  const panels = Object.values(window.mstrmojo.all)
    .filter(w => w?.cssClass === 'mstrmojo-VIPanelPortlet' && w.domNode?.offsetHeight > 0);
  // Target the portlet whose chapter name you want to change:
  const toc = panels.find(p => /Chapter 1/.test(p.domNode?.innerText || ''));
  const lblNode = toc.domNode.querySelector('.mstrmojo-EditableLabel');
  const lblWidget = window.mstrmojo.all[lblNode.id];
  lblWidget.set('isEditing', true);
  const inner = lblNode.querySelector('[contenteditable]') || lblNode;
  inner.focus();
  document.execCommand('selectAll', false, null);
  document.execCommand('insertText', false, 'Layout-A');
  lblWidget.set('isEditing', false);     // commits the change
  return lblNode.textContent;            // → 'Layout-A'
}
```

**Why `execCommand` and not `.value = …`:** the label is a contenteditable element, not an `<input>`. Setting `textContent` directly bypasses the widget's commit path and the rename is lost on the next render. `execCommand('insertText', …)` fires the same input events the user's keystrokes would, so the widget's data-binding picks up the change before `isEditing=false` triggers commit.

> **Plain dblclick does NOT enter edit mode.** `captureDomEvent('dblclick', lblNode, …)` on the label fires the event but `isEditing` stays `false`. The framework only enters edit mode through specific code paths inside the widget — drive it via the `set('isEditing', true)` API instead.

> **"Layouts" in test plans = Chapters.** The legacy MicroStrategy term **Layout** maps to the modern dashboard **Chapter**. `objects_to_create.json` files saying `layouts: ["Layout-A", "Layout-B"]` mean "two chapters, named Layout-A and Layout-B". Use Insert Chapter + the EditableLabel rename above.

## Insert a freeform overlay (text box or shape)

The canvas Insert toolbar exposes menubutton items `.item.mb.insertText` and `.item.mb.insertShapes`. Clicking the menubutton opens a submenu — for text, the options are `Text` / `Rich Text`. The resulting widget is a `mstrmojo-VITextBox` (or shape variant) that floats on the canvas — it does NOT push the visualization aside, so it natively overlays whatever it lands on.

```javascript
// 1. Open the Text submenu via the .item.mb.insertText menubutton
() => {
  const el = document.querySelector('.item.mb.insertText');
  let p = el; while (p && (!p.id || !window.mstrmojo.all[p.id])) p = p.parentElement;
  const w = window.mstrmojo.all[p.id];
  const r = el.getBoundingClientRect();
  w.captureDomEvent('click', el, { type: 'click', target: el, button: 0, clientX: r.left+5, clientY: r.top+5 });
}
```

```bash
# 2. Click 'Text' from the submenu (ref via fresh snapshot):
playwright-cli snapshot 2>&1 | grep -nE 'generic.*"Text"|generic.*"Rich Text"' | head -2
playwright-cli click "<ref>"

# 3. Verify the overlay exists alongside the grid:
playwright-cli --raw eval "() => ({
  viz: Object.values(window.mstrmojo.all).filter(w => w?.cssClass === 'mstrmojo-VIBox' && w.domNode?.offsetHeight > 0).map(b => b.id),
  text: Object.values(window.mstrmojo.all).filter(w => w?.cssClass?.includes('VITextBox') && w.domNode?.offsetHeight > 0).map(b => b.id)
})"
```

> **No raw pixel positioning required for overlay coexistence tests.** The default insert position drops the textbox at the top-left of the canvas, which already overlaps the grid. If the test plan requires a *specific* offset (e.g. PV_FreeformOverlayCombo says "Reposition the freeform overlay"), drive the move via the widget's bounding rect math — never hardcode pixels.

## Common across all three flows

- Mid-flow `OK` error dialogs appear when a structural action collides with a pending undo/redo step (e.g. inserting a chapter immediately after a failed bind). Dismiss via the OK button (`button "OK"` in a `mstrmojo-Dialog`) and re-attempt. State BEFORE the failed step is preserved.
- After every structural change, the toolbar masks (`.mstrmojo-VIDND-mask`) sometimes linger and block menu clicks — see [./dashboard-authoring.md](./dashboard-authoring.md) § "Save dialog — clear the VIDND mask first" for the clear snippet (works for any post-structural-action menu, not just Save).

**Purpose:** Library 26.07 default `Visualization 1` Grid placeholder — when it can be deleted, when it must be converted, and the kebab `Change Visualization` path that preserves data binding.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./insert-toolbar.md](./insert-toolbar.md), [./verification.md](./verification.md), [../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md)
## CORRECTED: on a Library dashboard modern grid whose page carries MULTIPLE column sets (or row sets), the column-header right-click menu exposes only basic sort (asc/desc/all/within) — mnu--xtab-sort-adv ('Advanced Sort ...') is suppressed on that page only. Advanced Sort IS present on ordinary single-set modern grids (see the next section and [./pages-and-chapters.md](./pages-and-chapters.md)). The probe below landed on such a page, so its 'absent on dashboards' reading was wrong. Pin the page in the URL and run a positive control before reporting absence.

```text
playwright-cli --raw eval '() => [...document.querySelectorAll("a[class*=mnu--]")].map(a=>({cls:a.className.toString(), text:a.innerText.trim(), visible:(r=>r.width>0&&r.height>0)(a.getBoundingClientRect())}))'
```

Evidence: an earlier run scenario-05, dashboard BCIN8337-Dashboard-ModernGridViz in /edit mode (modern ag-grid confirmed: .ag-root visible=1, .mstrmojo-Grid=0, .mstrmojo-GridGraph=0). Right-clicked a Profit1 metric column header: the a[class*=mnu--] inventory returned 13 anchors — mnu--xtab-sort-asc, -sort-desc, -sort-all ('Sort All Values (Default)'), -sort-within ('Sort Within'), -agg-by, -cal, -shortcut-mx, -create-dm, -show-total, -toggle-mxlabel, -rename, -remove, mnu--change-viz. Querying for /sort-adv/ and /within-attr/ INCLUDING hidden nodes returned []. The Category (row/attribute) header menu likewise has only -sort-asc/-sort-desc plus -create-da/-create-lnk/-create-grp/-drill/-threshold/-rename/-remove.
## Library dashboard modern-grid Advanced Sort opens as .mstrmojo-AdvancedSortEditorReact (a React modal invisible to [class*=Dialog]/[id^=mojo] probes); its Columns tab 'Sort by' lists only the attribute forms + metrics actually bound to the column axis, so a metric absent from the dataset can never be sorted there.

```text
# open: right-click metric column header -> menu item .mnu--xtab-sort-adv ('Advanced Sort ...')
# the modal does NOT match [class*=Dialog] or [id^=mojo]; probe by its own class:
document.querySelector('.mstrmojo-AdvancedSortEditorReact')
# axis tabs (Rows | Columns):
[...document.querySelectorAll('.mstrmojo-AdvancedSortEditorReact [role=tab]')].map(t=>({txt:t.textContent.trim(), sel:t.getAttribute('aria-selected')}))
# enumerate what the axis can sort by: click the 'Sort by' combobox, then
[...document.querySelectorAll('[role=option]')].map(e=>e.textContent.trim())
# close WITHOUT mutating a shared dashboard: click button 'Cancel' (Escape does not close mstrmojo menus)
```

Evidence: an earlier run scenario-09 on dashboard BCIN8337-Dashboard-ModernGridViz, page AttributeOnTopOfMetric (K53--K46/edit). Right-clicking a metric column header opened .mstrmojo-xtab-menu listing 'Advanced Sort ...' (item class 'mnu--xtab-sort-adv'). Clicking it opened a modal that is NOT matched by any [class*=Dialog] / [id^=mojo] probe — those returned []. The modal is .mstrmojo-Editor.mstrmojo-AdvancedSortEditorReact.modal. Its tablist exposes tab 'Rows' [selected] and tab 'Columns'; clicking Columns flips aria-selected to true. The Columns-tab 'Sort by' combobox enumerated exactly: Region (ID), Region (DESC), Cost2 — i.e. only the axis attribute forms plus the metric actually on the column axis.
## Every newly-created page seeds one empty Grid placeholder

Every new page (whether responsive or free-form, whether created via the Create flow, `Add Page`, or `Add Chapter`) is seeded with exactly **one** empty `Visualization 1` Grid placeholder by the framework. The placeholder persists in the saved dashboard and is restored on reopen.

The placeholder IS a real `.mstrmojo-VIBox` and counts in any `.mstrmojo-VIBox` query — but it carries a `.ghost-vis-desc` child with text `Drag 1 or more attributes and 1 metric` until a binding lands on its shelves. Verification scripts should distinguish bound from empty:

```bash
playwright-cli --raw eval '() => {
  const visible = Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0);
  return {
    empty: visible.filter(v => v.querySelector(".ghost-vis-desc")?.offsetHeight > 0).length,
    bound: visible.filter(v => !v.querySelector(".ghost-vis-desc")).length
  };
}'
```

## Deletion is GATED on the page having ≥ 1 other widget

Attempting to delete the default Grid via Visualization Options → Delete when it is the only widget on the page **silently fails**: no error dialog, no confirmation, `.mstrmojo-VIBox` count stays at 1. The framework enforces "at least one widget per page" as a hard constraint at the deletion step.

**Workaround for "no viz on page" specs:** insert the required non-viz widget(s) first, **then** delete the auto-inserted default Grid. After deletion the framework does NOT re-create a default Grid as long as the page has ≥ 1 widget of any type.

```bash
# Order: insert other widget(s) -> then delete default Visualization 1
playwright-cli --raw eval '() => {
  const vibox = document.querySelector(".mstrmojo-VIBox");
  const r = vibox.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + r.width/2, clientY: r.y + 100, view: window };
  ["mousedown","mouseup","click"].forEach(t => vibox.dispatchEvent(new MouseEvent(t, opts)));
}'
playwright-cli --raw eval '() => document.querySelector("[aria-label=\"Visualization Options\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Delete").click()'
```

## In-place conversion via kebab `Change Visualization…` preserves data binding

When the default-grid-plus-toolbar-insert pattern overshoots and you end up with one too many widgets, "convert the default Grid in place" is faster than "delete default Grid (gated) + insert new viz + re-bind shelves":

1. Select the source viz.
2. Click `[aria-label="Visualization Options"]` (the kebab).
3. Click `Change Visualization...` (first item in the kebab inventory).
4. Viz gallery opens (same as toolbar `Insert > Visualization`). Hover the category (e.g. `.category.Bar`) and click the desired subtype (e.g. `.mstrmojo-VIGallery .item.ic-VerticalBarChart`).
5. The viz is converted in-place. **The DOM ID changes** (e.g. `mstr586` → `mstr1291`); any prior selectors keying on the old ID will go stale. Always re-query `.mstrmojo-VIBox` after a kebab Change Visualization.

```bash
# Convert default Grid V1 to Bar Chart, preserving Cat x Rev binding
playwright-cli --raw eval '() => {
  const v = document.getElementById("<gridId>");
  const r = v.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + 50, clientY: r.y + 100, view: window };
  ["mousedown","mouseup","click"].forEach(t => v.dispatchEvent(new MouseEvent(t, opts)));
  v.querySelector("[aria-label=\"Visualization Options\"]").click();
}'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim().startsWith("Change Visualization")).click()'
sleep 2
# Hover Bar category, click subtype
playwright-cli --raw eval '() => {
  const cat = document.querySelector(".category.Bar");
  const r = cat.getBoundingClientRect();
  cat.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: r.x+r.width/2, clientY: r.y+r.height/2 }));
  cat.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true, clientX: r.x+r.width/2, clientY: r.y+r.height/2 }));
}'
sleep 2
playwright-cli --raw eval '() => document.querySelector(".mstrmojo-VIGallery .item.ic-VerticalBarChart").click()'
sleep 3
# Re-query because the DOM ID changed
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VIBox")).map(v => v.id)'
```

**Why this matters:** the data-preservation is the key win — the kebab path keeps the Category × Revenue binding across the conversion, so any test that wants `<dataset> rendered as Bar Chart` can use the default Grid → bind data → Change Visualization shortcut instead of the 3-step explicit-insert flow.

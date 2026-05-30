**Purpose:** Library 26.07 default `Visualization 1` Grid placeholder — when it can be deleted, when it must be converted, and the kebab `Change Visualization` path that preserves data binding.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./insert-toolbar.md](./insert-toolbar.md), [./verification.md](./verification.md), [../_shared/visualization-catalog.md](../../_shared/visualization-catalog.md)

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

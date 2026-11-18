**Purpose:** Driving grids and graphs used as selectors in a Library **document** (RSD) consumption view — the click target that actually fires the selector, the image-map graph bars, and the request oracle that tells a fired selector from a highlight-only click.
**Related:** [./README.md](./README.md), [./consumption-view.md](./consumption-view.md), [./document-authoring.md](./document-authoring.md), [./selector-catalog.md](./selector-catalog.md), [./selector-catalog/relocation.md](./selector-catalog/relocation.md), [./subscriptions/snapshot-and-create.md](./subscriptions/snapshot-and-create.md)

## A document grid-as-selector fires only when the click lands on the cell's text `<span>`, not on the `td`

mojo `XtabBase.onclick` sends a click whose target is inside a `span` to `defaultAction` (selector → `DocController.onGridSelector` → `taskProc` `mojoRWManipulation`). Any other target in the `td` goes to `doSelection`, which only highlights a copy selection and sends no request. `playwright-cli click td…` hits the centre of the cell, usually blank space right of the text, so it looks exactly like a broken selector: no request, targets unchanged. Reopening the document restores the last selector state, so record the starting selection before asserting a change.

```bash
# tag the text span inside the wanted cell (<GRIDKEY> = the grid's K-key, e.g. K44)
playwright-cli --raw eval '() => { const c=[...document.querySelectorAll("td.r-c3_<GRIDKEY>")].find(td=>td.innerText.trim()==="Books" && td.offsetParent); c.querySelector("span").setAttribute("data-qa-t","1"); return 1 }'
playwright-cli network --clear
playwright-cli click '[data-qa-t="1"]'          # the span, not the td
playwright-cli network --request-body --filter taskProc | grep -o "taskId=[A-Za-z]*" | sort | uniq -c
# fired     => 1 taskId=mojoRWManipulation (+ one getRWGraphImage per graph target); the selected cell gains class sc_<GRIDKEY>
# not fired => no taskProc request; only a highlight
```

## A document graph-as-selector is an `<img>` with an image `<map>`: compute the bar centre from the area coords and press the real mouse

Each bar is an `<area shape=rect coords=… ttl="Series: …<br/>Category: Books<br/>Value: 110">`. `playwright-cli click` on an `<area>` times out because areas have no box. Add the area's coords to the image's rect and use the mouse verbs (`mousemove x y`, `mousedown`, `mouseup`; there is no `mouse move`). Under zsh, split the coordinate string with `${=XY}`. Confirm with the same `taskProc` oracle as the grid.

```bash
XY=$(playwright-cli --raw eval "() => { const a=[...document.querySelectorAll('[id*=k<GRIDKEY>] area')].find(a=>(a.getAttribute('ttl')||'').includes('Category: Books<')); const img=document.querySelector('img[usemap=\"#'+a.closest('map').name+'\"]'); const r=img.getBoundingClientRect(); const c=a.getAttribute('coords').split(',').map(Number); return Math.round(r.left+(c[0]+c[2])/2)+' '+Math.round(r.top+(c[1]+c[3])/2) }" | tr -d '"')
playwright-cli mousemove ${=XY}; playwright-cli mousedown; playwright-cli mouseup
```

## In a document snapshot, grid and graph selectors only move the highlight

Opened as a snapshot (see [./subscriptions/snapshot-and-create.md](./subscriptions/snapshot-and-create.md)), a click on a dataset-target grid or graph selector moves the highlight but sends no `mojoRWManipulation`, and the targets stay unchanged. Do not report that as a selector defect without comparing against the live document.

Evidence: BCED-8036 / BCVE-11686 fix confirmation, u6btx, container 11.6.1200.0104, 2026-11-18 (document 9.19 GridGraph, grid and graph K44; graph rendered by `getRWGraphImage` with an image map).

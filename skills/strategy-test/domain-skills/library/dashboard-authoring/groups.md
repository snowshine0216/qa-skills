**Purpose:** Library 26.07 — multi-select, Group operation, group-as-unit gestures, per-widget membership checks, and the two product gates (responsive-layout, nested groups) that bound what can be authored.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./layout-modes.md](./layout-modes.md), [./panel-stack.md](./panel-stack.md), [./verification.md](./verification.md), [../../../interaction-skills/mstrmojo-events.md](../../../interaction-skills/mstrmojo-events.md)

> **Pre-requisite:** Group operations require the page (or child panel) to be in free-form layout — see [`./layout-modes.md`](./layout-modes.md) § "Responsive (Automatic) layout does NOT support grouping".

## Multi-select via dispatched native event

`playwright-cli click <ref> --modifiers Control` is swallowed by the mstrmojo `captureDomEvent` interceptor even though the flag is accepted by the CLI. The only reliable Ctrl+click is a dispatched native `MouseEvent` with `ctrlKey: true` on `mousedown` + `mouseup` + `click`:

```bash
playwright-cli --raw eval '() => {
  const target = document.querySelectorAll(".mstrmojo-VIBox")[1];   // viz 2
  const opts = { bubbles: true, cancelable: true, ctrlKey: true, button: 0 };
  ["mousedown","mouseup","click"].forEach(t => target.dispatchEvent(new MouseEvent(t, opts)));
}'

# Verify: every selected widget carries class "selected"
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VIBox")).map(e => ({ id: e.id, sel: e.classList.contains("selected") }))'
```

The dispatched-event path is the same technique documented in [`../../../interaction-skills/mstrmojo-events.md`](../../../interaction-skills/mstrmojo-events.md) — apply it to multi-select AND context-menu opens (below).

## Open the context menu via dispatched `contextmenu`

```bash
playwright-cli --raw eval '() => {
  const target = document.querySelectorAll(".mstrmojo-VIBox")[0];
  const r = target.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 2, buttons: 2,
                 clientX: r.x + r.width/2, clientY: r.y + 100 };
  ["mousedown","mouseup","contextmenu"].forEach(t => target.dispatchEvent(new MouseEvent(t, opts)));
}'
```

### Context-menu inventory in free-form mode (2+ selected)

```
Align Left | Align Center | Align Right | --- |
Align Top | Align Middle | Align Bottom | --- |
Distribute Horizontally | Distribute Vertically | --- |
Group | --- |
Paste Formatting | --- |
Copy to
```

Menu items have class `item mstrmojo-ui-Menu-item`. Match by `textContent.trim() === "Group"`. Group is a **top-level item**, NOT under any submenu.

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Group").click()'
```

## Cross-page DOM contamination — scope EVERY query to the visible canvas

The dashboard SPA keeps **prior pages' widgets mounted**. `querySelectorAll(type).find(...)` returns the OLDEST page's widget (first in DOM), and `offsetHeight>0` **alone** is unreliable at query time. Symptom: multi-select grabs another page's already-grouped widgets → too few selected → `Group` never appears. A `data-qa` value reused across pages compounds this — `querySelector("[data-qa=X]")` returns the wrong page's element.

Fixes (apply on **every** multi-page build):

- Scope each widget query to **visible + inside the canvas viewport**, e.g. `e.offsetHeight>0 && r.width>10 && r.x>340 && r.x<1520 && r.y>=70 && r.y<1060` (for in-panel, also require `e.closest(".mstrmojo-DocPanelStack")`).
- **Clear stale tags at each page-build start:** `document.querySelectorAll("[data-qa]").forEach(e=>e.removeAttribute("data-qa"))`.
- For a panel insert-context, **re-find the in-panel grid fresh on every insert** — the tag is lost on panel re-render.

## User groups are NESTED `.mstrmojo-GroupContainer` elements

Library 26.07 implements a user group as a `.mstrmojo-GroupContainer` whose **parent is itself** a `.mstrmojo-GroupContainer` (the framework wrapper). The class `.mstrmojo-VIGroup` returns 0 even when a user group is present — it is a BI Web-era class that no longer surfaces.

```bash
# Canonical user-group count + per-group summary
playwright-cli --raw eval '() => {
  const userGroups = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .filter(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return {
    userGroupCount: userGroups.length,
    perGroupSummary: userGroups.map(g => ({
      insidePanelStack: !!g.closest(".mstrmojo-DocPanelStack"),
      vibCount:        g.querySelectorAll(".mstrmojo-VIBox").length,
      filterBoxes:     g.querySelectorAll(".mstrmojo-FilterBox").length,
      textBoxes:       g.querySelectorAll(".mstrmojo-VITextBox").length
    }))
  };
}'
```

The LAYERS panel renders the group as `Group` (folder icon) with child rows labeled by each member's bound source (e.g. `Category`, `Text 1`).

## Heterogeneous groups — count by member type, not just VIBox

A group with one `.mstrmojo-FilterBox` + one `.mstrmojo-VITextBox` (no viz at all) produces the same nested-GroupContainer shape. `querySelectorAll(".mstrmojo-VIBox").length` returns 0 in that case — which is correct, but counting VIBoxes alone misclassifies heterogeneous groups as "empty". Sum all member types or check `.mstrmojo-GroupContainer` presence directly.

### End-to-end recipe — multi-member heterogeneous group (verified reload-persistent)

Verified for a Grid + E/V Filter + Image + Text + HTML group, both page-level and inside a free-form panel:

1. Build/position all members in free-form (page or child panel).
2. Multi-select: dispatch a **plain** native `MouseEvent` (mousedown/mouseup/click) on the first member, then a **ctrl** `MouseEvent` (`ctrlKey:true`) on each remaining member; confirm each carries class `selected` after every step (see § "Multi-select via dispatched native event").
3. Dispatch `contextmenu` on the anchor member → click the top-level `Group` `.mstrmojo-ui-Menu-item`. (`Group` exists **only** in free-form; absent in auto/responsive mode.)
4. Verify nested-`.mstrmojo-GroupContainer` count + the group's `insidePanelStack` flag + per-type member counts.

LAYERS renders it `Group ▸ {HTML Container N, Text N, Image N, Visualization 1, <selector-source-attr>}`. For copying/moving the **formed** group, drive the group's own menu — see § "Whole-group Copy / Duplicate / Move (26.07)".

```bash
playwright-cli --raw eval '() => { const ugs=Array.from(document.querySelectorAll(".mstrmojo-GroupContainer")).filter(g=>g.parentElement&&g.parentElement.classList.contains("mstrmojo-GroupContainer")); return ugs.map(g=>({inPanel:!!g.closest(".mstrmojo-DocPanelStack"), vib:g.querySelectorAll(".mstrmojo-VIBox").length, filters:g.querySelectorAll(".mstrmojo-FilterBox").length, texts:g.querySelectorAll(".mstrmojo-VITextBox:not(.mstrmojo-ButtonBox)").length, htmls:g.querySelectorAll(".mstrmojo-HtmlBox").length, images:g.querySelectorAll(".mstrmojo-ImageBox").length})); }'
```

> **Selector tag-loss before grouping.** After target-binding a selector (clicking **Apply**), its `.mstrmojo-FilterBox` re-renders with a new DOM id, dropping any `data-qa` tag set earlier. A subsequent multi-select-by-tag silently MISSES the selector → group forms with N-1 members (e.g. `filters:0`). **Re-find the in-container `.mstrmojo-FilterBox` fresh** immediately before multi-select. If already mis-grouped: edge-click the group → `contextmenu` → `Ungroup`, re-tag all members fresh, regroup.

## Per-widget membership — use DOM `contains()`

Most fixtures need to distinguish "viz A in group, viz B out of group". Counting members inside the group's subtree is insufficient — the precise per-widget check is `userGroup.contains(...)`:

```bash
playwright-cli --raw eval '() => {
  const userGroup = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .find(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return {
    vizAinGroup:    !!userGroup?.contains(document.getElementById("<vizA-id>")),
    vizBinGroup:    !!userGroup?.contains(document.getElementById("<vizB-id>")),
    filterInGroup:  !!userGroup?.contains(document.querySelector(".mstrmojo-FilterBox")),
    textInGroup:    !!userGroup?.contains(document.querySelector(".mstrmojo-VITextBox"))
  };
}'
```

This is more reliable than walking SplitterHost children (intermediate layout containers vary by widget size).

## Select a group AS A UNIT — edge-click

In free-form mode the visible group boundary is rendered as `.edge.v` / `.edge` elements at the group's bounding-rect perimeter. **Clicking the boundary line** (a few pixels wide, at `x ≈ groupRect.x` or `x ≈ groupRect.x + width - 1`) selects the group container — its DOM gains class `selected`, AND every descendant `.mstrmojo-VIBox` also gains `selected`. Right-click on the boundary opens a **group-level** context menu (26.07):

```
Ungroup | Duplicate | Copy to | [Move to] | Bring to Front | Bring Forward | Send to Back | Send Backward
```

> **Updated for 26.07 (BCED-4819):** the group edge-click menu now carries `Duplicate` + `Copy to` in **all** group configs (page-level and panel-in-stack, with or without an in-group selector). `Move to` appears only in some configs — see § "Whole-group Copy / Duplicate / Move (26.07)" below. The earlier "Ungroup + z-order only" inventory is stale.

> The LAYERS-panel `Group` row also selects the children, but does NOT mark the group container DOM element with `selected`. **Edge-click is the canonical "group selected as unit" gesture.**

```bash
playwright-cli --raw eval '() => {
  const ug = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .find(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  const r = ug.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y + r.height/2) };  // left vertical edge
}'
# Then pixel-mouse: mousemove $x $y; mousedown; mouseup
```

## Product gap — nested user groups are NOT supported in 26.07

The Group menuitem is gated by **"all selected items must be ungrouped"**. When any selected member is already in a user group, `Group` is **removed from the context menu** (other items still appear). Verified for all combinations:

| Selection pattern | `Group` available? |
|---|---|
| Inner group container (edge-click) + standalone vizes | No |
| Inner group's children (via LAYERS) + standalone vizes | No |
| 2 children of an existing flat group (attempt to sub-group) | No |
| LAYERS-panel drag of a standalone row onto an existing Group row | Updates visual order only; mstrmojo group model unchanged |

The group-level edge-click context menu also does **not** contain a Group / Subgroup / Nest option.

**Implication for fixture planning:** any "outer group whose members include an inner group" fixture is **impossible** in Library 26.07 via UI. The closest deliverable is a single flat group containing all members; otherwise re-scope or file a BCED defect.

## Whole-group Copy / Duplicate / Move (26.07 — supersedes the old "no Move to" gap)

A formed free-form user group exposes group-level operations on its **own** context menu — driving this menu is the canonical "Copy Group" / "Move Group" path; do **not** re-multi-select the members or use the pre-group `Copy to`.

### Reaching the true group menu

The group's own menu is what you want; two surfaces resolve to it depending on config:

- **Edge-click + dispatched `contextmenu`** on the group boundary (`.mstrmojo-GroupContainer` whose parent is also a `.mstrmojo-GroupContainer`) opens it in most configs.
- **For a page-level no-selector group**, a real OS right-click / dispatched `contextmenu` on the group **bubbles to the underlying member** (resolving to the member's `Format`-only menu); the true group menu is instead the **group container's top-right `[aria-label="More"]` kebab**. The LAYERS `Group` row has no context menu.

```bash
# Edge-click contextmenu (most configs):
playwright-cli --raw eval '() => { const ug=[...document.querySelectorAll(".mstrmojo-GroupContainer")].filter(g=>g.parentElement?.classList?.contains("mstrmojo-GroupContainer")).find(g=>g.offsetHeight>0); const r=ug.getBoundingClientRect(); ["mousedown","mouseup","contextmenu"].forEach(t=>ug.dispatchEvent(new MouseEvent(t,{bubbles:true,button:2,buttons:2,clientX:r.x+1,clientY:r.y+r.height/2}))); }'
# Page-level no-selector group: open the group's top-right "More" kebab instead, then pixel-click it.
```

`Copy to` and `Move to` are `.item.pop` flyouts — **hover** the parent (mousemove to its center) to expand the submenu, then click the destination.

### Copy Group — works in ALL configs

`Copy to` is present on the group menu in every config (page-level + panel-in-stack, with or without an in-group selector). Destinations match a page-level selector's (pages + `New Page` + chapters + `New Chapter`) at page level, and `New Panel` for a panel-in-stack group. Copy Group is a **true deep copy**:

- **All member types** land — Grid, HTML, Text, Image, and the E/V-filter/selector — each with **fresh `mstrNNNN` ids**.
- The **in-group selector remaps to the co-copied grid inside the new group** (not the original) — verified behaviorally: clicking the copied selector changes the COPIED grid only; the original group's grid is untouched (independent binding).
- **Per-member formatting is preserved** (text colour, grid border, etc.) on both the original and the copy. Note value-node colour commits on `.vi-doc-tf-value-text`, not the EditableLabel wrapper.

### Move Group — present only for NO-SELECTOR groups (the asymmetry)

`Move to` surfacing is **inconsistent** in 26.07:

| Group config | `Move to` available? | Path |
|---|---|---|
| No-selector, page-level, free-form | **Yes** | group container's top-right `[aria-label="More"]` kebab → `Move to` (sibling pages + `New Page` + chapters) |
| No-selector, panel-in-stack, free-form | **Yes** | edge-menu `Move to ▸ New Panel` (relocates the whole group to a fresh panel) |
| **With-selector**, page-level, free-form | **No** | edge menu = `Ungroup \| Duplicate \| Copy to \| z-order` — no `Move to` on any surface |
| **With-selector**, panel-in-stack, free-form | **No** | group-as-unit menu and in-group member menus both lack `Move to` |

Where present, `Move to` is a **true move** (source page/panel is emptied; the destination receives the group with all members intact and **format-preserved** — members re-render with new ids). Where absent (with-selector configs), mark a Move-Group scenario **BLOCKED** (product gap) — the only relocate paths are `Copy to` / `Duplicate` (which copy, not move) or Ungroup → move members individually → regroup.

> **For a panel-in-stack group, the panel-header `More` button is NOT the group menu** — it is the panel's. Drive the group's own edge menu / `[aria-label="More"]` kebab.

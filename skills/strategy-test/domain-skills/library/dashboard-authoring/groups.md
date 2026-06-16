**Purpose:** Library 26.07 — multi-select, Group operation, group-as-unit gestures, per-widget membership checks, whole-group Copy/Duplicate/Move, and the two product gates (responsive-layout, nested groups) that bound what can be authored.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./layout-modes.md](./layout-modes.md), [./panel-stack.md](./panel-stack.md), [./verification.md](./verification.md), [../../../interaction-skills/mstrmojo-events.md](../../../interaction-skills/mstrmojo-events.md)

> **Pre-requisite:** Group operations require the page (or child panel) to be in free-form layout — see [`./layout-modes.md`](./layout-modes.md) § "Responsive (Automatic) layout does NOT support grouping".

## Multi-select via dispatched native event

`playwright-cli click <ref> --modifiers Control` is swallowed by the mstrmojo `captureDomEvent` interceptor. The only reliable Ctrl+click is a dispatched native `MouseEvent` with `ctrlKey:true` on `mousedown` + `mouseup` + `click`:

```bash
playwright-cli --raw eval '() => {
  const target = document.querySelectorAll(".mstrmojo-VIBox")[1];   // viz 2
  const opts = { bubbles: true, cancelable: true, ctrlKey: true, button: 0 };
  ["mousedown","mouseup","click"].forEach(t => target.dispatchEvent(new MouseEvent(t, opts)));
}'
# Verify: every selected widget carries class "selected"
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VIBox")).map(e => ({ id: e.id, sel: e.classList.contains("selected") }))'
```

Same dispatched-event technique as [`../../../interaction-skills/mstrmojo-events.md`](../../../interaction-skills/mstrmojo-events.md) — applies to multi-select AND context-menu opens.

## Open the context menu via dispatched `contextmenu`

```bash
playwright-cli --raw eval '() => {
  const target = document.querySelectorAll(".mstrmojo-VIBox")[0];
  const r = target.getBoundingClientRect();
  const opts = { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: r.x + r.width/2, clientY: r.y + 100 };
  ["mousedown","mouseup","contextmenu"].forEach(t => target.dispatchEvent(new MouseEvent(t, opts)));
}'
```

Free-form menu (2+ selected): `Align Left/Center/Right · Align Top/Middle/Bottom · Distribute H/V · Group · Paste Formatting · Copy to`. Items have class `item mstrmojo-ui-Menu-item`; `Group` is a **top-level item** (not under a submenu). Match by `textContent.trim() === "Group"`:

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Group").click()'
```

## Cross-page DOM contamination — scope EVERY query to the visible canvas

The SPA keeps prior pages' widgets mounted; `querySelectorAll(type).find(...)` returns the OLDEST page's widget and `offsetHeight>0` alone is unreliable. Symptom: multi-select grabs another page's already-grouped widgets → too few selected → `Group` never appears.

- Scope each query to **visible + inside the canvas viewport**: `e.offsetHeight>0 && r.width>10 && r.x>340 && r.x<1520 && r.y>=70 && r.y<1060` (for in-panel, also require `e.closest(".mstrmojo-DocPanelStack")`).
- **Clear stale tags at each page-build start:** `document.querySelectorAll("[data-qa]").forEach(e=>e.removeAttribute("data-qa"))`.
- For a panel insert-context, **re-find the in-panel grid fresh on every insert** — the tag is lost on panel re-render.

## User groups are NESTED `.mstrmojo-GroupContainer` elements

A user group is a `.mstrmojo-GroupContainer` whose **parent is itself** a `.mstrmojo-GroupContainer`. `.mstrmojo-VIGroup` returns 0 (BI Web-era class, gone).

```bash
# Canonical user-group count + per-group summary
playwright-cli --raw eval '() => {
  const userGroups = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .filter(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return { userGroupCount: userGroups.length, perGroupSummary: userGroups.map(g => ({
    insidePanelStack: !!g.closest(".mstrmojo-DocPanelStack"),
    vibCount: g.querySelectorAll(".mstrmojo-VIBox").length,
    filterBoxes: g.querySelectorAll(".mstrmojo-FilterBox").length,
    textBoxes: g.querySelectorAll(".mstrmojo-VITextBox").length })) };
}'
```

LAYERS renders the group as `Group` (folder icon) with child rows labeled by each member's bound source.

## Heterogeneous groups — count by member type, not just VIBox

A group of one `.mstrmojo-FilterBox` + one `.mstrmojo-VITextBox` (no viz) has the same nested shape; counting VIBoxes alone misclassifies it as "empty". Sum all member types or check `.mstrmojo-GroupContainer` presence.

**End-to-end recipe** (verified reload-persistent for Grid + E/V Filter + Image + Text + HTML, page-level and in a free-form panel):

1. Build/position all members in free-form (page or child panel).
2. Multi-select: plain `MouseEvent` on the first member, then `ctrlKey:true` `MouseEvent` on each remaining member; confirm each carries `selected` after every step.
3. Dispatch `contextmenu` on the anchor → click the top-level `Group` item. (`Group` exists only in free-form.)
4. Verify nested-`.mstrmojo-GroupContainer` count + `insidePanelStack` + per-type member counts.

```bash
playwright-cli --raw eval '() => { const ugs=Array.from(document.querySelectorAll(".mstrmojo-GroupContainer")).filter(g=>g.parentElement&&g.parentElement.classList.contains("mstrmojo-GroupContainer")); return ugs.map(g=>({inPanel:!!g.closest(".mstrmojo-DocPanelStack"), vib:g.querySelectorAll(".mstrmojo-VIBox").length, filters:g.querySelectorAll(".mstrmojo-FilterBox").length, texts:g.querySelectorAll(".mstrmojo-VITextBox:not(.mstrmojo-ButtonBox)").length, htmls:g.querySelectorAll(".mstrmojo-HtmlBox").length, images:g.querySelectorAll(".mstrmojo-ImageBox").length})); }'
```

> **Selector tag-loss before grouping.** After target-binding a selector (clicking **Apply**) its `.mstrmojo-FilterBox` re-renders with a new id, dropping any earlier `data-qa`. A subsequent multi-select-by-tag silently MISSES it → group forms with N-1 members. **Re-find the in-container `.mstrmojo-FilterBox` fresh** immediately before multi-select; if mis-grouped, edge-click → `contextmenu` → `Ungroup`, re-tag, regroup.

## Per-widget membership — use DOM `contains()`

```bash
playwright-cli --raw eval '() => {
  const userGroup = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .find(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return { vizAinGroup: !!userGroup?.contains(document.getElementById("<vizA-id>")),
           vizBinGroup: !!userGroup?.contains(document.getElementById("<vizB-id>")),
           filterInGroup: !!userGroup?.contains(document.querySelector(".mstrmojo-FilterBox")),
           textInGroup: !!userGroup?.contains(document.querySelector(".mstrmojo-VITextBox")) };
}'
```

More reliable than walking SplitterHost children (intermediate layout containers vary by widget size).

## Select a group AS A UNIT — edge-click

The visible group boundary renders as `.edge.v` / `.edge` at the bounding-rect perimeter. **Clicking the boundary** (a few px wide, at `x ≈ groupRect.x` or `x ≈ groupRect.x + width - 1`) selects the group container (DOM gains `selected`, as do all descendant `.mstrmojo-VIBox`). Right-click the boundary opens the **group-level** menu: `Ungroup · Duplicate · Copy to · [Move to] · Bring to Front · Bring Forward · Send to Back · Send Backward`.

```bash
playwright-cli --raw eval '() => {
  const ug = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer")).find(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  const r = ug.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y + r.height/2) };  // left vertical edge
}'
# Then pixel-mouse: mousemove $x $y; mousedown; mouseup
```

> The LAYERS `Group` row selects the children but does NOT mark the container with `selected`. **Edge-click is the canonical "group selected as unit" gesture.**

## Product gap — nested user groups are NOT supported in 26.07

`Group` is gated by **"all selected items must be ungrouped"**. If any selected member is already in a user group, `Group` is removed from the menu (other items stay). Verified for: inner-group-container + standalone; inner-group children (LAYERS) + standalone; 2 children of an existing flat group; LAYERS drag of a row onto a Group row (updates visual order only, model unchanged). The group-level edge menu has no Group/Subgroup/Nest option.

**Implication:** any "outer group whose members include an inner group" fixture is impossible in 26.07 via UI. Closest deliverable is one flat group; otherwise re-scope or file a BCED defect.

## Whole-group Copy / Duplicate / Move (26.07)

Drive the group's **own** context menu — do not re-multi-select the members or use the pre-group `Copy to`.

**Reaching the true group menu:**
- **Edge-click + dispatched `contextmenu`** on the group boundary opens it in most configs.
- **Page-level no-selector group:** a right-click bubbles to the underlying member (its `Format`-only menu); use the group container's top-right `[aria-label="More"]` kebab instead (kebab **index 1**, inside `mstrmojo-GroupContainer-SplitterHost`, not index 0). The LAYERS `Group` row has no context menu.

```bash
playwright-cli --raw eval '() => { const ug=[...document.querySelectorAll(".mstrmojo-GroupContainer")].filter(g=>g.parentElement?.classList?.contains("mstrmojo-GroupContainer")).find(g=>g.offsetHeight>0); const r=ug.getBoundingClientRect(); ["mousedown","mouseup","contextmenu"].forEach(t=>ug.dispatchEvent(new MouseEvent(t,{bubbles:true,button:2,buttons:2,clientX:r.x+1,clientY:r.y+r.height/2}))); }'
```

`Copy to` / `Move to` are `.item.pop` flyouts — hover the parent (mousemove to its center) to expand, then click the destination.

**Copy Group — works in ALL configs.** A true deep copy: all member types land with fresh `mstrNNNN` ids; the in-group selector **remaps to the co-copied grid** inside the new group (original binding untouched); per-member formatting preserved. Dispatch is `MIXED(3)` with an `isGroupCopy:true` flag (no dedicated GROUP enum); the copied group mints a new `Group Copy` identity. A k-member copy emits k node actions in **one** batch submit.
- Destinations: page-level = sibling pages + `New Page` + chapters + `New Chapter` + existing-panel rows (e.g. `7.2 Panel · Freeform Layout`); panel-in-stack = `New Panel`. **No literal `New Panel` and no `This Page`** at page level.
- **Atomic undo (1 step)** removes the whole copy — for `New Page`, `New Chapter` (new chapter+panel), and cross-layout copy to an existing panel on a different sheet (pre-load the target sheet first so it appears in the submenu).

**Move Group — present only for NO-SELECTOR groups (the asymmetry):**

| Group config | `Move to`? | Path |
|---|---|---|
| No-selector, page-level | **Yes** | `[aria-label="More"]` kebab → `Move to` (sibling pages + `New Page` + chapters) |
| No-selector, panel-in-stack | **Yes** | edge-menu `Move to ▸ New Panel` |
| **With-selector**, page-level | **No** | edge menu = `Ungroup \| Duplicate \| Copy to \| z-order` |
| **With-selector**, panel-in-stack | **No** | group + member menus both lack `Move to` |

Where present, `Move to` is a true move (source emptied; destination gets the group format-preserved). Where absent, mark a Move-Group scenario **BLOCKED** (product gap GAP-2607-GROUP-MOVE-TO) — only `Copy to`/`Duplicate` (copy) or Ungroup→move→regroup.

> **Panel-in-stack group:** the panel-header `More` button is the panel's menu, NOT the group's — use the group's own edge menu / `[aria-label="More"]` kebab.

## Member-level Copy/Duplicate gaps (in-group widgets)

- A **single visualization inside a group** has **no `Copy to`** in any menu (canvas or LAYERS) in 26.07 — product gap, distinct from the whole-group Move-to gap. Standalone vizes outside groups DO have `Copy to`.
- A grouped-unit LAYERS right-click `Duplicate` copies the individual widget **outside** the group (not a new group); canvas right-click on a grouped unit has no `Duplicate`.
- **Standalone (non-group)** viz / field box / image `Copy to` is unchanged — single-unit dispatch (`VIS(1)`, 6-arg path, never `copyGroupUnits`); submenu lists all sibling pages except the current + `New Page`/`New Chapter` + selector destinations; copy is atomic (1 undo). Field box adds a `Number Format` item vs image.

> **+20px offset** applies only to same-panel Copy/Duplicate (gated on same source-panel + same layout); cross-panel/cross-page copy lands at 0px offset (exact source coordinates).

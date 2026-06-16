**Purpose:** Library 26.07 — durable DOM signals for post-author and post-reopen verification: in-DOM vs visible counts, user-group counts, per-widget membership, filter has-targets, vis-as-filter source, and the Invalid-URL probe for stale object IDs.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./layout-modes.md](./layout-modes.md), [./groups.md](./groups.md), [./panel-stack.md](./panel-stack.md), [./pages-and-chapters.md](./pages-and-chapters.md), [../selector-catalog.md](../selector-catalog.md)

## Copied-group identity + positioning persist across save/reopen

A Copy-Group's fresh group identity (group node W-UUID) and every member's percentage|pixel positioning survive Save → close → reopen byte-identical. Model-level reopen oracle (more robust than DOM member counts):

```text
const dm=mstrmojo.all['mstr77']; const cur=dm.defn.layouts.find(l=>l.k===dm.currlaykey); const u=cur.units;
// group node = type-9 W-key wrapping 5 leaf members {102,106,107,111,521}; members wrap via pnk===groupKey and each member.rk === groupKey;
// per-member coords: u[groupKey].layoutXML.floatChildren.children[0].children[].{left,top,width,height} as 'PCT|PXpx' pairs
```

## Two-pass count rule — in-DOM vs visible

Library 26.07 keeps inactive panels' contents and previously-visited pages' contents in the DOM with `offsetHeight === 0`. Two queries answer two different questions:

| Question | Use |
|---|---|
| "Is the fixture structurally intact across pages + panels?" | **In-DOM**: `document.querySelectorAll(<sel>).length` |
| "What does the current screenshot show?" | **Visible**: `[...querySelectorAll(<sel>)].filter(e => e.offsetHeight > 0).length` |

```bash
playwright-cli --raw eval '() => ({
  inDom: {
    vibox:         document.querySelectorAll(".mstrmojo-VIBox").length,
    textbox:       document.querySelectorAll(".mstrmojo-VITextBox").length,
    panelStackBox: document.querySelectorAll(".mstrmojo-PanelStackBox").length,
    filterBoxes:   document.querySelectorAll(".mstrmojo-FilterBox").length,
    nestedGroups:  document.querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer").length
  },
  visible: {
    vibox:   Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0).length,
    textbox: Array.from(document.querySelectorAll(".mstrmojo-VITextBox")).filter(v => v.offsetHeight > 0).length,
    filterBoxes: Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length
  },
  panelTabs: Array.from(document.querySelectorAll(".mstrmojo-VITab")).filter(t => t.offsetHeight > 0).map(t => ({ name: t.textContent.trim(), active: t.className.includes("selected") }))
})'
```

## User-group count — parent-is-GroupContainer filter

The descendant selector `.mstrmojo-GroupContainer .mstrmojo-GroupContainer` over-counts when any child panel is in free-form mode (each adds a panel-level framework wrapper that descendant-matches the page-level wrapper). The canonical query works across every panel-layout combination:

```bash
playwright-cli --raw eval '() => {
  const userGroups = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .filter(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return {
    userGroupCount: userGroups.length,
    visibleOnly:    userGroups.filter(g => g.offsetHeight > 0).length,    // current-page user groups
    perGroupSummary: userGroups.map(g => ({
      insidePanelStack: !!g.closest(".mstrmojo-DocPanelStack"),
      vibCount: g.querySelectorAll(".mstrmojo-VIBox").length
    }))
  };
}'
```

See [`./groups.md`](./groups.md) for full rationale.

## Per-widget membership — `contains()` is more reliable than child traversal

```bash
playwright-cli --raw eval '() => {
  const userGroup = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .find(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return {
    vizAinGroup:   !!userGroup?.contains(document.getElementById("<vizA-id>")),
    vizBinGroup:   !!userGroup?.contains(document.getElementById("<vizB-id>")),
    filterInGroup: !!userGroup?.contains(document.querySelector(".mstrmojo-FilterBox")),
    textInGroup:   !!userGroup?.contains(document.querySelector(".mstrmojo-VITextBox"))
  };
}'
```

## Per-page state verification post-reopen

```bash
playwright-cli --raw eval '() => ({
  c: document.querySelector(".macro-current-chapter-name")?.textContent,
  p: document.querySelector(".macro-current-page-name")?.textContent,
  ff: document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]")?.classList?.contains("on"),
  visBound: Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0 && !v.querySelector(".ghost-vis-desc")).length,
  visEmpty: Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0 &&  v.querySelector(".ghost-vis-desc")).length,
  fb:       Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length
})'
```

Layout-mode (`ff`) is part of the saved page definition and persists per-page across save + reopen — see [`./layout-modes.md`](./layout-modes.md) § "Per-page layout-mode state is serialized…".

## Selector & vis-as-filter post-reopen signals

| What to verify | Selector / Query |
|---|---|
| Filter has explicit targets bound | `.btn-select-targets` is **absent** from the FilterBox subtree after Apply |
| Vis-as-filter source on a regular viz | LAYERS row icon `mstr-antd-icon ut521` (regular vizes have `ut522`) |

```bash
# Filter has-targets
playwright-cli --raw eval '() => ({
  filtersCount:          Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length,
  filtersWithTargets:    Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 && !v.querySelector(".btn-select-targets")).length,
  filtersWithoutTargets: Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 &&  v.querySelector(".btn-select-targets")).length
})'

# Vis-as-filter sources (LAYERS panel)
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-tree .ant-tree-treenode-draggable")).filter(e => e.offsetHeight > 0).map(r => {
  const label = r.querySelector(".ant-tree-title")?.textContent?.trim();
  const iconCls = r.querySelector(".ant-tree-iconEle .mstr-antd-icon")?.className?.toString()?.trim() || "";
  return { label, isSource: iconCls.includes("ut521"), isRegular: iconCls.includes("ut522") };
})'
```

See [`../selector-catalog.md`](../selector-catalog.md) for the binding flows that produce these signals.

## Toolbar disabled-control contract

Toolbar controls are `.mstr-nav-icon` (Undo/Redo/Reset are `div[role=button]`). **Disabled** = `aria-disabled='true'` AND class `disabled` AND `tabindex='-1'`; **enabled** = `aria-disabled='false'` (or null) AND `tabindex='0'` — all three stay in sync. Tab traversal skips disabled controls, but they remain `.focus()`-able and inert (Enter/Space no-op) when force-focused — gating is at the handler, not just tab-skip.

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstr-nav-icon")).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute("aria-label"), tabIndex: e.getAttribute("tabindex"), ariaDisabled: e.getAttribute("aria-disabled") }))'
```

Reset's disabled `aria-label` is verbose: `Reset is disabled because this dashboard is in original status.`

## Invalid-URL probe — does a previously-saved dashboard ID still exist?

Direct-navigating to `/<libraryRoot>/<projectId>/<dashboardId>` for a deleted / never-saved / wrong `<dashboardId>` renders an **`Invalid URL` alertdialog** with subtitle `Please double check the shared link.` and a `Show details` link + `OK` button. The page title stays `Library` (not a dashboard title) and `location.href` stays at the original direct-nav URL.

Useful for orchestration: when a prior `result.json` records a dashboard ID, attempting GOTO + reading the dialog text is a 1-call existence check — no delete-then-recreate step needed when the dialog appears.

```bash
playwright-cli goto "<libraryRoot>/<projectId>/<dashboardId>"
sleep 5
playwright-cli --raw eval '() => {
  const dialog = document.querySelector("[role=alertdialog], [class*=alert]");
  return { invalid: !!dialog?.textContent?.includes("Invalid URL"), pageTitle: document.title };
}'
# { invalid: true }  -> object does not exist in env; no deletion needed
# { invalid: false, pageTitle: "<DashboardName> | ..." } -> object exists; proceed with delete-then-recreate
```

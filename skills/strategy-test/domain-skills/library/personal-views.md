**Purpose:** How Personal Views (PVs) appear on the Library Subscriptions grid, their replay semantics, the K53 URL-hash contract, and the per-surface divergences vs BI Web.
**Related:** [./subscriptions/README.md](./subscriptions/README.md), [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [../bi-web/personal-views.md](../bi-web/personal-views.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Replay & gating findings

**Open a PV from the Subscriptions tab / hover-row "Open personal view".** Canonical entry: left nav → Subscriptions → hover PV row by name → click "Open personal view". Do NOT deep-link the dashboard URL — that bypasses the PV-render path and toolbar gating under test. The per-row action is a `div[role=button]` (NOT a real `<button>`), addressed by aria-label; container has `opacity:0` and gains `--shown` on row hover (one row at a time). Verify presence by `[role=button][aria-label=...]`, not `button[...]`; offsetParent/getBoundingClientRect mis-reports it as visible-when-hidden.

```text
playwright-cli hover '[role=row]:has-text("PV_AddDataset")'
playwright-cli --raw eval "() => {
  const row = Array.from(document.querySelectorAll('[role=row]')).find(r => /PV_AddDataset/.test(r.textContent||''));
  const btn = row && row.querySelector('[role=button][aria-label=\"Open personal view\"]');
  const cont = btn && btn.closest('.mstrd-SubscriptionListContainer-actionsContainer');
  return { present: !!btn, opacity: cont && getComputedStyle(cont).opacity };
}"
playwright-cli click '[role=row]:has-text("PV_AddDataset") [role=button][aria-label="Open personal view"]'
```

**PV_RemoveControl_Single fixture is missing (only Double/Triple exist).** For DSH_BasicGrid only Double and Triple variants exist (Library Subscriptions aria-rowcount=26 and BI Web `/servlet/mstrWeb?evt=3031`). Single-variant scenarios are blocked at open; build the fixture first (remove one selector, save PV).
```text
playwright-cli --raw eval '() => { const grid = document.querySelector("[role=grid]"); return grid && grid.getAttribute("aria-rowcount"); }'
```

**Blade-opened PV gives a stable deep-link suffix; both opens identical.** URL shape `/app/<projectId>/<dashboardId>/<pvStateId>`; re-opening via the blade is byte-identical with identical layout/toolbar gating (Reset/Undo/Redo all disabled — PV-applied = "original status").
```text
/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/EF90205DE5424136187EF3826C241CB3/K53--K46
```

**Pasted PV deep-link URL loads DEFAULT layout, NOT the PV state.** Same `/<dashGuid>/<pvKey>` URL freshly pasted in a new tab renders the dashboard default (4 DocSelectors) vs blade-opened PV (2). URL is preserved (no bounce) but PV state is not re-hydrated. Deep-link bookmarking is NOT a substitute for the blade entry point.
```text
playwright-cli tab-new 'https://<lib>/MicroStrategyLibrary/app/<projGuid>/<dashGuid>/K53--K46'
playwright-cli --raw eval "() => Array.from(document.querySelectorAll('.mstrmojo-DocSelector')).length"
```

**Library UNDER-applies multi-removal RemoveControl vs BI Web.** RemoveControl_Double: Library leaves 3 selectors (only Region removed) vs BI Web 2 (Region+Year). RemoveControl_Triple: Library replays 1 of 3, BI Web all 3. Count via mstrmojo.all FilterBox titles (NOT vi-DocSelector wrappers); verify per-surface. Open in BI Web when full replay matters.
```text
const all = window.mstrmojo?.all || {};
const fb = Object.values(all).filter(w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0);
console.log(fb.map(w => w.title));
// Double — Library: ['Call Center','Customer','Year'] | BI Web: ['Call Center','Customer']
// Triple — Library: 3 [Call Center,Customer,Year] | BI Web: 1 [Call Center]
```

**Freeform-overlay-only PV renders read-only in Library viewer mode.** UnitContainer carries class `no-menu` (no kebab, no titlebar-on-hover); captureDomEvent click cannot select the widget (visible bbox but not interactive). Probe overlay interactivity in BI Web (there the container gets `selected` + Format panel shows "Text 1").
```text
playwright-cli --raw eval "() => { const tb = document.querySelector('.mstrmojo-UnitContainer.mstrmojo-VITextBox'); return { cls: tb.className, renderedRect: tb.getBoundingClientRect() }; }"
```

**Source-rename after PV capture: both surfaces warn, replay uses LATEST labels.** Renames flow through (PVs are not frozen label snapshots); old labels absent in DOM. Library shows a top black banner "Your dashboard has been updated. Some of the content may have been changed."; BI Web shows a modal Alert "Your personal view displays only a subset of your changes as the source dashboard definition has been modified. Please contact your administrator...".
```text
playwright-cli --raw eval '() => { const d = document.querySelector(".mstrmojo-alert"); return d ? d.textContent.slice(0,160) : null; }'
```

**Library drops one "Add dataset" manipulation vs BI Web.** BI Web restores 3 datasets, Library 2 (the "normal report, object prompt" dataset silently dropped). Invisible from rendered grid — read model.datasets.
```text
const vib = Object.values(window.mstrmojo.all).find(w => w && w.cssClass === 'mstrmojo-VIBox');
const datasets = Object.entries(vib.model.datasets).map(([did, ds]) => ({ did, name: ds.name, isDefault: !!ds.isDefault }));
// BI Web: 3 entries | Library: 2 entries
```

**RemoveDataset degrades gracefully on both; empty-state UI differs.** Both keep 1 dataset, no crash/spinner; dependent viz: Library renders an empty `<table>` (1 empty cell, silent) vs BI Web explicit placeholder "Grid — Add 1 or more attributes and/or 1 or more metrics". Both Viz 1 render data (403 cells each). PASS overall.
```text
// dossier.datasets both surfaces after replay:
[{ id: 'A74B3E90984298DA8CF62F90FF993096', name: 'BaseReport', type: 3 }]
```

**ChangeFilter PV: read `.selected`, NOT getSelectedItems().** On Library replay `fb.getSelectedItems()` returns `[]` even when fully applied. Surface-agnostic readout is DOM `.selected` / `[aria-selected=true]` on LinkList item-wrappers; bound viz `mstrmojo-VIMainVizPanel` renders filtered rows. "all-except-Central" applied identically on both surfaces.
```text
const fb = Object.values(window.mstrmojo.all).find(w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0 && w.title === 'Region');
const selected = Array.from(fb.domNode.querySelectorAll('.selected, [aria-selected=true]')).map(e => e.textContent.replace(/\xA0/g, ' ').trim());
// → ['Mid-Atlantic','Northeast','Northwest','South','Southeast','Southwest','Web']  (Central excluded)
```

**ChangePromptAnswer PV applies silently on both surfaces.** No prompt dialog re-shown; captured answer applied invisibly, identical data both surfaces. All 6 Prompt-related widgets mounted but `offsetHeight==0` (internal cache, not a shown panel).
```text
playwright-cli --raw eval "() => {
  const all = window.mstrmojo?.all || {};
  const p = Object.values(all).filter(w => w?.cssClass && /Prompt/i.test(w.cssClass));
  return { promptCount: p.length, visibleCount: p.filter(x => x.domNode?.offsetHeight > 50).length };
}"
// Expect promptCount > 0 AND visibleCount == 0
```

**UndoRedo PV: Redo captured, no Library drop (4 vizes both surfaces).** PV authored AddViz→Undo→Redo replays post-Redo state (4 vizes, Pie placeholder as Viz 4) consistently. Redo is first-class in the PV bus on both surfaces — no need to special-case Library.
```text
Object.values(window.mstrmojo.all).filter(w => w?.cssClass === 'mstrmojo-VIBox' && w.domNode?.offsetHeight > 0).length === 4
// 4th viz: Library .mstrmojo-vi-ui-rw-GhostImageContainer.piechart | BI Web innerText 'Pie Chart Add 1 or more attributes and 1 or more metrics'
```

**PV state isolation is per-user, server-side, keyed by (user, dashboard).** Opening a PV and mutating selectors inside it does NOT leak into the saved dashboard shortcut — even after 2+ min lingering with mutations. Re-opening the dashboard normally retains only the user's own saved shortcut. PV session is fully sandboxed.
```text
playwright-cli goto '/MicroStrategyLibrary/app/<projectID>/<dashboardID>'  // → /K53--K46 hash, own shortcut intact
```

**Toolbar gating contract: Undo/Redo/Reset.** `div[role=button].mstr-nav-icon`; disabled = `aria-disabled='true'` AND a `disabled` class token (check BOTH). Reset uses verbose label "Reset is disabled because this dashboard is in original status." Fresh PV open = all three disabled. Reset is gated to the dashboard's pristine baseline (NOT the PV's captured state) — in-session manip enables Undo/Redo but Reset stays disabled. BI Web has no Reset button.
```text
() => Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute('aria-label'), cls: e.className, ariaDisabled: e.getAttribute('aria-disabled') }))
```

**Convert-to-Bookmark: select by class, NEVER click it.** `<button class='mstrd-Button mstrd-Button--primary mstrd-ConvertToBookmarkButton'>` in a navbar NavItemWrapper LI; enabled by default on PV open. Visible label can be a stale/mistranslated string (observed "Provider: Usher") — select by class, not textContent. CRITICAL invariant: NEVER click — it deletes the source PV row.
```text
() => { const b = document.querySelector('.mstrd-ConvertToBookmarkButton'); return { visible: b?.offsetHeight > 0, disabled: !!b?.disabled, ariaDisabled: b?.getAttribute('aria-disabled') }; }
```

**Bookmark icon disabled = different contract (LI disabled-attr + cursor).** Fresh PV: disabled via `disabled` attribute on the wrapper LI + `cursor:not-allowed` on `.mstr-nav-icon`; NO aria-disabled, NO `disabled` class. Click is a true no-op (aria-expanded stays false). Probe BOTH signals; don't assume one contract fits all toolbar items.
```text
() => { const b = document.querySelector('[aria-label="Bookmarks"].mstr-nav-icon'); const li = b?.closest('li.mstrd-BookmarkNavItem'); return { btnCursor: getComputedStyle(b).cursor, liHasDisabledAttr: li?.hasAttribute('disabled'), ariaExpanded: b?.getAttribute('aria-expanded') }; }
```

**Undo walks back to PV baseline cleanly (RemoveControl_Single).** Undo reverts one step per click LIFO; Redo enables after first Undo; walking Undo until disabled returns to the PV captured baseline, matching BI Web PV-open byte-for-byte (Single variant has no replay drift, unlike Double/Triple).
```text
const undo = document.querySelector('.mstr-nav-icon.icon-tb_undo');
while (!undo.className.includes('disabled')) { undo.click(); await new Promise(r=>setTimeout(r,300)); }
// Redo: .mstr-nav-icon.icon-tb_redo
```

**LinkList item selection: captureDomEvent on widget root.** Items (`.item.equal-width`) have no inline handlers (event delegation). Plain `.click()` works, but the documented pattern is `captureDomEvent` on the widget root (read id from `.mstrmojo-vi-sel-LinkList`). This trips the undo-stack tracker (Undo disabled→enabled).
```text
const ll = document.querySelector('.mstrmojo-vi-sel-LinkList');
const widgetId = ll.id; // e.g. mstr136
const item = Array.from(ll.querySelectorAll('.item.equal-width')).find(e => e.textContent.trim() === 'Atlanta');
window.mstrmojo.all[widgetId].captureDomEvent('click', item, { type: 'click', target: item, button: 0 });
```

**K53 hash is a live server-side message instance; blade-opened PV vs pasted/refreshed K53 diverge once Library accumulates state.** `/app/<proj>/<dash>/K53--K46` encodes a live instance. Browser refresh PRESERVES in-session state (NOT a reload-from-PV-baseline); navigating to the bare dashboard URL auto-appends `/K53--K46`; sessionStorage holds `sp.<projGUID>.K52`. To test reload-from-baseline use a route that creates a NEW instance (BI Web My Subscriptions evt=3140 open). Cross-surface PV equality is conditional on a CLEAN instance — BI Web fetches the saved PV fresh, but once Library has any in-session manip, K53 encodes it and refresh restores the manipulated state, breaking parity. Tests must re-create the Library instance, not rely on refresh.
```text
playwright-cli --raw eval '() => location.pathname' // ends /K53--K46; reload preserves; goto base auto-appends
// diff check: reload Library, check selectors+grid; open same PV in BI Web (evt=3031 → click td.mstrLink) and diff → if differ, Library has state-drift
```

**Refresh: state sticky, history volatile.** Browser refresh preserves the in-session selector/filter state but RESETS the undo/redo stack: post-refresh Undo=disabled, Redo=disabled, Reset=enabled (anchored to pristine baseline), LinkList = manipulated state. There is no native "restore PV baseline" control in Library pre-26.06 — only Reset (→ pristine dashboard, not PV baseline).

## Where they live

Personal Views are listed in the same `grid "Subscriptions"` as scheduled subscriptions on `/MicroStrategyLibrary/app` (see [./subscriptions/grid-and-row-actions.md](./subscriptions/grid-and-row-actions.md)). They are **not** in the Bookmarks sidebar tab and have **no folder-tree entry**.

## Row shape

A Personal View row is identifiable by the literal string `Personal View` filling **both** the Type and the Schedule columns:

```
| Subscription Name           | Content                  | Type           | Schedule       | Next Delivery | Actions     |
| PV_AddDataset               | Dashboard DSH_MultiDataset | Personal View | Personal View  | N/A           | Unsubscribe |
```

Filter to PV-only via the funnel:

```bash
playwright-cli click "button[aria-label='Subscription Filters']"
playwright-cli click "tab:has-text('Type')"
playwright-cli click "li:has(label:has-text('Personal View')) button:has-text('only')"
playwright-cli click "button:has-text('Apply')"
```

## Behavior depends on Library release

The PV row gained navigation in **26.06**. Always check `mstrConfig.appVersion` (or the build banner) before assuming a behavior.

### Pre-26.06 — read-only

- **Only `Unsubscribe` is in the actions cell.** No `Run Now`, no `Edit` — even on hover.
- **Subscription Name cell is plain text** (`generic`, no `link` / `button` role, `cursor: auto`). Clicking, double-clicking, and right-clicking do nothing — no navigation, no context menu.
- **Content cell is also non-interactive.** The dashboard/report icon + name is `<img> + text` only; not an anchor to the source object.
- **Hover does not reveal additional actions** — just the standard row highlight. No overflow `(...)` menu.

```bash
# Verify pre-26.06: only Unsubscribe button in actions cell
playwright-cli --raw eval "() => {
  const r = Array.from(document.querySelectorAll('[role=row]'))
    .find(e => /Personal View/.test(e.textContent || ''));
  return Array.from(r.querySelectorAll('button')).map(b => b.getAttribute('aria-label') || b.textContent.trim());
}"
# → ['Unsubscribe']  on pre-26.06
```

### 26.06 and beyond — clickable

The Subscription Name (and Content) cells become navigable. Clicking the row name opens the source object with the saved Personal View state applied — no detour through BI Web required. The Unsubscribe action remains.

```bash
# 26.06+: open the PV by clicking the name cell
playwright-cli click "[role=row]:has-text('PV_AddDataset') [role=gridcell]:nth-child(1)"
# Then verify navigation completed (URL changes off /app to the object route)
playwright-cli --raw eval "() => location.pathname"
```

When scripting cross-version, branch on a feature probe rather than the version string — try a click on the name cell once and fall back to the BI Web flow ([../bi-web/personal-views.md](../bi-web/personal-views.md)) if the URL didn't change.

## Library-native saved view-state

Library's modern equivalent for "save the current view-state and reuse it" is **Bookmarks** — see the Bookmark combobox in [./subscriptions/README.md](./subscriptions/README.md) § Edit Subscription dialog. Personal Views remain a parallel concept (the Subscriptions grid lists both); 26.06 just makes PV rows navigable from this surface.

## Gotchas

- **Pre-26.06: don't loop trying to click PV rows.** The cells have no click handlers on older builds; retrying with different selectors / coordinates / right-click won't change the outcome. Treat the row as informational + Unsubscribe-only.
- **26.06+: a click on the name cell navigates immediately** — the URL changes off `/MicroStrategyLibrary/app`. Snapshot before+after if a later step expects to still be on the Subscriptions grid.
- **Don't confuse PV rows with Bookmark-bound subscriptions.** A scheduled Email subscription whose `Bookmark` field references a saved bookmark still has Type = `Email` (not `Personal View`) and full Run/Edit/Unsubscribe actions.
- **`Schedule` cell does not mean "schedule named Personal View".** It is a sentinel string the Library reuses because PVs are not scheduled.
- **Filter persists across reloads** for the session. Clear via `Subscription Filters → Clear All Filters` if a later step expects the full list.

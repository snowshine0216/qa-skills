**Purpose:** How Personal Views (PVs) appear on the Library Subscriptions grid — what's clickable, what isn't, and why they're effectively read-only here.
**Related:** [./README.md](./README.md), [./subscriptions.md](./subscriptions.md), [../bi-web/personal-views.md](../bi-web/personal-views.md)
## PV_RemoveDataset replay: graceful degrade is consistent across both surfaces (single dataset bound, no JS crash, no infinite spinner) BUT the dependent visualization renders DIFFERENT empty-state UIs per surface. Library Viz 2 (mstr138) renders an empty <table> with one empty <cell> (no placeholder text, no error mask visible) — 106 descendants but zero data cells. BI Web Viz 2 (mstr209) renders an explicit placeholder: 'Grid — Add 1 or more attributes and/or 1 or more metrics' (also 106 descendants, 0 data cells). Both Viz 1 instances render data normally (Library 403 cells, BI Web 403 cells). PASS overall — both surfaces drop the removed dataset cleanly and dependent vizes degrade without crashing — but the surface-specific empty-state UI is a real divergence worth documenting (Library is silent / blank-cell, BI Web is explicit placeholder).

```text
// dossier.datasets in both Library and BI Web after PV replay
[{ id: 'A74B3E90984298DA8CF62F90FF993096', name: 'BaseReport', type: 3 }]
// Library Viz 2 (mstr138): innerText = 'Visualization 2' (titlebar only); table has 1 empty cell
// BI Web Viz 2 (mstr209): innerText = 'Visualization 2\nGrid\nAdd 1 or more attributes and/or 1 or more metrics'
```

Why: Verifies that the Remove-dataset manipulation survives PV serialization and that dependent visualizations degrade gracefully on both surfaces. Documents the per-surface empty-state UI difference so future scenarios know what 'graceful degrade' actually looks like (silent empty table on Library, explicit placeholder on BI Web).
Evidence: PV_RemoveDataset opened in both Library (/MicroStrategyLibrary/app/.../FC3A93520545E2037D2391BD907C997B/...) and BI Web (mstrWeb DSH_MultiDataset). dossier.datasets after replay = [{id:A74B3E90984298DA8CF62F90FF993096, name:BaseReport, type:3}] — only 1 dataset on both surfaces. The 'remove dataset' manipulation persisted via PV.
## Library dashboard toolbar exposes Undo/Redo/Reset as div[role=button] with .mstr-nav-icon classes; disabled state shown via aria-disabled='true' AND a 'disabled' class token. Reset additionally uses a verbose aria-label form: 'Reset is disabled because this dashboard is in original status.'

```text
() => Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute('aria-label'), cls: e.className, ariaDisabled: e.getAttribute('aria-disabled') }))
```

Why: Future scenarios that need to assert toolbar gating (Undo/Redo/Reset enabled state, undo-history tracking) can probe these selectors directly. Library uses a structural state contract (aria-disabled + class) — both must be checked. Confirms PV captured state is treated as session baseline: no in-session manip yet means Undo/Redo/Reset are all disabled.
Evidence: scenario-60 toolbar-gating verification on Library PV_RemoveControl_Single (DSH_BasicGrid PV)
## Library LinkList item selection: use widget.captureDomEvent('click', itemEl, ...) on the listbox widget root; plain item .click() also works but captureDomEvent is the documented pattern

```text
const ll = document.querySelector('.mstrmojo-vi-sel-LinkList');
const widgetId = ll.id; // e.g. mstr136
const item = Array.from(ll.querySelectorAll('.item.equal-width')).find(e => e.textContent.trim() === 'Atlanta');
window.mstrmojo.all[widgetId].captureDomEvent('click', item, { type: 'click', target: item, button: 0 });
```

Why: Items have no inline on* attributes — the widget uses event delegation. Future scenarios that need to programmatically manipulate LinkList state should target the widget id (read from the .mstrmojo-vi-sel-LinkList element's id) rather than searching for inline handlers.
Evidence: scenario-63 PV_RemoveControl_Single in Library. The LinkList items (.item.equal-width) have NO inline event handlers (onmousedown / onclick / onmouseup all return null). Yet plain DOM .click() does fire the framework's selection logic, AND captureDomEvent on the widget root (mstr136) also works. To programmatically toggle a LinkList item's selected state in Library, use: const w = mstrmojo.all['mstr136']; w.captureDomEvent('click', itemEl, { type: 'click', target: itemEl, button: 0 }). This trips the undo-stack tracker (Undo button transitions disabled→enabled).
## Library's '/app/<proj>/<dash>/K53--K46' URL hash represents a server-side message instance. Browser refresh and navigation to the bare dashboard URL both load (or redirect to) this instance — meaning in-session manipulations persist across refresh, NOT a server-reload-from-PV-baseline.

```text
playwright-cli --raw eval '() => location.pathname' // ends with /K53--K46; reload preserves; goto base URL auto-appends /K53--K46
```

Why: Disambiguates 'browser refresh' semantics for Library PVs: refresh does NOT discard in-session manipulations because the URL itself encodes a live instance ID. To test 'reload from PV baseline' you must navigate via a route that creates a NEW instance (e.g. clicking PV in BI Web My Subscriptions, evt=3140 open). Library's pre-26.06 Subscriptions grid cannot generate such a clean reload (rows are read-only).
Evidence: scenario-64 PV_RemoveControl_Single on Library: reload after deselect of New York preserved deselection; navigating to dashboard base URL (/<proj>/<dash>) auto-redirected to /<proj>/<dash>/K53--K46 retaining state; sessionStorage held sp.<projGUID>.K52 key
## BI Web PV-open and Library K53-style URL render DIVERGENT views of the same PV when the Library session has accumulated in-session manipulations on the dashboard's live message instance. BI Web fetches the PV's saved bookmark fresh from the server; Library renders the current live instance even after a browser refresh.

```text
// Library refresh-vs-baseline test: reload, check selectors+grid; then open same PV in BI Web (evt=3031 → click td.mstrLink) and diff. If they differ, Library instance has state-drift.
```

Why: scenario-63 reported byte-for-byte parity for PV_RemoveControl_Single between Library Undo walk-back and BI Web PV-open. scenario-64 reveals the parity claim is conditional on starting from a CLEAN instance — once Library has any in-session manipulation, the K53 URL hash encodes it and refresh restores the manipulated state, breaking parity. Tests asserting cross-surface PV equality must explicitly clear/re-create the Library instance, not rely on refresh.
Evidence: scenario-64 cross-surface comparison: BI Web PV-open via My Subscriptions /servlet/mstrWeb?evt=3031 click on td.mstrLink returned baseline selectedItems=[Atlanta,...,New York,...] (13 selected) revenue=[$2,239,$4,648,$8,796]. Library reload (and goto base URL) returned different state with Atlanta+New York deselected, revenue=[$2,029,$4,082,$7,241]. The PV is the same object (PV_RemoveControl_Single).
## Library browser refresh preserves the in-session selector/filter state but RESETS the toolbar undo/redo stack. The manipulation is preserved (state-bearing) while the manipulation history (undo capability) is lost.

```text
// After refresh:
// Undo: aria-disabled=true (was false pre-refresh)
// Redo: aria-disabled=true
// Reset: aria-disabled=false (anchored to dashboard pristine baseline as in scenario-60)
// LinkList state: identical to pre-refresh manipulated state
```

Why: Tests that assert 'undo capable after refresh' or 'manipulation reverted by refresh' will both fail surprisingly. The actual contract is: state is sticky, history is volatile. To revert a manipulation in Library you must click Reset (which goes back to pristine dashboard, not PV baseline) — there is no native 'restore PV baseline' control in Library pre-26.06.
Evidence: scenario-64 Library PV: after deselecting New York via captureDomEvent (Undo became enabled), playwright-cli reload was issued. After reload, the LinkList still showed New York deselected and revenue still showed $2,029/$4,082/$7,241 (the manipulated values, not the baseline $2,239/$4,648/$7,514). Undo button reset to disabled (no in-session undo stack post-refresh).
## Where they live

Personal Views are listed in the same `grid "Subscriptions"` as scheduled subscriptions on `/MicroStrategyLibrary/app` (see [./subscriptions.md](./subscriptions.md)). They are **not** in the Bookmarks sidebar tab and have **no folder-tree entry**.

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
- **Content cell is also non-interactive.** The dashboard/report icon + name is `<img> + text` only; it is **not** an anchor to the source object.
- **Hover does not reveal additional actions** — just the standard row highlight. Unlike scheduled-sub rows there's no overflow `(...)` menu.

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

Library's modern equivalent for "save the current view-state and reuse it" is **Bookmarks** — see the Bookmark combobox in [./subscriptions.md](./subscriptions.md) § Edit Subscription dialog. Personal Views remain a parallel concept (the Subscriptions grid lists both); 26.06 just makes PV rows navigable from this surface.

## Gotchas

- **Pre-26.06: don't loop trying to click PV rows.** The cells have no click handlers on older builds; retrying with different selectors / coordinates / right-click won't change the outcome. Treat the row as informational + Unsubscribe-only.
- **26.06+: a click on the name cell navigates immediately** — the URL changes off `/MicroStrategyLibrary/app`. Snapshot before+after if a later step expects to still be on the Subscriptions grid.
- **Don't confuse PV rows with Bookmark-bound subscriptions.** A scheduled Email subscription whose `Bookmark` field references a saved bookmark still has Type = `Email` (not `Personal View`) and full Run/Edit/Unsubscribe actions.
- **`Schedule` cell does not mean "schedule named Personal View".** It is a sentinel string the Library reuses because PVs are not scheduled.
- **Filter persists across reloads** for the session. Clear via `Subscription Filters → Clear All Filters` if a later step expects the full list.

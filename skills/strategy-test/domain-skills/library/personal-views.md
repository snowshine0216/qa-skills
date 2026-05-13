**Purpose:** How Personal Views (PVs) appear on the Library Subscriptions grid, their replay semantics, the K53 URL-hash contract, and the per-surface divergences vs BI Web.
**Related:** [./subscriptions.md](./subscriptions.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../bi-web/personal-views.md](../bi-web/personal-views.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## 26.06+ Library renders an Open personal view affordance on PV-row hover via opacity toggle on .mstrd-SubscriptionListContainer-actionsContainer (--shown class)

```text
// Per-row actions are a div[role=button] (NOT a real <button>), addressed by aria-label.
// The container has opacity:0 by default and gets the --shown class on row hover (only one row at a time).
playwright-cli hover '[role=row]:has-text("PV_AddDataset")'
playwright-cli --raw eval "() => {
  const row = Array.from(document.querySelectorAll('[role=row]')).find(r => /PV_AddDataset/.test(r.textContent||''));
  const btn = row && row.querySelector('[role=button][aria-label=\"Open personal view\"]');
  const cont = btn && btn.closest('.mstrd-SubscriptionListContainer-actionsContainer');
  return { present: !!btn, opacity: cont && getComputedStyle(cont).opacity };
}"
// To click: playwright-cli click '[role=row]:has-text("PV_AddDataset") [role=button][aria-label="Open personal view"]'
```

Why: Two non-obvious traps: (1) querySelectorAll('button[aria-label="Open personal view"]') returns 0 — it is a div[role=button], so use [role=button][aria-label=...]. (2) The actions cell has opacity:0 by default; the --shown class is applied on hover to fade in the affordance. Verifying visibility purely via offsetParent / getBoundingClientRect mis-reports it as visible-when-hidden because layout is unchanged.
Evidence: <run-id> scenario-34 — hovered PV rows in My Subscriptions on tec-l-1183620 (26.06+ build)

## PV_RemoveControl_Single is missing from the <run-id> PV fixture set; only Double and Triple variants exist for DSH_BasicGrid. Scenarios that 'open PV_RemoveControl_Single' are blocked at the open step.

```text
playwright-cli --raw eval '() => { const grid = document.querySelector("[role=grid]"); return grid && grid.getAttribute("aria-rowcount"); }'
# 26 in Library; PV_RemoveControl_Single absent from both Library Subscriptions and BI Web /servlet/mstrWeb?evt=3031 personal view section.
```

Why: Test plans assume the PV_RemoveControl_Single fixture exists alongside Double/Triple. Without it, scenario-35 (and any other Single-variant scenarios) cannot run — needs creation step (delete one selector from DSH_BasicGrid, save PV) added to fixture build before re-running.
Evidence: <run-id> scenario-35 — Library /MicroStrategyLibrary/app Subscriptions grid (aria-rowcount=26) and BI Web /servlet/mstrWeb?evt=3031 'Personal view subscriptions' table both list PV_RemoveControl_Double and PV_RemoveControl_Triple but NOT PV_RemoveControl_Single. Verified 2026-05-12 against tec-l-1183620.labs lab as user mstr1.

## Library 26.06+ Personal View deep links carry a stable suffix segment after the dashboard GUIDs (e.g. /app/<projectId>/<dashboardId>/<pvStateId>) and re-opening the same PV via the blade produces a byte-identical URL and identical layout/toolbar gating each time.

```text
/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/EF90205DE5424136187EF3826C241CB3/K53--K46  // K53--K46 is the encoded PV state id; both opens land on the same URL with Reset/Undo/Redo all disabled (PV-applied counts as 'original status').
```

Why: Confirms the click-to-open path on the PV row is deterministic; later regression suites can compare URL suffix and toolbar gating across opens to detect state-loss bugs without diff-screening pixels.
Evidence: scenario-37 <run-id>: opened PV_RemoveControl_Single twice via the Subscriptions blade Open-personal-view button; URL identical on both opens.

## Pasting a Library PV deep-link URL (.../<dashGuid>/<pvKey>) in a NEW tab loads the dashboard's DEFAULT layout, not the captured PV view-state. URL is preserved (no bounce), but selectors do not match the blade-opened PV.

```text
// Compare:
// Original tab (clicked 'Open personal view' on Subscriptions blade) → 2 visible DocSelectors (PV state)
// New tab (deep-link URL paste, same /<dashGuid>/<pvKey>) → 4 visible DocSelectors (dashboard default)
playwright-cli tab-new 'https://<lib>/MicroStrategyLibrary/app/<projGuid>/<dashGuid>/K53--K46'
playwright-cli --raw eval "() => Array.from(document.querySelectorAll('.mstrmojo-DocSelector')).length"
```

Why: 26.06+ Library PV rows have a working 'Open personal view' button that applies the PV state. But the same /<pvKey>-suffixed URL when freshly pasted in another tab does not re-hydrate the PV state — the dashboard renders its default layout instead. Deep-link bookmarking of PVs is therefore not a substitute for the blade entry-point. Important for any test that assumes the URL alone carries PV state.
Evidence: <run-id> scenario-38 — paste PV deep-link URL in fresh tab

## Library PV replay drops fewer manipulations than BI Web for the same PV — RemoveControl_Double leaves 3 selectors in Library (Region removed only) but the expected 2 in BI Web (Region + Year removed).

```text
// On Library /MicroStrategyLibrary/app/<projectId>/<dashboardId>/<chapter--page> after opening a PV via 'Open personal view':
const all = window.mstrmojo?.all || {};
const fb = Object.values(all).filter(w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0);
console.log(fb.map(w => w.title));  // Library: ['Call Center','Customer','Year'] — Year NOT removed
// On BI Web /MicroStrategy/servlet/mstrWeb after opening same PV from My Subscriptions:
// Same eval yields ['Call Center','Customer'] — both Region and Year removed
```

Why: PV replay parity is broken between Library and BI Web for RemoveControl manipulations — a Library replay can silently restore controls the BI Web replay drops. Test scenarios that count selectors must verify per-surface, not assume parity. Use mstrmojo.all FilterBox titles for an accurate count rather than DOM-class wrappers (vi-DocSelector wraps a different subset).
Evidence: <run-id> scenario-39: opening PV_RemoveControl_Double (built on DSH_BasicGrid: Call Center, Customer, Region, Year — 2 selectors removed) yields different selector counts on Library vs BI Web.

## Library 'Open personal view' replay diverges from BI Web replay — Library may under-apply captured RemoveControl manipulations for PVs with multiple captured removals.

```text
// After Open-personal-view click in Library and full render (15s+ wait):
const all = window.mstrmojo.all;
const fbs = Object.values(all).filter(w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0);
// Library: count=3 titles=[Call Center, Customer, Year]  (only Region removed)
// BI Web evt=3031 PV click: count=1 titles=[Call Center]  (Customer, Region, Year all removed — matches captured manipulations)
```

Why: PV_RemoveControl_Triple was built to test 3 RemoveControl manipulations. Library replays only 1 of them, BI Web replays all 3. This is a Library replay defect — selector counts and downstream automation will get different results depending on which surface opens the PV. Document the divergence so future scenarios open PVs in BI Web when full replay matters.
Evidence: <run-id> scenario-40: Library PV row 'Open personal view' button replays only 1 of 3 captured RemoveControl manipulations against PV_RemoveControl_Triple (DSH_BasicGrid). BI Web My Subscriptions opens the same PV and correctly applies all 3 removals.

## On 26.06+ Library, opening a Personal View whose captured state is a freeform-overlay-only canvas (selectors removed, only an overlay textbox remaining) renders the textbox in read-only viewer mode. The UnitContainer carries class 'no-menu' (no kebab menu, no titlebar reveal on hover), and the same captureDomEvent click pattern that works in BI Web cannot select the widget. This is presentation-mode behavior — the overlay is rendered (visible bbox covers the canvas) but not interactive.

```text
playwright-cli --raw eval "() => { const tb = document.querySelector('.mstrmojo-UnitContainer.mstrmojo-VITextBox'); return { cls: tb.className, // 'mstrmojo-UnitContainer mstrmojo-UnitContainer-root mstrmojo-VITextBox no-menu' renderedRect: tb.getBoundingClientRect() }; }"
```

Why: personal-views.md notes 26.06 makes PV row navigable; it does not document that the destination viewer mode in Library renders freeform overlays without click selection. Tests that expect to click an overlay element to verify interactivity should use BI Web for that probe (where the textbox container gets `selected` and the Format panel populates with 'Text 1').
Evidence: <run-id> scenario-41 PV_FreeformOverlayCombo on DSH_FreeformOverlay

## When the source dashboard is edited (selector renamed) AFTER a Personal View was captured, BOTH Library and BI Web replay surfaces detect the divergence and show a banner/alert. Library shows a black banner at top-of-page: 'Your dashboard has been updated. Some of the content may have been changed.' BI Web shows a modal Alert: 'Your personal view displays only a subset of your changes as the source dashboard definition has been modified. Please contact your administrator for more information.' The PV replay still loads with the LATEST source labels (renames are picked up from source, not frozen at PV-capture time). Renamed labels appear in the DOM of both surfaces; old labels do not.

```text
playwright-cli --raw eval '() => {
  const dialog = document.querySelector(".mstrmojo-alert");
  return dialog ? dialog.textContent.slice(0,160) : null;
}'
```

Why: Documents the recovery semantics of a stale PV when the source dashboard is mutated. Important for QA: PVs are not frozen snapshots of widget labels — renames flow through automatically, but the user is warned via a banner/alert because removed-widget operations may no longer apply to widgets that don't exist.
Evidence: <run-id> scenario-42 — DSH_BasicGrid + PV_RemoveControl_Double

## Library replay of a Personal View capturing multiple 'Add dataset' manipulations is incomplete: BI Web replay restores 3 datasets (BaseReport + airline dataset with filter + normal report, object prompt) but Library replay restores only 2 (BaseReport + airline dataset with filter). The 'normal report, object prompt' dataset is silently dropped on the Library surface. Detected by reading mstrmojo VIBox model.datasets on each surface after opening the same PV.

```text
// On either surface, after opening the PV:
const vib = Object.values(window.mstrmojo.all).find(w => w && w.cssClass === 'mstrmojo-VIBox');
const datasets = Object.entries(vib.model.datasets).map(([did, ds]) => ({ did, name: ds.name, isDefault: !!ds.isDefault }));
// BI Web: 3 entries; Library: 2 entries -- divergence
```

Why: Same divergence pattern as scenarios 39/40 (replay divergence). Library viewer mode silently drops at least one 'Add dataset' manipulation while BI Web preserves all of them. Without an inspection of model.datasets the difference is invisible from the rendered grid alone (dashboard layout looks similar).
Evidence: <run-id> scenario-46 PV_AddDataset on DSH_MultiDataset

## PV_RemoveDataset replay: graceful degrade is consistent across both surfaces (single dataset bound, no JS crash, no infinite spinner) BUT the dependent visualization renders DIFFERENT empty-state UIs per surface. Library Viz 2 (mstr138) renders an empty <table> with one empty <cell> (no placeholder text, no error mask visible) — 106 descendants but zero data cells. BI Web Viz 2 (mstr209) renders an explicit placeholder: 'Grid — Add 1 or more attributes and/or 1 or more metrics' (also 106 descendants, 0 data cells). Both Viz 1 instances render data normally (Library 403 cells, BI Web 403 cells). PASS overall — both surfaces drop the removed dataset cleanly and dependent vizes degrade without crashing — but the surface-specific empty-state UI is a real divergence worth documenting (Library is silent / blank-cell, BI Web is explicit placeholder).

```text
// dossier.datasets in both Library and BI Web after PV replay
[{ id: 'A74B3E90984298DA8CF62F90FF993096', name: 'BaseReport', type: 3 }]
// Library Viz 2 (mstr138): innerText = 'Visualization 2' (titlebar only); table has 1 empty cell
// BI Web Viz 2 (mstr209): innerText = 'Visualization 2\nGrid\nAdd 1 or more attributes and/or 1 or more metrics'
```

Why: Verifies that the Remove-dataset manipulation survives PV serialization and that dependent visualizations degrade gracefully on both surfaces. Documents the per-surface empty-state UI difference so future scenarios know what 'graceful degrade' actually looks like (silent empty table on Library, explicit placeholder on BI Web).
Evidence: PV_RemoveDataset opened in both Library (/MicroStrategyLibrary/app/.../FC3A93520545E2037D2391BD907C997B/...) and BI Web (mstrWeb DSH_MultiDataset). dossier.datasets after replay = [{id:A74B3E90984298DA8CF62F90FF993096, name:BaseReport, type:3}] — only 1 dataset on both surfaces. The 'remove dataset' manipulation persisted via PV.

## When opening a captured-filter PV from Library Subscriptions blade, the FilterBox widget's getSelectedItems() returns [] even though the filter is fully applied. The reliable signal for the captured selection is the DOM `.selected` class on the LinkList item-wrappers inside fb.domNode (or `[aria-selected=true]`), and the bound viz panel (`mstrmojo-VIMainVizPanel`) renders the filtered grid rows. Verified the multi-select 'all-except-Central' state from PV_ChangeFilter pre-applied identically on both Library and BI Web.

```text
const fb = Object.values(window.mstrmojo.all).find(w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0 && w.title === 'Region');
const selected = Array.from(fb.domNode.querySelectorAll('.selected, [aria-selected=true]')).map(e => e.textContent.replace(/\xA0/g, ' ').trim());
// → ['Mid-Atlantic','Northeast','Northwest','South','Southeast','Southwest','Web']  (Central excluded)
// fb.getSelectedItems() returns [] — do NOT use it for replay verification.
```

Why: The published PV inspection recipe in domain-skills/bi-web/personal-views.md uses `llW.getSelectedItems()` which works DURING manipulation capture in BI Web. On Library replay, that API returns empty until the user re-interacts. DOM `.selected` is the surface-agnostic readout for replay-state verification.
Evidence: <run-id> scenario-48 PV_ChangeFilter open-from-Library

## PV_ChangePromptAnswer (a PV that captures a 'change prompt answer' manipulation against a prompted dashboard like DSH_Prompted) opens silently on BOTH Library and BI Web — no prompt dialog/panel re-shown, captured answer applied invisibly, identical data rendered on both surfaces (Books $2,070,816 / Electronics $20,101,700 / Movies $3,844,245 / Music $3,713,323). All 6 'Prompt'-related mstrmojo widgets (prompts-wrapper, target-prompts, prompt-answers-pulldown, prompt-ics-wrapper*, answer-prompt-ics-pulldown) exist in the DOM but have offsetHeight==0, so they are mounted but not displayed when the captured answer is available.

```text
// Verify PV silently applied prompt answer (no panel shown)
playwright-cli --raw eval "() => {
  const all = window.mstrmojo?.all || {};
  const promptThings = Object.values(all).filter(w => w?.cssClass && /Prompt/i.test(w.cssClass));
  return {
    promptCount: promptThings.length,
    visibleCount: promptThings.filter(p => p.domNode?.offsetHeight > 50).length
  };
}"
// Expect promptCount > 0 (widgets exist) AND visibleCount == 0 (none rendered).
```

Why: Documents replay-correctness for prompted-dashboard PVs (counterpart to PV_AddDataset / PV_RemoveDataset graceful-degrade and PV_ChangeFilter capture). Distinguishes the silent-apply behavior (correct) from the replay-divergence pattern in scenarios 39/40/46 where PVs re-prompted or showed unfiltered baselines. The hidden prompt widgets are an internal cache; presence in mstrmojo.all does not mean a panel is shown.
Evidence: <run-id> scenario-49 — PV_ChangePromptAnswer on DSH_Prompted

## PV_UndoRedo (authored as AddViz → Undo → Redo) replays the post-Redo state (4 vizes, Pie placeholder as Visualization 4) consistently on both Library and BI Web. The Redo manipulation IS captured into the PV serialization — i.e. Library does NOT drop Redo from the manipulation chain, unlike the divergence pattern seen with some other interactions (scenarios 39/40/46). Both surfaces render mstrmojo-vi-ui-rw-GhostImageContainer piechart for the AddViz default. Library replay = BI Web replay = 4 vizes.

```text
// Verify viz count after PV_UndoRedo replay on either surface:
Object.values(window.mstrmojo.all).filter(w => w?.cssClass === 'mstrmojo-VIBox' && w.domNode?.offsetHeight > 0).length === 4
// And the 4th viz is the AddViz Pie placeholder:
//   Library: dn.querySelector('.mstrmojo-vi-ui-rw-GhostImageContainer.piechart')
//   BI Web : dn.innerText includes 'Pie Chart Add 1 or more attributes and 1 or more metrics'
```

Why: Establishes baseline: Redo is a first-class manipulation in the PV update bus on both surfaces — agents writing Undo/Redo coverage do not need to special-case Library replay. Counter-evidence to the 'Library drops X' divergence pattern; useful contrast when triaging future divergences.
Evidence: <run-id> scenario-51 — PV_UndoRedo on DSH_MultiViz

## Personal View test scenarios require opening the PV from the Library Subscriptions tab (left navigation → Subscriptions → hover row → Open personal view).

```text
// playwright-cli flow
// 1. Navigate to {library.default.url}/app/subscriptions  (or click Subscriptions in left nav)
// 2. Wait for the rows to load
// 3. Locate the PV row by name match in the Subscription Name column
// 4. Hover that row → the row exposes an 'Open personal view' action item
// 5. Click 'Open personal view'  — this is what fires the new affordance under test
// Do NOT deep-link to the dashboard URL — it bypasses the new PV-render path.
```

Why: The <run-id> feature gating, toolbar disable state, and Convert-to-Bookmark behavior all hang off the Subscription-tab entry point. Any other entry path renders the dashboard without the PV wrapper and gives false-positive or false-negative results.
Evidence: Operator instruction during <run-id> Stage 6: to test a Personal View end-to-end, the executor must enter the PV from Library's Subscriptions tab — not by deep-linking to the dashboard, not by browsing folders, and not via the BI Web subscription list. The Subscriptions tab is the only canonical entry point that exercises the new Open-personal-view action item and toolbar gating under test.

## Library PV-session isolation is preserved even under extended lingering with in-PV selector mutations — selecting/deselecting items inside the PV view does NOT leak into the user's saved dashboard shortcut. State is per-user server-side, keyed by (user, dashboard).

```text
// Lingering test: open PV, mutate selectors inside it, then re-open dashboard normally
// inside PV: click 'Call Center, Boston' option (aria-selected=true → false)
// Even after 2+ min of mutations, dashboard shortcut is intact:
playwright-cli goto '/MicroStrategyLibrary/app/<projectID>/<dashboardID>'  // → /K53--K46 hash, filter still applied
```

Why: scenario-58 verified shortcut isolation under quick PV open-close. scenario-59 extends to LINGERING with mutations — confirms there is no time-based or mutation-based bleed-through. The PV session is fully sandboxed from the user's saved shortcut. Future runs can safely linger in PVs without worrying about state corruption.
Evidence: scenario-59 <run-id>: opened PV_RemoveControl_Single via 'Open personal view' button, then INSIDE the PV deselected Boston (12 sel, $7,561), waited 30s, scrolled, clicked cells, re-selected Boston (13 sel, $8,796), waited another 30s — total ~2 min lingering. Closed PV via /MicroStrategyLibrary/app, re-opened DSH_BasicGrid normally: Atlanta-deselect shortcut still applied (12 sel, $7,514, Reset enabled).

## Library dashboard toolbar exposes Undo/Redo/Reset as div[role=button] with .mstr-nav-icon classes; disabled state shown via aria-disabled='true' AND a 'disabled' class token. Reset additionally uses a verbose aria-label form: 'Reset is disabled because this dashboard is in original status.'

```text
() => Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute('aria-label'), cls: e.className, ariaDisabled: e.getAttribute('aria-disabled') }))
```

Why: Future scenarios that need to assert toolbar gating (Undo/Redo/Reset enabled state, undo-history tracking) can probe these selectors directly. Library uses a structural state contract (aria-disabled + class) — both must be checked. Confirms PV captured state is treated as session baseline: no in-session manip yet means Undo/Redo/Reset are all disabled.
Evidence: scenario-60 toolbar-gating verification on Library PV_RemoveControl_Single (DSH_BasicGrid PV)

## Library Convert-to-Bookmark action is rendered as a <button class='mstrd-Button mstrd-Button--primary mstrd-ConvertToBookmarkButton'> embedded in the navbar via a NavItemWrapper LI. It is enabled by default on PV open. The button's visible label can be a stale/translation-missed string in lab envs (observed: 'Provider: Usher') — do NOT rely on textContent for selection; use the .mstrd-ConvertToBookmarkButton class.

```text
() => { const b = document.querySelector('.mstrd-ConvertToBookmarkButton'); return { visible: b?.offsetHeight > 0, disabled: !!b?.disabled, ariaDisabled: b?.getAttribute('aria-disabled') }; }
```

Why: Future scenarios that need to assert 'Convert is enabled/visible' should use the class .mstrd-ConvertToBookmarkButton. Textual matching is unreliable due to i18n/translation glitches in lab environments. CRITICAL: Per <run-id> invariant, NEVER click this button — it deletes the source PV row.
Evidence: scenario-60 PASS — Library PV_RemoveControl_Single fresh-open verified Undo/Redo/Reset all disabled + Convert (Convert-to-Bookmark button class .mstrd-ConvertToBookmarkButton) enabled

## Library Bookmark icon disabled in fresh PV uses disabled-attribute-on-LI-wrapper + cursor:not-allowed on the .mstr-nav-icon; NO aria-disabled, NO 'disabled' class token. Click is a true no-op (aria-expanded stays 'false', zero new dialogs).

```text
() => { const b = document.querySelector('[aria-label="Bookmarks"].mstr-nav-icon'); const li = b?.closest('li.mstrd-BookmarkNavItem'); return { btnCursor: getComputedStyle(b).cursor, liHasDisabledAttr: li?.hasAttribute('disabled'), ariaExpanded: b?.getAttribute('aria-expanded') }; }
```

Why: Future Bookmark-gating scenarios must probe BOTH the visual disabled signal (cursor:not-allowed on the icon) AND the wrapper LI's disabled HTML attribute. Library uses a DIFFERENT disabled-state contract for Bookmark vs Undo/Redo/Reset (those use aria-disabled + class token per scenario-60). Don't assume one contract fits all toolbar items.
Evidence: scenario-61 <run-id> — Bookmark gating verification on Library PV_RemoveControl_Single

## Library PV Reset gating is anchored to the dashboard's pristine baseline, NOT the PV's captured state — in-session manipulations enable Undo/Redo but Reset stays disabled with the unchanged aria-label 'Reset is disabled because this dashboard is in original status.'

```text
// Library PV — after in-session manipulation Reset still reads 'in original status'
Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0 && /undo|redo|reset/i.test(e.getAttribute('aria-label')||'')).map(e => ({ ariaLabel: e.getAttribute('aria-label'), ariaDisabled: e.getAttribute('aria-disabled') }))
// → Reset aria-disabled='true' label unchanged; Undo aria-disabled='false'; Redo aria-disabled='true'
// After clicking Undo: Undo aria-disabled='true', Redo aria-disabled='false'
```

Why: Future toolbar-gating scenarios that touch PVs must NOT assert Reset enables after manipulation. Reset enable is gated by divergence from the dashboard's original status (baseline), not the PV's captured state. Undo/Redo enable correctly across the manipulation lifecycle. This is a Library-only behavior — BI Web has no Reset button.
Evidence: scenario-62 <run-id>: opened PV_RemoveControl_Single (DSH_BasicGrid PV), performed in-session deselect of Atlanta via mstrmojo LinkList doItemSelect with metaKey, re-probed mstr-nav-icon toolbar

## Library Undo replays correctly back to PV captured baseline; baseline matches BI Web PV-open render (no replay drift for RemoveControl_Single variant)

```text
// Library Undo loop until disabled
const undo = document.querySelector('.mstr-nav-icon.icon-tb_undo');
while (!undo.className.includes('disabled')) { undo.click(); await new Promise(r=>setTimeout(r,300)); }
// Cross-surface match check
// Both Library + BI Web LinkList show identical: only 'New Orleans' deselected, all else selected
```

Why: Confirms Undo CLICK action functionality (vs scenario-62 which only verified gating). Confirms Library can walk back to PV baseline cleanly. Confirms no replay-drop bug in RemoveControl_Single — the 3-control RemoveControl variants (38/39/40) showed bigger divergence; the Single variant is clean.
Evidence: scenario-63 PV_RemoveControl_Single on DSH_BasicGrid (<run-id>). After 3 in-session deselects (Atlanta, Boston, San Diego), clicking the Library toolbar Undo (.mstr-nav-icon.icon-tb_undo) reverts state one step per click in LIFO order. Redo (.mstr-nav-icon.icon-tb_redo) transitions from aria-disabled=true to aria-disabled=false after the first Undo click. Walking Undo until disabled returns the LinkList to exactly the PV's captured baseline state (only 'New Orleans' deselected). That baseline matches BI Web's PV-open rendering byte-for-byte (same 14/15 selected, same grid cells: 2020 $2,239 / 2021 $4,648 / 2022 $8,796).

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

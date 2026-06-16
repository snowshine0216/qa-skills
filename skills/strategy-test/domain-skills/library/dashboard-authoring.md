**Purpose:** End-to-end workflows for creating and configuring Dashboards (Dossiers) in Library — dataset selection, page management, visualization type changes, Save As to a specific folder, and durable findings about toolbar gating and PV-vs-shortcut isolation.
**Related:** [./dashboard-authoring/](./dashboard-authoring/) (Library-26.07 sub-topics — Read [./dashboard-authoring/README.md](./dashboard-authoring/README.md) for the index), [./selector-catalog.md](./selector-catalog.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [./consumption-view.md](./consumption-view.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [./personal-views.md](./personal-views.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md)
**Cross-surface rules (read FIRST):**
- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before any "Create New" → "Dashboard" click
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
- [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule

> **Pre-flight required:** see [`../_shared/dashboard-preflight.md`](../_shared/dashboard-preflight.md) before any "Create New" → "Dashboard" click. The "Blank Dashboard" path also forces a dataset choice on first save.

> **Library 26.07 advanced authoring** (free-form layout, groups, panel stacks, multi-page/chapter, default-grid handling, verification) lives in the [./dashboard-authoring/](./dashboard-authoring/) sub-folder. Selector authoring (5 Filter submenu subtypes, target binding, vis-as-filter, product gaps) lives in [./selector-catalog.md](./selector-catalog.md). Use this file for the core lifecycle (create, add page, change viz, add data, Save As) and the PV / toolbar invariants.

## Library auto-persists per-user shortcut state per (user, dashboard) — opening a Personal View of the same dashboard does NOT overwrite or mutate the user's saved shortcut state.

```text
// Verify shortcut survived PV: after re-navigating to /MicroStrategyLibrary/app/<prj>/<dsh>/<state-hash>, the FilterBox selections persist and the Reset button is ENABLED (label changes from 'in original status' to plain 'Reset'). URL hash segment (e.g. /K53--K46) is the Library state token — same for baseline and for shortcut state; the per-user state is stored server-side keyed by user+dashboard.
```

Why: Confirms a real product invariant: PV save-state isolation is correct on Library. Without this scenario, PV-related regressions could silently mutate shortcuts and waste user filter work. Tests assuming a fresh dashboard always reverts to baseline after PV must adjust — Library does NOT revert; BI Web does.
Evidence: <run-id> scenario-58: applied Atlanta-deselect on DSH_BasicGrid normal view (Library), opened PV_RemoveControl_Single, re-opened DSH_BasicGrid normal view — filter still applied (12 selected, $7,514). Reset button enabled confirming divergence-from-baseline state.

## Library dashboard toolbar uses tabindex=0 for enabled controls and tabindex=-1 for disabled controls — Tab traversal correctly skips disabled buttons, but disabled controls REMAIN programmatically focusable via .focus() and remain inert (Enter/Space no-op) when force-focused.

```text
// Disabled toolbar contract (Library): aria-disabled='true' AND class 'disabled' AND tabindex='-1'
// Enabled: aria-disabled='false' (or null) AND tabindex='0'
() => Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute('aria-label'), tabIndex: e.getAttribute('tabindex'), ariaDisabled: e.getAttribute('aria-disabled') }))
// Force-focus + keypress probe (verifies inert):
const undo = document.querySelector('.mstr-nav-icon[aria-label="Undo"]'); undo.focus();
// then: playwright-cli press Enter / Space — state should be unchanged
```

Why: Future accessibility / keyboard-parity scenarios can rely on this three-pronged contract: tabindex governs Tab traversal, aria-disabled drives screen-reader announcement, .disabled class drives styling. All three are kept in sync. Disabled controls are also confirmed keyboard-inert even when forcibly focused — i.e., the gating is enforced at the handler level, not only at the tab-skip level. Complements scenarios 60/61 which only tested mouse path.
Evidence: scenario-65 keyboard accessibility probe on DSH_BasicGrid (Library) — Tab walk starting from TOC button cleanly skipped disabled toolbar items (Undo, Redo, Filter).
## Single visualization inside a group (V7_1 inside G7_1) has no Copy to option in any right-click context menu surface (canvas or LAYERS panel) in 26.07

```text
LAYERS right-click items: Bring to Front, Bring Forward, Send to Back, Send Backward, Hide on Default View, Create Auto Narratives, Duplicate, Format, Copy Formatting, Paste Formatting, Delete, Remove from group (NO Copy to)
```

Why: This confirms a product gap: Copy to is missing for individual visualizations inside groups in 26.07. Standalone (outside group) visualizations DO have Copy to. This gap is distinct from GAP-2607-GROUP-MOVE-TO (which covers whole-group Move-to, not individual member Copy-to).
Evidence: Right-clicked V7_1 (Visualization 1 grid widget inside group G7_1) via both canvas right-click and LAYERS panel right-click on page 7.1 Page Freeform Layout (QA-BCED4819-TestBench). Canvas right-click shows: Change Visualization, Format, Copy Formatting, Paste Formatting. LAYERS panel right-click shows: Bring to Front, Bring Forward, Send to Back, Send Backward, Hide on Default View, Create Auto Narratives, Duplicate, Format, Copy Formatting, Paste Formatting, Delete, Remove from group. Neither surface offers Copy to.
## Copy Group -> New Page is atomic in the undo stack: ONE undo removes all copied units AND the new page structure entirely (contrast with Move-To which reportedly required 5 undos)

```text
document.querySelector('.item.btn.undo').click()
```

Why: Confirms Copy Group undo is well-behaved (1 undo step) vs Move-To undo (5 steps). Future scenarios verifying Undo after Copy Group can assert: page count -1 and 'Page 1' absent after a single .item.btn.undo click.
Evidence: scenario-106 on QA-BCED4819-TestBench page 7.1: Triggered Copy to -> New Page on G7_1 group (via LAYERS panel right-click on 'Group' node). New 'Page 1' appeared with 5 copied widgets (HTML Container 1 copy, Text 1 copy, Image 1 copy, Region, Visualization 1 copy). ONE .item.btn.undo click removed Page 1 entirely and restored page count from 27 to 26. Source page 7.1 intact with all original members.
## Freeform group-header kebab [aria-label='More'] exposes Duplicate on page 7.1 and produces a new group copy on the same panel in 26.07

```text
const moreButtons = document.querySelectorAll('[aria-label="More"]'); moreButtons[1].click(); // triggers full group kebab: Ungroup, Duplicate, Copy to, Bring to Front...
```

Why: Confirms that freeform group Duplicate is available via the group-header kebab. The correct More button to click is index 1 (inside SplitterHost), not index 0 (GroupLayerNode). The duplicate is atomic and undone in 1 step.
Evidence: Opened the [aria-label='More'] kebab button on the freeform group G7_1 container on page 7.1 Page Freeform Layout. The menu exposed: Ungroup, Duplicate, Copy to, Bring to Front, Bring Forward, Send to Back, Send Backward. Clicking Duplicate produced 'Group Copy' as a new group on the same page 7.1. Undo removed the copy (1 undo step). JS selector: document.querySelectorAll('[aria-label="More"]') - button index 1 (inside mstrmojo-GroupContainer-SplitterHost) triggered the full kebab menu.
## Copy Group submenu (Copy to) does NOT include 'This Page' as a destination in 26.07 for freeform group G7_1

```text
Canvas right-click menu items (e2477): 7.2 Panel, New Page, EV Filter, AM Selector, Panel Selector, Parameter Selector, Selector in Info Window, Selector in Selector Panel, Group Move To, New Chapter — no This Page
```

Why: Scenario-31 expects 'This Page' alongside standard destinations in Copy Group submenu. This option is absent, confirming a product gap for freeform group Copy to in 26.07.
Evidence: Right-clicked G7_1 freeform group body on 7.1 Page Freeform Layout (QA-BCED4819-TestBench) via both LAYERS panel right-click and canvas body right-click. Copy to submenu shows: 7.2 Panel Freeform Layout, New Page, Element/Value Filter, Attribute/Metric Selector, Panel Selector, Parameter Selector, Selector in Information Window, Selector in Selector Panel, Group Move To, New Chapter. No 'This Page' destination present in any surface.
## Copy/move dispatch type enum is published as global $ENUM_COPY_MOVE_TYPES with SELECTOR=4

```text
window['$ENUM_COPY_MOVE_TYPES'] // {FIELD:0,VIS:1,PANELSTACK:2,MIXED:3,SELECTOR:4}; mstrmojo.global===window
```

Why: Future internal/engine checks of copy-move (Duplicate/Copy To/Move) dispatch can read this global enum directly to map a widget's copy-move type code; SELECTOR=4 is the constant the dispatch path keys on for selector widgets. The enum lives on window (mstrmojo.global aliases window), NOT under a mstrmojo.Enum* key, so a top-level Enum* scan misses it.
Evidence: On the loaded QA-BCED4819-TestBench dashboard editor (design mode, authoring bundle loaded), JS evaluation found the copy/move type enum at window.$ENUM_COPY_MOVE_TYPES === mstrmojo.global.$ENUM_COPY_MOVE_TYPES (mstrmojo.global === window). Members: {FIELD:0, VIS:1, PANELSTACK:2, MIXED:3, SELECTOR:4}. SELECTOR===4 verified, enumerable global property, identical object across window/global reference paths.
## Grouped-unit LAYERS right-click Duplicate copies only the individual widget outside the group (not a new group); canvas right-click has no Duplicate for grouped units

```text
LAYERS right-click on V7_1 in group: Bring to Front, Bring Forward, Send to Back, Send Backward, Hide on Default View, Create Auto Narratives, Duplicate, Format, Copy Formatting, Paste Formatting, Delete, Remove from group. Canvas right-click: Change Visualization, Format, Copy Formatting, Paste Formatting.
```

Why: Scenario-34 tests group-level Duplicate from grouped-unit context menus. The Duplicate IS present in LAYERS right-click but produces an individual widget copy outside the group — not a new group copy with fresh UUID. This distinguishes item-level vs group-level Duplicate behavior.
Evidence: Right-clicked V7_1 (Visualization 1) inside freeform group G7_1 via LAYERS panel on page 7.1. LAYERS context menu shows Duplicate. Clicking Duplicate produced 'Visualization 1 copy' as a standalone widget OUTSIDE the group (top of LAYERS panel). Canvas right-click shows only: Change Visualization, Format, Copy Formatting, Paste Formatting — NO Duplicate on canvas right-click. Undo restored original state (1 undo step).
## Copy Group 'Copy to' submenu has no literal 'New Panel' destination in 26.07 — new-container destinations are 'New Page' and 'New Chapter' only; panels are reached via existing-panel rows (e.g. '7.2 Panel · Freeform Layout')

```text
pcl-ui-Menu items: ['7.2 Panel · Freeform Layout','New Page','Element / Value Filter','Attribute / Metric Selector','Panel Selector','Parameter Selector','Selector in Information Window','Selector in Selector Panel','Group Move To','New Chapter']
```

Why: Scenarios phrased as 'Copy Group -> New Panel' must map to either an existing panel row or 'New Page' (the destination that exercises the group-wrapper code path per the BCED-4819 anomaly). Avoids fruitless menu sweeps looking for a non-existent 'New Panel' entry.
Evidence: Right-clicked freeform group G7_1 'Group' node on page 7.1 (LAYERS panel). The 'Copy to' submenu destinations in 26.07 are: an existing sibling panel ('7.2 Panel · Freeform Layout'), New Page, New Chapter, Element/Value Filter, Attribute/Metric Selector, Panel Selector, Parameter Selector, Selector in Information Window, Selector in Selector Panel, Group Move To. There is NO literal 'New Panel' destination.
## Copy Group post-creation callback is DocModel.copyGroupUnits' opts.onUnitsCreated(action, destPanel, newUnits): receives the destination panel (arg2) and the array of all new units (arg3) once, after every unit is inserted.

```text
copyGroupUnits builds opts={isGroupCopy:true,onPanelCreated,onUnitsCreated:function(action,destPanel,newUnits){...},copiedGroupName} then this.copyMoveUnitContainerList(members,_,dest,layoutKey,false,$ENUM_COPY_MOVE_TYPES.MIXED,opts). onUnitsCreated arg2=destPanel(box w/ addSaveBoxLayoutActions+isManualMode), arg3=newUnits[] (5 fresh-UUID copies for G7_1).
```

Why: Confirms scenario-53's invariant on this build and gives future engine-verify runs the exact hook (DocModel.copyGroupUnits -> opts.onUnitsCreated), arg positions, and the destination-panel + new-units contract. Instance-wrap (own property) is the safe instrumentation pattern: prototype stays intact, single Undo + delete restores clean state. Note: there is NO literal 'New Panel' Copy-to destination in 26.07 -- 'New Page' is the panel-creating destination that exercises this path.
Evidence: Live JS-eval engine check on QA-BCED4819-TestBench (Library 26.07, tec-l-1183620) design mode. Read DocModel.prototype.copyGroupUnits source, then instance-wrapped DocModel.copyGroupUnits (own property, prototype untouched) to capture the runtime opts object passed to copyMoveUnitContainerList; triggered the real UI Copy Group -> Copy to -> New Page on freeform group G7_1 (page 7.1). The onUnitsCreated callback fired exactly once after all units were inserted with argCount=3: arg2 = destination panel (key W48804636..., id present, has addSaveBoxLayoutActions + isManualMode -> a box/panel), arg3 = Array of 5 new units (HTML/Text/Image/Region/Visualization copies, each fresh W-UUID). typeCode=3 (MIXED per $ENUM_COPY_MOVE_TYPES). Undid in 1 step (27->26 pages), un-wrapped, no Save.
## Panel-creation callback for Copy-Group-to-new-container is DocModel#getUpdateLayoutDefaultPanelCallback, wired in addNewLayout as the addLayout-response success chain; it fires after panel creation (replaceLayout installs the new layout) and before any unit insertion (deferredInsertUnit). New Page vs New Chapter take DIFFERENT code paths.

```text
addNewLayout: R.add({act:'addLayout',newPanelKey,...}, wrapMethods({success:S=>replaceLayout(O.nodeKey,S,true)}, wrapMethods(getUpdateLayoutDefaultPanelCallback(),Q))) ; instance instrument: dm=mstrmojo.all['mstr77']; wrap dm.addNewLayout/dm.getUpdateLayoutDefaultPanelCallback/dm.deferredInsertUnit as INSTANCE-OWN props (these are inherited mixin methods, NOT DocModel.prototype-own, so own-prop wrappers shadow safely and `delete` restores them).
```

Why: Future engine-verify runs of Copy-Group callback ordering must drive the addLayout path (New Chapter / true new-panel), NOT 'New Page' (deferredInsertUnit) nor existing-panel (macroCopyUnit). Instrument the live DocModel INSTANCE and delete-to-unwrap; addNewLayout/getUpdateLayoutDefaultPanelCallback/deferredInsertUnit are inherited from a mixin, so DocModel.prototype has no own copy and stays clean.
Evidence: Live JS instrumentation of the single DocModel instance (mstrmojo.all['mstr77']) on QA-BCED4819-TestBench page 7.1 (26.07, tec-l-1183620). Instance-own wrappers (NOT prototype) on addNewLayout, getUpdateLayoutDefaultPanelCallback, deferredInsertUnit. Triggered Copy Group on G7_1 to each destination. New-container/new-panel destinations (New Chapter; the addLayout path) produced ordered log: addNewLayout:ENTER (newPanelKey present, multipleUnitsCopy:true) -> panelCreationCallback:FACTORY-CALLED -> addNewLayout:EXIT -> (~905ms async) panelCreationCallback:SUCCESS-FIRED (hasLayouts:true), with ZERO deferredInsertUnit events before the callback fired (firstInsertIdx=-1). Copy-to 'New Page' instead ran 5 deferredInsertUnit inserts and never touched addNewLayout. Copy-to existing '7.2 Panel' used the macroCopyUnit server path (neither instance method fired).
## Single-unit Copy to -> New Page dispatches copyMoveUnitContainerList with typeCode=VIS(1) and NO opts arg (argCount=6); copyGroupUnits/isGroupCopy group-assignment logic is never invoked.

```text
dm.copyMoveUnitContainerList(AB,AG,x,AH,AC,AE,AM): AF=AM&&AM.isGroupCopy; AK=AM&&AM.isGroupMove; if(AK){AL=g}else if(AF){AL=Q}. Single-unit copy passes only 6 args (AM undefined) => AF/AK falsy => group-assignment callback AL never set. copyGroupUnits is the ONLY caller that sets isGroupCopy:true and forces typeCode MIXED(3).
```

Why: Confirms BCED-4819 invariant on this build: the new group-assignment dispatch path is gated strictly behind copyGroupUnits/opts.isGroupCopy. Single-unit (and by the same gate, unrelated multi-select) copies take the plain VIS/typeCode path and cannot accidentally engage group-wrapper logic. Future engine-verify runs can assert argCount==6 && copyGroupUnits-not-called for single-unit copy. Instance own-prop wrap + delete is the safe instrumentation pattern (inherited mixin methods, prototype stays clean).
Evidence: Live JS-eval engine check on QA-BCED4819-TestBench (Library 26.07, tec-l-1183620), page 1.3 design mode. Instance-wrapped (own-property, prototype untouched) DocModel#copyGroupUnits and DocModel#copyMoveUnitContainerList on mstrmojo.all['mstr77']. Triggered the real single-unit UI Copy to -> New Page on standalone grid 'Visualization 1' (V1_3) via the hover Visualization-Options kebab. Log captured: copyMoveUnitContainerList fired ONCE with argCount=6 (7th opts/AM arg OMITTED -> optsKeys null), unitBoxesLen=1, typeCode=1 (VIS), isGroupCopy=false, isGroupMove=false. copyGroupUnits was NEVER called. Page count 26->30 (one new 'Page 1' + its 3 grid-member LAYERS rows). One Undo restored 26 pages and removed Page 1; both wrappers deleted (own props gone, inherited prototype methods intact). No Save.
## Copy Group -> New Chapter creates a brand-new chapter with a new panel and places all group member copies on it; 1 undo removes the entire chapter+panel+copies atomically.

```text
const moreButtons = document.querySelectorAll('[aria-label="More"]'); moreButtons[1].click(); // hover Copy to -> click New Chapter
```

Why: Confirms Copy Group -> New Chapter works in 26.07: new chapter destination creates both a new chapter and a new panel/page; undo is atomic (1 step). Distinguishes from New Page (which does not create a chapter). Scenario-66 PASS evidence.
Evidence: Triggered Copy Group -> Copy to -> New Chapter on G7_1 (page 7.1 Page Freeform Layout) via group header kebab [aria-label='More'] button index 1 (inside mstrmojo-GroupContainer-SplitterHost). A new Chapter 1 was created with Page 1 inside it, containing 5 copies: Visualization 1 copy, Region (selector), Image 1 copy, Group member — 7.1 (text copy), HTML Container 1 copy. CONTENTS panel showed 9 Chapters, 27 Pages (up from 8 Chapters, 26 Pages). Undo restored the original 8 Chapters, 26 Pages in 1 undo step.
## Copy Group -> existing panel on a different sheet (cross-layout) works in 26.07: all members land on the destination panel, editor auto-navigates there, and 1 undo reverts all copies

```text
const btns = document.querySelectorAll('[aria-label="More"]'); btns[1].click(); // opens group kebab with Ungroup/Duplicate/Copy to; then click 'Copy to ▶' submenu item; then click existing panel destination row
```

Why: Confirms the cross-layout (different sheet) Copy Group to existing panel path works end-to-end in 26.07. Pre-loading the target sheet by visiting it first is needed to surface it in the Copy to submenu. The 1-undo atomicity matches Copy Group -> New Page behavior.
Evidence: scenario-65 on QA-BCED4819-TestBench page 7.1: Navigated to 7.2 Panel first (pre-loading), then navigated back to 7.1. Triggered Copy Group via group kebab [aria-label=More] index 1 (SplitterHost) -> Copy to -> '7.2 Panel · Freeform Layout'. All 5 G7_1 members (Visualization 1 copy, Region selector copy, Image 1 copy, HTML Container 1 copy, Text 1 copy) appeared on 7.2 Panel. Editor auto-navigated to 7.2. One undo removed all copies. CONTENTS confirmed selected '7.2 Panel · Freeform Layout' after operation.
## Ctrl+S (ControlOrMeta+s) does NOT commit a save in the Library 26.07 dashboard editor on this build; only File menu -> Save (real Playwright click on the menu item) persists to the server.

```text
playwright-cli click ".mstrmojo-ui-Menu-item:has-text('Save'):not(:has-text('Save As')) >> nth=0"  # after clicking the File span.text menu
```

Why: Any save+reload-dependent scenario (free-form positioning persistence, Copy/Move durability) will silently 'lose' its edits if it relies on Ctrl+S. The post-save server reload must be used to confirm persistence, and the canonical save path is File menu -> Save, not the keyboard shortcut. Matches the MSTR-authoring memory note that Ctrl+S/pixel/JS-click fail for save.
Evidence: On QA-BCED4819-TestBench scratch copy (Library 26.07, tec-l-1183620): after Copy Group -> New Page added a 27th page, `playwright-cli press ControlOrMeta+s` reported success and the in-editor page count stayed 27, but a fresh server reload (goto /app then goto the dashboard /edit URL) showed only 26 pages with no 'Page 1' -- the save did NOT persist. Re-doing the Copy Group and saving via File menu -> real Playwright click on the 'Save' menu item (selector .mstrmojo-ui-Menu-item:has-text('Save'):not(:has-text('Save As'))) DID persist: the post-reload dashboard had 27 pages including 'Page 1', and all 5 copied free-form members re-rendered bit-exact.
## Copy Group to a DIFFERENT free-form panel applies zero (0px) offset — the +20px offset is strictly same-panel-only in 26.07

```text
var Ad=Ab===Aa.k&&(Aj===Ae||Aj===null);var Ah=Ad?20:0; // in DocModel.copyGroupUnits: Ah=offset passed to v(Ap,An,Ag,Ak.node,Ah)
```

Why: Confirms the BCED-4819 +20px offset invariant scope: offset only fires for same-panel Duplicate/Copy-to-same-panel, NOT for cross-panel Copy Group. Future scenarios verifying cross-panel group copy can assert members land at exact source coordinates.
Evidence: Read copyGroupUnits source code: var Ad=Ab===Aa.k&&(Aj===Ae||Aj===null); var Ah=Ad?20:0; — the 20px paste offset is only applied when destination panel key equals source panel key AND destination layout key equals current layout key. Cross-panel copy sets Ah=0 (no offset).
## Container-level Copy Group engages group-copy path (copyMoveUnitContainerList isGroupCopy=true, MIXED, unitBoxesLen=5 > 1) and does NOT collapse into single-unit duplication (which is argCount=6, no opts, VIS(1), unitBoxesLen=1) — BCED-4819 invariant holds in 26.07.

```text
dm=mstrmojo.all['mstr77']; orig=dm.copyMoveUnitContainerList; dm.copyMoveUnitContainerList=function(){const o=arguments[6];log.push({isGroupCopy:!!(o&&o.isGroupCopy),typeCode:arguments[5],unitBoxesLen:arguments[0]&&arguments[0].length});return orig.apply(this,arguments)}; // delete dm.copyMoveUnitContainerList to unwrap
```

Why: Confirms the BCED-4819 un-wrap invariant via live instance instrumentation: whole-group Copy Group produces a group copy (multi-unit, isGroupCopy=true) distinct from a single-unit Duplicate. Future engine-verify runs can assert isGroupCopy===true && unitBoxesLen>1 on the New-Page Copy-Group path. Also re-confirms 'This Page' is NOT a Copy-to destination for G7_1 in 26.07.
Evidence: scenario-111 instance instrumentation on mstr77 (Library 26.07, tec-l-1183620) page 7.1. Wrapped DocModel#copyGroupUnits and #copyMoveUnitContainerList as own-property shadows (prototype untouched, cguOwnBefore=false). Triggered group-kebab [aria-label=More] index 1 -> Copy to -> New Page on freeform group G7_1. Captured: copyGroupUnits called (argCount=4); copyMoveUnitContainerList fired with argCount=7, isGroupCopy=true, isGroupMove=false, typeCode=3(MIXED), unitBoxesLen=5. Page count 26->27 (+Page 1). Single Undo restored 26 pages; delete-unwrap restored inherited methods (typeof function).
## Standalone viz Copy to via Visualization Options hover-button works in 26.07: submenu shows pages + New Page + New Chapter destinations; operation creates copy on new page and undo is atomic (1 step).

```text
hover group 'Visualization 1' -> click button 'Visualization Options' -> hover '.item.pop.mstrmojo-ui-Menu-item:has-text("Copy to")' -> click '.mstrmojo-ui-Menu-item:has-text("New Page"):visible'
```

Why: Confirms regression baseline: standalone viz Copy to behavior unchanged from prior releases in 26.07. Both Copy to and Move to present in Visualization Options menu for standalone vis outside groups.
Evidence: On page 1.3 Page · Freeform Layout, hovered over standalone V1_3 (Visualization 1 group), clicked Visualization Options button, hovered Copy to, saw submenu with pages (1.1, 1.2, 1.4, New Page, etc.), clicked New Page. Page count went 26->27+3LAYERS=30 items, editor navigated to new Page 1 showing Visualization 1 copy with data intact. 1 undo restored 26 pages. Menu confirms both Copy to AND Move to are present for standalone viz.
## Standalone field box and image Copy To behavior is unchanged in 26.07: submenu shows all sibling pages except the current one, plus New Page/Chapter and selector destinations; copy is atomic (1 undo step)

```text
context_menu_items: [Duplicate, Copy to, Move to, Conditional Display, Format, Copy Formatting, Paste Formatting, Edit, Delete, Bring to Front, Bring Forward, Send to Back, Send Backward, Create Link]; copy_to_submenu: [1.1 Page Auto, 1.2 Panel Auto, 1.4 Panel Freeform, New Page, AM Selector, Panel Selector, Param Selector, Selector in Info Window, Selector in Selector Panel, Group Copy To, Group Move To, New Chapter]
```

Why: Confirms P1 regression baseline: standalone field box and image Copy To behavior is unchanged in 26.07. Field box has additional 'Number Format' menu item vs image (widget type distinction). Both are single-unit copy dispatches (not group copy path).
Evidence: Standalone field box 'Text 1' (Free-form Text) on page 1.3 Freeform Layout: Copy to submenu shows 1.1 Page Auto, 1.2 Panel Auto, 1.4 Panel Freeform Layout, New Page, Attribute/Metric Selector, Panel Selector, Parameter Selector, Selector in Information Window, Selector in Selector Panel, Group Copy To, Group Move To, New Chapter. Current page (1.3) is correctly absent. Copy to New Page produced 'Text 1 copy' on new Page 1 (26->27 pages). Undo in 1 step restored 26 pages. Same behavior confirmed for standalone Image 2.
## Pinned filter-summary resize separator: ArrowUp SHRINKS, ArrowDown GROWS, 20px per keystroke; panel '.mstrd-FilterSummaryPanel' height equals aria-valuenow

```text
.mstrd-FilterSummaryPanel-resizeHandle (role=separator, tabindex=0); panel height read from .mstrd-FilterSummaryPanel getBoundingClientRect().height
```

Why: Arrow direction is inverted from naive expectation (Up grows); future runs should assert the 20px step magnitude and read panel height from .mstrd-FilterSummaryPanel, not from a wrapper (wrappers report height 8 on the handle row).
Evidence: On R02_Big Amount of Filters, after pinning the filter summary, the resize separator '.mstrd-FilterSummaryPanel-resizeHandle' (role=separator, aria-orientation=horizontal, tabindex=0, aria-valuemin=98, aria-valuemax=520) was focused via .focus(). ArrowUp went 490->470->450->430->410 (SHRINK) and ArrowDown 410->430->450->470->490 (GROW), each keystroke exactly 20px. Confirmed the real panel element '.mstrd-FilterSummaryPanel' pixel height tracks aria-valuenow exactly (490px==490, 470px==470).
## Create a new dashboard

### With a dataset (standard flow)

From Library home → "Create New" → "Dashboard" menuitem.

```bash
playwright-cli click e<create-new-ref>    # button "Create New"
playwright-cli click e<dashboard-ref>     # menuitem "Dashboard"
# "Add Data" tab is active — datasets listed in a grid
playwright-cli click e<dataset-checkbox>  # checkbox for the desired dataset row
playwright-cli click e<create-btn-ref>    # button "Create" (exact: true)
# Editor opens at K53--K46/edit?isNew=true
```

**Gotcha:** The Create button text is "Create" (exact match required — `getByRole('button', {name:'Create', exact:true})`).

### Blank dashboard (no dataset — preferred for batch creation)

The "Create New" navbar button and "Dashboard" menu item both have stable `data-feature-id` attributes. Use JS eval to avoid ref churn:

```python
# Step 1 — Navigate to Library (goto is reliable; "Go back to navigation" button is fragile)
pc('goto', 'https://<host>/MicroStrategyLibrary/app')
time.sleep(3)

# Step 2 — Open Create New dropdown
pc('eval', 'document.querySelector(\'[data-feature-id="navbar-create-new"]\').click()')
time.sleep(1)

# Step 3 — Click Dashboard menu item (note the em-dash — in the feature-id)
pc('eval', 'document.querySelector(\'[data-feature-id="create-new-dashboard—navbar"]\').click()')
time.sleep(1.5)

# Step 4 — Click "Blank Dashboard" button (navigates directly; no Create button needed)
snap = snapshot()
blank_refs = re.findall(r'button \"Blank Dashboard\" \[ref=([\w]+)\]', snap)
pc('click', blank_refs[0])
time.sleep(2)
# Editor opens at K53--K46/edit?isNew=true — ready for Save As
```

**Gotchas:**
- `File > New Dashboard` inside the editor navigates back to Library home (closes current dashboard). **Never use for batch creation** — use `goto` + the Create New flow above instead.
- After clicking "Blank Dashboard", the page navigates immediately. No separate "Create" button appears.
- When creating multiple dashboards in sequence, always call `goto` the Library URL first — do not rely on the "Go back to navigation" back-button (it may not appear or may be slow).

## Add a page

```bash
playwright-cli --raw eval '() => {
  document.querySelector(".item.btn.addPage").click();
  return "ok";
}'
# New page is automatically activated and becomes the current canvas
```

## Navigate between pages (edit mode)

The design-mode CONTENTS left-tree page rows are `div.item.unit > span.txt` (same DOM shape as the DATASETS panel). They navigate **only** via a trusted Playwright click on the row's `span.txt` (or snapshot ref) — pixel `mousemove/down/up` is silently ignored by the row handler, and `click <x> <y>` crashes the CLI. After switching, confirm via the selected `.item.unit` row (`current-display selected`) or `.macro-current-page-name`, **never** `document.title` (it lags until Save). Full mechanic + gotchas: [`../../interaction-skills/waits.md`](../../interaction-skills/waits.md) § "Library dashboard editor".

## Change visualization type

The "Visualization Options" button is hidden by default — hover over the visualization group to reveal it.

```bash
playwright-cli hover e<viz-group-ref>   # group "Visualization 1"
playwright-cli click e<viz-opts-ref>    # button "Visualization Options"
playwright-cli click e<change-viz-ref>  # menuitem "Change Visualization..."
playwright-cli click e<tab-ref>         # tab "Bar" | "KPI" | "Line" | "Pie" | "Map" | "More" | "Custom"
playwright-cli click e<subtype-ref>     # button "Vertical Bar Chart" etc.
```

> Sub-type inventory (Grid / KPI / Bar / Line / Pie / Map / More / Custom): see [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Visualization type inventory".

## Create a report first when you need a custom attribute set

When a dossier scenario needs a specific attribute (e.g. Customer with 50+ values) and no suitable report already exists in the target folder, create the report first via Library (Create New → Report → Blank Report), save it to the target folder, then use "Existing Dataset" in the dossier editor to select it.

```python
# Step 1 — create and save the report (see Library report-authoring.md)
pc('goto', f'{LIB_URL}/app')
# ... Create New → Report → Blank Report → add attribute + metric → Save As to folder

# Step 2 — back in the dossier editor, open Existing Dataset picker
pc('click', existing_dataset_btn_ref)
# Navigate folder tree → double-click target folder → click the report row → click Select
```

**Why:** The "Existing Dataset" picker only browses folder trees; it cannot browse by attribute. Building a dedicated report first is faster than hunting for a pre-existing one.

## Add data to a visualization

Double-click attributes/metrics in the Datasets panel to add them to the default slot.

```bash
# Open Datasets panel (left sidebar icon)
playwright-cli click e<datasets-ref>   # generic "Datasets" [cursor=pointer]

# Add attribute then metric (take fresh snapshot between — refs change after each add)
playwright-cli dblclick e<attr-ref>    # e.g. "Airline Name"
sleep 1
# Take fresh snapshot — refs changed
playwright-cli dblclick e<metric-ref>  # e.g. "Number of Flights"
```

> **Refs regenerate between binds** — take a fresh snapshot before each next double-click. Cross-surface rule: [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Binding rule".

## Selector creation is a 4-step recipe

> See [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface recipe and the verify-via-API rule.

**Library mapping:**
- Step 1 (Insert) — 5 subtypes via toolbar `authoring-toolbar-filter` submenu; see [`./selector-catalog.md`](./selector-catalog.md) § "Insert menu". Filter Panel sidebar specifics live in [`./filter-panel.md`](./filter-panel.md).
- Step 2 (Bind source) — pixel-mouse drag is canonical; see [`./selector-catalog.md`](./selector-catalog.md) § "Source binding". Search Box style specifics live in [`./search-box-selector.md`](./search-box-selector.md).
- Step 3 (Link targets) — `.btn-select-targets` + sequential pixel-click + Apply. Library does NOT auto-target on-page vizes in 26.07; see [`./selector-catalog.md`](./selector-catalog.md) § "Target binding".
- Step 4 (Verify) — `.btn-select-targets` is removed from the DOM after Apply persists; see [`./selector-catalog.md`](./selector-catalog.md) § "Has-targets indicator" and [`./dashboard-authoring/verification.md`](./dashboard-authoring/verification.md).

## Save As to a specific folder

Uses Ctrl+S for in-place save after the first Save As. First save requires the dialog:

### Finding the File menu ref

The File menu in the snapshot appears as a **child line** under a cursor=pointer parent:
```
- generic [ref=eXXXX] [cursor=pointer]:       ← parent container (empty label)
  - generic [ref=eYYYY] [cursor=pointer]: File ← THIS is the clickable File element
```

Pattern to find it in Python:
```python
def find_file_ref(snap):
    for l in snap.splitlines():
        if ': File' in l and 'generic' in l:
            refs = re.findall(r'\[ref=([\w]+)\]', l)
            if refs:
                return refs[-1]  # last ref on the line = the File element itself
    return None
```

**Do NOT** match on `generic \[ref=\w+\] \[cursor=pointer\]: File` with a regex — the element label text is on the same line but the `[cursor=pointer]` may not be. Use the line-text approach above.

### Save As flow

```python
# 1. Open File menu
file_ref = find_file_ref(snapshot())
pc('click', file_ref)
time.sleep(0.8)

# 2. Click Save As (label in accessibility tree is "Save As" — no ellipsis)
snap2 = snapshot()
save_as_refs = re.findall(r'generic \[ref=([\w]+)\]: Save As', snap2)
pc('click', save_as_refs[0])
time.sleep(2)

# 3. Fill name (default text is "New Dashboard")
snap3 = snapshot()
name_tb = re.findall(r'textbox \[ref=([\w]+)\]: New Dashboard', snap3)
pc('fill', name_tb[0], 'my-dashboard-name')

# 4. Save (folder remembers last location — no need to navigate if reusing same folder)
snap4 = snapshot()
save_btn = re.findall(r'button \"Save\" \[ref=([\w]+)\]', snap4)
pc('click', save_btn[0])
time.sleep(3)
# Page title changes to the new name — verify with snapshot
```

**Gotchas:**
- The accessibility tree label is `Save As` (no `...`). Regex `Save As\.\.\.` will not match.
- The "Save in:" row shows the last-used folder — it persists across dashboards in the same session. Confirm it shows the right folder before clicking Save.
- Name textbox default value is `New Dashboard`. Use `pc('fill', ref, name)` to replace it (no need to triple-click or Ctrl+A).

**Shortcut:** Recent folders appear as direct clickable options in the Save in: dropdown (e.g., "dashboard", "report", "My Reports"). Click directly to skip double-click navigation.

## Prompt panel on first run after Save As

> See [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md) for the cross-surface rule (Save As preserves prompt configuration; the dashboard re-presents the prompt panel on first run).

<!-- TODO: re-verify Library 26.06 mechanics — selector ref naming and "Run Dashboard" button surface for Library-saved dashboards have not been captured in a session yet. Behavior is server-side, so the rule is expected to apply, but per-build evidence is missing. -->

## Evidence

Session 2026-04-25 — `airline-viz-dashboard` (ID: 096CC744F642E7EEF93D68A4E3C5DBE5) saved to MicroStrategy Tutorial > Shared Reports > _strategy-test > dashboard. 14 pages, one per visualization type, all using `airline dataset with filter`.

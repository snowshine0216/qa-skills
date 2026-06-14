**Purpose:** Library 26.07 — multi-select, Group operation, group-as-unit gestures, per-widget membership checks, and the two product gates (responsive-layout, nested groups) that bound what can be authored.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./layout-modes.md](./layout-modes.md), [./panel-stack.md](./panel-stack.md), [./verification.md](./verification.md), [../../../interaction-skills/mstrmojo-events.md](../../../interaction-skills/mstrmojo-events.md)

> **Pre-requisite:** Group operations require the page (or child panel) to be in free-form layout — see [`./layout-modes.md`](./layout-modes.md) § "Responsive (Automatic) layout does NOT support grouping".
## Whole-group Copy/Duplicate dispatches via the existing EnumCopyMoveTypes.MIXED (===3) copy-type with an isGroupCopy:true options flag — there is NO dedicated GROUP copy-type enum value.

```text
// copyGroupUnits(...) ends with: this.copyMoveUnitContainerList(members, dest, destKey, layoutKey, false, AI.MIXED, {isGroupCopy:true, copiedGroupName, ...});
// Enum: mstrmojo.vi.models.EnumCopyMoveTypes = { FIELD:0, VIS:1, PANELSTACK:2, MIXED:3, SELECTOR:4 }  // no GROUP key
// Live probe (instance-override copyMoveUnitContainerList, then Copy to>New Page): dispatchTypeArg=3 name=MIXED isGroupCopy=true unitCount=5
// isCopyTypeMatched(defn, expected, copyType): when copyType===MIXED it per-unit resolves getCopyMoveType(defn.t)
```

Why: Confirms (engine-level) that group copy reuses the heterogeneous MIXED dispatch and signals group-ness only via the isGroupCopy options flag — guards against a regression that would add a separate GROUP enum value, and gives a model-layer oracle (controller copyMoveUnitContainerList 6th arg) for any future group-copy dispatch-type assertion.
Evidence: scenario-38 internal engine check on QA-BCED4819-TestBench page 7.1 (G7_1 page-level with-selector freeform group). Static source read + live runtime probe of the RW layout controller (window.mstrmojo.all['mstr77']).
## Copy engine builds a source-to-destination key map (minified local var AO) AS it walks the copy loop: AO[BD.k]=A3 per source unit (BD.k=source key, A3=newly minted dest node key), then consults AO afterward to remap selector targets (getAddCtrlTargetAction(BK,AO[BP],...)) and vis-as-filter associations.

```text
var A8=[],AO={}; for(var A7=0;A7<AB.length;A7++){var BD=AB[A7]; /* createNewVizNode|createNewControlNode|createNewFieldNode -> A3=BA.k */ Ak.preservedLayout[A3]=A2[BD.k]; AO[BD.k]=A3;} /* then: if(AO.hasOwnProperty(BP)){A6.getAddCtrlTargetAction(BK,AO[BP],null,BH,true)} */
```

Why: Gives a model-layer oracle for the P1 invariant 'copy engine builds a source-to-destination key map as it walks the copy loop'. The map is the minified local AO; it is built one entry per loop iteration keyed on source unit key (BD.k) mapped to the freshly minted destination node key (A3), and is the data structure used to remap intra-group selector targets and vis-as-filter associations to the COPIED members (not the originals). Live MIXED(3)/isGroupCopy=true/5-unit Copy-to-New-Page reconstructed all 5 src->dest pairs positionally (one createNew*Node per source unit, by per-type dispatch: VIS->createNewVizNode, SELECTOR->createNewControlNode, FIELD(IMAGE/TEXT/HTML)->createNewFieldNode). Symbol AO is build-minified and may differ across builds; the invariant is the per-iteration source-key->dest-key entry, not the literal name.
Evidence: Static read + live runtime probe of the RW layout controller (window.mstrmojo.all['mstr77'].model) on QA-BCED4819-TestBench page 7.1, mixed-type group G7_1. Read copyMoveUnitContainerList source (10986 chars) and instrumented the copy loop, then triggered the real Copy to -> New Page on G7_1.
## Whole-group same-page (This Page) Copy applies a flat 20px x/y offset, and that offset is applied AFTER insertion (in onUnitsCreated, NOT to _preservedLayout before insertion). copyGroupUnits computes var Ah = (destPanel===srcPanel && (destLayout===curLayout||null)) ? 20 : 0; cross-page copy gets 0. _preservedLayout is assigned to the new box BEFORE insert carrying the SOURCE's un-offset coords, then CONSUMED/cleared to undefined by deferredInsertUnit; the 20px is then added post-insert via the onUnitsCreated->v(panel,units,name,node,Ah) callback.

```text
const c=window.mstrmojo.all['mstr77']; Function.prototype.toString.call(c.copyGroupUnits); // 'var Ad=Ab===Aa.k&&(Aj===Ae||Aj===null);var Ah=Ad?20:0; ... onUnitsCreated:function(Ar,Ap,An){var Aq=v(Ap,An,Ag,Ak.node,Ah);...}'. Live order via wrapping copyMoveUnitContainerList+deferredInsertUnit+onUnitsCreated: 5x deferredInsertUnit(pre _preservedLayout=source-coords / post _preservedLayout=undefined) THEN onUnitsCreated (units' _preservedLayout already undefined before AND after v). Visible result: duplicate group lands at exactly dx=+20,dy=+20.
```

Why: Refines the existing 'Layout mode governs duplicate placement, not a literal 20px offset' note (which reported +16..+468px for INDIVIDUAL-widget duplicates): for a WHOLE-GROUP same-page Copy the offset IS a flat 20px, gated on the same-source-panel+same-layout predicate, and applied AFTER insertion (post-insert in onUnitsCreated), never to _preservedLayout before insertion. _preservedLayout is a transient per-op scratch field (undefined at rest) that is consumed/cleared during insert. Gives the model-layer oracle (mstr77.copyGroupUnits Ah ternary; _preservedLayout lifecycle) for any future before/after-insert offset-timing assertion without saving.
Evidence: scenario-44 internal engine check on QA-BCED4819-TestBench page 7.1 (G7_1 page-level with-selector freeform group), 26.07 tec-l-1183620. Static source read of controller mstr77 + live instrumented Duplicate (this-page copy) with restore() + Undo; not saved.
## Copy Group -> new destination container sets the destination panel to free-form (isManualMode) BEFORE inserting units: onPanelCreated sees manual=false, onUnitsCreated sees manual=true.

```text
c.copyMoveUnitContainerList=function(b,d,dk,lk,mv,ct,o){ if(o&&o.isGroupCopy){ const w={...o}; w.onPanelCreated=p=>{rec('panelCreated',p.isManualMode());o.onPanelCreated&&o.onPanelCreated(p)}; w.onUnitsCreated=(u,p,n)=>{rec('unitsCreated',p.isManualMode());o.onUnitsCreated&&o.onUnitsCreated(u,p,n)}; return orig.call(this,b,d,dk,lk,mv,ct,w);} }
```

Why: Gives a model-layer oracle for the free-form-before-insert ordering invariant on group copy. The onUnitsCreated callback itself relies on As.isManualMode() being true to call buildBoxLayout, so the layout flip MUST precede insertion. NOTE: page-level G7_1 has no literal 'New Panel' destination (that is panel-stack only); the equivalent fresh-container destination is 'New Page' -> same copyMoveUnitContainerList new-container branch.
Evidence: Instrumented mstrmojo.all['mstr77'].copyMoveUnitContainerList on QA-BCED4819-TestBench p7.1 (G7_1, page-level with-selector freeform group) to wrap the isGroupCopy options' onPanelCreated/onUnitsCreated hooks, then triggered the real group-level Copy to -> New Page. Captured: onPanelCreated => destPanel.isManualMode()===false, unitCount 0; onUnitsCreated => SAME destPanel.isManualMode()===true, unitsArg 5. dispatchCopyType===3 (MIXED), isGroupCopy true. After op destPanel manual=true, page count 26->27. ONE undo restored to 26.
## Copy Group target remapping runs strictly AFTER the copy loop completes, consuming the FINAL source->dest key map (P1 invariant). The remap getAddCtrlTargetAction fires only after the last createNew*Node of the loop.

```text
const c=window.mstrmojo.all['mstr77']; const ds=c.getDataService(); /* instance-copy wrap (own props, NOT proto): */ ['createNewVizNode','createNewControlNode','createNewFieldNode'].forEach(n=>{const o=Object.getPrototypeOf(c)[n]; c[n]=function(...a){LOG('node:'+n);return o.apply(this,a)};}); const oa=Object.getPrototypeOf(ds).getAddCtrlTargetAction; ds.getAddCtrlTargetAction=function(...a){LOG('remap');return oa.apply(this,a)}; /* then real Copy to->New Page on G7_1; un-wrap via delete c.<m>/delete ds.<m> */
```

Why: Gives a runtime ordering oracle for the P1 invariant 'target remapping runs after the copy loop using the final key map'. Live timeline on G7_1: createNewVizNode -> createNewControlNode -> 3x createNewFieldNode (the 5-member copy loop, CONTIGUOUS) THEN getRemoveCtrlTargetAction THEN getAddCtrlTargetAction (the remap) at the tail. createNew*Node lives on the controller (mstr77) proto; getAddCtrlTargetAction/getRemoveCtrlTargetAction live on the data-service proto (c.getDataService(), constructor 'Constr'). A6 in copyMoveUnitContainerList source = AD.getDataService(). MUST wrap as instance copies (own props shadowing proto) so other lanes/objects sharing the proto are unaffected; delete to un-wrap. Static source ordering corroborates: AO-build for-loop (idx ~8676) precedes BJ.forEach remap (idx 8973) which calls getAddCtrlTargetAction(BK,AO[BP]) (idx 9094).
Evidence: scenario-54 internal engine check on QA-BCED4819-TestBench page 7.1 (G7_1 page-level with-selector mixed-type freeform group, 5 members). Live instrumented Copy Group -> New Page with instance-only wrappers; restored via Undo; not saved. 26.07 tec-l-1183620.
## P1 re-verified (xverify-0613b): Copy Group -> new destination container creates the panel, FLIPS it to free-form (isManualMode) BEFORE inserting units (onPanelCreated manual=false, onUnitsCreated manual=true) via copyMoveUnitContainerList isGroupCopy options' hooks; dispatchType=3(MIXED), unitCountArg=5. Stays correct in this build.

```text
const c=window.mstrmojo.all['mstr77']; const orig=Object.getPrototypeOf(c).copyMoveUnitContainerList; c.copyMoveUnitContainerList=function(b,d,dk,lk,mv,ct,o){ if(o&&o.isGroupCopy){const w={...o}; const op=o.onPanelCreated, ou=o.onUnitsCreated; w.onPanelCreated=p=>{LOG('panelCreated',p.isManualMode()); op&&op.apply(this,arguments)}; w.onUnitsCreated=(u,p,n)=>{LOG('unitsCreated',p.isManualMode()); ou&&ou.apply(this,arguments)}; return orig.call(this,b,d,dk,lk,mv,ct,w);} return orig.call(this,b,d,dk,lk,mv,ct,o);}; /* trigger group Copy to->New Page (page-level = New Page, no literal New Panel); un-wrap via delete c.copyMoveUnitContainerList -> reverts to proto */
```

Why: Confirms the create-then-configure(free-form)-then-insert ordering invariant for whole-group copy is unchanged in the 26.07 xverify-0613b build, and that the instance-only own-property shadow un-wraps cleanly (c.copyMoveUnitContainerList===proto after delete) so concurrent lanes sharing the controller proto are unaffected. Page-level G7_1 has no literal New Panel destination; New Page is the fresh-container equivalent that routes the same new-container branch.
Evidence: scenario-64 internal engine check on QA-BCED4819-TestBench page 7.1 (G7_1 page-level with-selector mixed-type freeform group, 5 members), 26.07 tec-l-1183620, xverify-0613b run w1.
## Copy Group to an EXISTING other-chapter destination wraps all members in a single FRESH 'Group Copy' node on the destination chapter (NOT scattered flat) — DC-01 confirmed.

```text
edge-click contextmenu on group container -> hover '.mstrmojo-ui-Menu-item' text 'Copy to' -> pixel-click the existing other-chapter name (e.g. 'Group Move To'); verify dest: [...document.querySelectorAll('.mstrmojo-GroupContainer')].filter(g=>g.parentElement?.classList?.contains('mstrmojo-GroupContainer')&&g.offsetHeight>0).length increases by 1 and the new group has htmls:1 (distinguishes from a no-HTML pre-existing dest group)
```

Why: DC-01 datapoint: the existing-chapter Copy Group destination (server macroCopyUnit path, no onUnitsCreated client callback observed) still produces a real group wrapper. Distinguishes existing-chapter destination from New Page/New Chapter destinations and confirms the group-wrapper invariant holds across destination types in 26.07. Future runs can assert the LAYERS 'Group Copy' node + 5 children rather than counting flat units.
Evidence: On QA-BCED4819-TestBench p7.1 (G7_1 page-level with-selector mixed-type freeform group, 5 members) drove the group edge-click contextmenu -> Copy to -> existing OTHER chapter 'Group Move To' (chapter 8, distinct from source chapter 7 'Group Copy To'). Editor auto-navigated to dest chapter page 8.1. DOM probe: visible nested .mstrmojo-GroupContainer count went 1 (baseline) -> 2; the new group carried all 5 member types (vib1 filters1 texts1 htmls1 images1). LAYERS tree on 8.1 showed a fresh folder node 'Group Copy' wrapping exactly the 5 copies (HTML Container 1 copy, Text 1 copy, Image 1 copy, Region, Visualization 1 copy), sibling to the pre-existing 'Group'. Model probe (instance-wrapped controller.copyMoveUnitContainerList): typeCode=3 MIXED, isGroupCopy=true, copiedGroupName='Group Copy', unitCount=5, layoutKey=W6515EBAD991144C7A937F65D4C343A8B (a dest-chapter layout).
## A two-member viz+selector-ONLY group (no field box) copies correctly via Copy Group -> New Page: both members land in a fresh group and the in-group selector remaps to the CO-COPIED viz (tks rewritten to the copied grid key), original binding untouched, no stale-ref leak.

```text
Multi-select viz (plain MouseEvent) + selector (ctrlKey MouseEvent) -> contextmenu Group -> edge-click contextmenu on .mstrmojo-GroupContainer (parent also GroupContainer) -> hover 'Copy to' -> click 'New Page'. Verify on dest: copySel.defn.tks === copiedViz.boxContent.k && !JSON.stringify(copySel.defn).includes(OLD_KEY) && origSel.defn.tks===OLD_KEY (origUntouched). Controller mstr77.copyMoveUnitContainerList dispatch: type=3(MIXED), isGroupCopy=true, copiedGroupName='Group Copy', unitCount=2.
```

Why: Existing groups.md / relocation.md evidence covered the 5-member mixed G7_1 group; this confirms the minimal 2-member (viz+selector, no FIELD member) group also drives copyGroupUnits (not copyMultiSelectFields) and the co_copied=true remap path remaps tks to the copied grid. Closes the P1 invariant for the smallest with-selector group config and shows the with-selector page-level group menu = Ungroup|Duplicate|Copy to|z-order (no Move to, per GAP-2607-GROUP-MOVE-TO).
Evidence: scenario-97 xverify-0613b lane w5, QA-BCED4819-TestBench page 1.3 Page · Freeform Layout, 26.07 tec-l-1183620
## Selector+field-box-only group (no viz member) copies cleanly via Copy Group -> New Page: both members land with fresh IDs in a user group on the new page, vizCount=0

```text
Multi-select filter (plain MouseEvent) + text (ctrlKey MouseEvent) -> contextmenu 'Group' -> edge-click contextmenu on .mstrmojo-GroupContainer -> hover 'Copy to' -> click 'New Page'. Verify on dest: group filterCount=1, textCount=1, vizCount=0, fresh IDs (originals absent). Controller dispatch: type=3(MIXED), isGroupCopy=true, unitCount=2.
```

Why: Confirms the BCED-4819 P1 invariant for the selector+field-box-only group config (no viz). Closes scenario-99. The with-selector group menu still has no Move to (GAP-2607-GROUP-MOVE-TO). Copy Group undo is atomic (1 step removes Page 1). Complements scenario-97 which covered viz+selector-only; together they span all 2-member group configs.
Evidence: Built a 2-member group (E/V FilterBox mstr1362 + VITextBox mstr1597, no viz) on page 7.1 of QA-BCED4819-TestBench via multi-select + Group context menu. Edge-click + contextmenu dispatched on group -> hover Copy to -> click New Page. Result: page count 26->27, Page 1 created, group on dest contains filterCount=1 (mstr2070 fresh), textCount=1 (mstr2149 fresh), vizCount=0. Originals absent from dest. 1 undo removed Page 1, restoring to 26 pages.
## Free-form group-membership detection runs in controller selectVIUnit and is GATED by the free-form (manual-mode) predicate: parent.isManualMode() must be true BEFORE getParentGroup() is called to resolve the unit's owning group.

```text
const c=window.mstrmojo.all['mstr77']; /* selectVIUnit source: var Gg=mstrmojo.all[Gh],GY=Gg&&Gg.parent,Ge=GY&&GY.isManualMode(); ... if(Ge&&!mstrApp.isLayoutModePreview()){Gi=Gg.getParentGroup();} if(Gi){Gi.panel.groupTreeLayoutConfig.selectGroup(Gi);...} */ /* Live ordered probe (instance-shadow selectVIUnit + parent.isManualMode + member.getParentGroup): selectVIUnit(mstr850) -> parent.isManualMode()===true -> getParentGroup() resolved groupKey 79506EC5... . Un-wrap via delete on each instance prop -> ===proto. */
```

Why: Confirms the P1 invariant 'free-form group-membership detection uses the free-form predicate path' on 26.07: the engine resolves a unit's group membership (getParentGroup) only when the owning panel's isManualMode() free-form predicate returns true; in a responsive/automatic panel the predicate is false and getParentGroup is never reached on this path. Gives a model-layer ordering oracle (selectVIUnit -> isManualMode -> getParentGroup) for any future membership-detection / group-selection assertion without saving. Symbols (Gg/GY/Ge/Gi) are build-minified; the invariant is the predicate-then-lookup ordering, not the literal names.
Evidence: scenario-103 internal engine check on QA-BCED4819-TestBench page 7.1 (G7_1 page-level with-selector mixed-type freeform group, 5 members), 26.07 tec-l-1183620, xverify-0613b lane w5. Static source read of controller mstr77.selectVIUnit + live instance-only-shadow instrumentation; restored to proto, no save.
## Copy Group -> New Page on a no-selector group whose direct member is a Panel Stack copies the panel stack as ONE intact member (top-panel-selector + tab strip + inner DocPanel/grid, fresh ids) alongside the sibling viz copy; the stack is NOT flattened, not split, and no inner group is introduced.

```text
const ug=[...document.querySelectorAll('.mstrmojo-GroupContainer')].filter(g=>g.parentElement?.classList?.contains('mstrmojo-GroupContainer')&&g.offsetHeight>0)[0]; const splitter=ug.querySelector(':scope > .mstrmojo-GroupContainer-SplitterHost')||ug.querySelector('.mstrmojo-GroupContainer-SplitterHost'); Array.from(splitter.children).filter(c=>c.id).map(c=>({id:c.id,isVIBox:c.classList.contains('mstrmojo-VIBox'),isPanelStack:c.classList.contains('mstrmojo-PanelStackBox')}))
```

Why: Confirms the BCED-4819 group-copy invariant holds for the viz+panel-stack member shape (not just the 5-member mixed G7_1 group): the panel stack rides through copyGroupUnits as a single PANELSTACK-typed member inside the MIXED dispatch, preserving its internal panel structure. Future runs verifying group-with-panel-stack copy can assert directMemberCount and panelStacksInGroup=1 rather than counting flattened descendant VIBoxes (which double-count the inner grid).
Evidence: scenario-100 xverify-0613b lane w3 on QA-BCED4819-TestBench page 1.3 (free-form): built a fresh no-selector user group = page viz (mstr854) + page-level Panel Stack (mstr1387, top-panel-selector). Group direct members via SplitterHost walk = [VIBox, PanelStackBox], nestedGroupsInside=0. Triggered group edge-click contextmenu -> Copy to -> New Page. On the new 'Page 1' the copied group had exactly 2 direct members: a fresh VIBox (mstr2331) and a fresh PanelStackBox (mstr2508, top-panel-selector, tab strip + 1 DocPanel + 1 inner grid). panelStacksInGroup=1, nestedGroupsInside=0. LAYERS rendered 'Group Copy > {Panel Stack 1 copy > Panel 1 > Visualization 1, Visualization 1 copy}'. Original stack mstr1387 untouched on source page. 1 undo removed the new page atomically (27->26); 2 more undos removed Group then Panel Stack insert; never saved.
## Whole-group Copy (k members) emits exactly k per-member createNew*Node copy actions and submits them in a SINGLE batch via one data-service submitUpdates(actionsArray) call (taskProc round-trip = RWExecute) — never k separate submits.

```text
const c=window.mstrmojo.all['mstr77']; const ds=c.getDataService(); /* instance-shadow (own props, NOT proto): */ ['createNewVizNode','createNewControlNode','createNewFieldNode'].forEach(n=>{const o=Object.getPrototypeOf(c)[n]; c[n]=function(...a){LOG('node:'+n);return o.apply(this,a)};}); const su=Object.getPrototypeOf(ds).submitUpdates; ds.submitUpdates=function(acts,t,A){LOG('submit n='+(Array.isArray(acts)?acts.length:1));return su.apply(this,arguments)}; /* then group Copy to->New Page on G7_1; un-wrap via delete c.<m> / delete ds.<m>. Oracle: nodeCalls===5 (== member count k) AND submitUpdates fired exactly ONCE with isArray actions (actionCount 28 = full action set incl per-member inserts + layout + selector-target remap, all in one batch). The taskProc leaf is data-service rwExecute (taskId 'RWExecute'); submitUpdates is the single batch entry that routes to it once.
```

Why: Gives the model-layer oracle for the BCED-4819 P2 invariant 'group copy of k units = exactly k copy actions in a single batch update'. The single-submit invariant guards against a regression that would fan out per-member submits (k taskProc round-trips). submitUpdates is the batch boundary; rwExecute(taskId:RWExecute) is the network leaf. Wrap as instance-only own-property shadows so concurrent lanes sharing the controller/data-service proto are unaffected; delete to un-wrap. Symbols are build-minified; the invariant is nodeCalls===k AND one submitUpdates(array), not the literal names.
Evidence: scenario-140 internal engine check on QA-BCED4819-TestBench page 7.1 (G7_1, page-level with-selector mixed-type freeform group, 5 members), 26.07 tec-l-1183620, xverify-0613b lane w4. Instance-only-shadow instrumented controller mstr77 (createNewVizNode/createNewControlNode/createNewFieldNode + copyMoveUnitContainerList) and its data-service c.getDataService() (Constr proto: submitUpdates/rwExecute/submitCmd), then drove the real group edge-click contextmenu -> Copy to -> New Page. Recorded timeline: ONE copyMoveUnitContainerList(ct=3 MIXED, isGroupCopy=true, copiedGroupName='Group Copy', unitCount=5) -> exactly 5 createNew*Node copy actions (createNewVizNode x1, createNewControlNode x1, createNewFieldNode x3, contiguous, one per source member) -> ONE submitUpdates(actionCount=28, isArray=true). rwExecute and submitCmd recorded 0 separate calls. Page count 39->40 (new 'Page 1' under Group Copy To); ONE undo restored 39; un-wrapped all 7 shadows back to proto (===proto); never saved.
## Copy Group on a page-level with-selector group mints a NEW group identity 'Group Copy' (distinct from source 'Group'); the copied group's Info/Layers identity reflects the NEW identity, never the source. Scenario step says 'New Panel' but page-level groups have NO New Panel destination - New Page is the fresh-container equivalent.

```text
instance-shadow mstr77.copyMoveUnitContainerList -> on group Copy to->New Page captured isGroupCopy=true, dispatchType=3(MIXED), unitCount=5, copiedGroupName='Group Copy'. LAYERS dest node='Group Copy' with members 'HTML Container 1 copy / Text 1 copy / Image 1 copy / Region / Visualization 1 copy'; copied selector mstr1833 tks remapped to co-copied grid (W03335962...), srcid preserved (8D679D4B...). Source group on 7.1 unchanged ('Group'). Copy-to submenu = 7.2 Panel / New Page / chapter names / New Chapter - NO New Panel.
```

Why: Confirms the BCED-4819 P2 state-diff invariant (copied group reflects new identity, not source) holds in the xverify-0613b build, and re-documents that a 'Copy Group -> New Panel' spec step maps to 'New Page' for page-level groups (New Panel is panel-stack-only). Future runs verifying copied-group identity can assert copiedGroupName='Group Copy' + LAYERS 'Group Copy' node rather than reading dashboardGroups (which stays undefined on this path).
Evidence: scenario-125 xverify-0613b lane w1, QA-BCED4819-TestBench page 7.1 (G7_1 page-level with-selector 5-member freeform group), 26.07 tec-l-1183620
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

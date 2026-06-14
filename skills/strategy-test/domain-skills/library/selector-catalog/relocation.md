**Purpose:** Library 26.07 — relocating and copying any selector subtype: Duplicate / Copy To / Move (all on the `[aria-label="Context Menu"]` hover-button), the target- and format-preservation rules, re-find-by-trait, the FilterBox-scoped has-targets check, layout-mode placement, and transient-error retry.
**Related:** [../selector-catalog.md](../selector-catalog.md), [./advanced-subtypes.md](./advanced-subtypes.md), [../dashboard-authoring/panel-stack.md](../dashboard-authoring/panel-stack.md), [../dashboard-authoring/information-window.md](../dashboard-authoring/information-window.md)
## Copy to an existing different chapter (E/V FilterBox page-level) completes cleanly with no server error in 26.07 — defect 5986 confirmed fixed

```text
const fb = document.querySelector('.mstrmojo-FilterBox'); fb.querySelector(':scope > [aria-label="Context Menu"]').click(); // then find menu item 'Copy to' and hover, then click chapter name via .mstrmojo-ui-Menu-item framework click
```

Why: Defect 5986 was a server invalid argument error on Copy-to-existing-chapter for E/V FilterBox page-level selectors. This run confirms the operation succeeds cleanly. Also: Undo toolbar button is .item.btn.undo (not .mstr-nav-icon[aria-label=Undo]); Ctrl+Z is a no-op in this editor.
Evidence: Opened Context Menu on S1_1 (E/V FilterBox, page-level, 1.1 Page Auto, Chapter 1 Element/Value Filter). Hovered Copy to submenu. Clicked 'Attribute / Metric Selector' chapter (Chapter 2) as destination. Editor navigated to 2.1 Page Auto with the copied FilterBox born un-targeted (Select Target button visible). No server error, no JS exception, no alert toast. Defect 5986 (server invalid argument on copy-to-existing-chapter) confirmed FIXED. Undo via .item.btn.undo click removed the copy and navigated back to 1.1 Page Auto.
## Selector target binding is readable in the model as defn.tks (W-key string); Copy-to-New-Page for a lone selector clears defn.tks to '' (no stale source-target leak), confirming defect-5982 fixed.

```text
const fb=[...document.querySelectorAll('.mstrmojo-FilterBox')].find(v=>v.offsetHeight>0); const w=window.mstrmojo.all[fb.mstrmojoId]; const tks=w.defn.tks; // '' => target cleared; equals source W-key => TARGET_LEAK
```

Why: Gives a model-state (not visual-only) oracle for selector target-reference assertions in 5982 silent state-diff scenarios. defn.tks is the canonical committed-target key; an empty tks on a copy is the born-un-targeted signal at the model layer, and a copy whose tks still matches the source key would be a real target-leak defect.
Evidence: On QA-BCED4819-TestBench page 1.1 Page Auto, resolved the E/V FilterBox model via window.mstrmojo.all[domNode.mstrmojoId]. The selector's committed target reference lives in defn.tks (a single W-key string). Source S1_1 (Region) had tks='W29941D77FE2C45D0960E2788DB2B6D61' (the V1_1/SourceGrid target). After Copy to -> New Page (lone selector, target NOT co-copied), the copied selector's defn.tks was '' (empty string) and defn.dsTks ''; defn.srcid was preserved (8D679D4B...). LEAK check (copy.tks === source.tks) = false; CLEARED = true. Visual Select Target affordance (.btn-select-targets present) matched the model state. No JS exceptions on window error/unhandledrejection listeners.
## C1 control re-verified in 26.07 (xverify-0613b): lone-selector Copy-to-New-Page lands born un-targeted (defn.tks='') with no false broken-ref firing — defect-5982 stays fixed.

```text
const fb=[...document.querySelectorAll('.mstrmojo-FilterBox')].find(v=>v.offsetHeight>0); const w=window.mstrmojo.all[fb.mstrmojoId]; const tks=w.defn.tks; // ''=>born un-targeted (CORRECT); ===source W-key => TARGET_LEAK
```

Why: Confirms the C1 association-parity gate must NOT fire when co_copied=false (lone selector). The empty defn.tks is the model-layer born-un-targeted signal; the Select Target affordance and srcid-preservation are expected, not a defect. Guards against a false C1_FALSE_FIRE in future silent state-diff runs.
Evidence: scenario-84 C1 CONTROL on QA-BCED4819-TestBench page 1.1 Page Auto. Source S1_1 (E/V FilterBox, Region) defn.tks=W29941D77FE2C45D0960E2788DB2B6D61 (V1_1 target). Right-click S1_1 -> Context Menu hover-button -> Copy to -> New Page (no target co-copied). Editor auto-navigated to new Page 1. Copied selector (mstr1541) model state: defn.tks='' (empty), defn.dsTks='', defn.srcid preserved (8D679D4B...). BORN_UNTARGETED=true, TARGET_LEAK=false. Select Target affordance (.btn-select-targets) present and expected; no broken-reference/error/invalid indicator on widget; zero uncaught JS exceptions on window error/unhandledrejection listeners; no mojoAlert. Gate stayed CLOSED. Undo via .item.btn.undo removed the copy and reverted to 1.1 Page Auto; not saved.
## Defect 5983 confirmed FIXED: Copy-to into a panel-stack child panel succeeds — copy lands in correct container, srcid preserved, target tks cleared to '' (no leak), original binding untouched.

```text
const psBox=document.querySelector('.mstrmojo-PanelStackBox'); const all=window.mstrmojo.all; const regions=Object.entries(all).filter(([k,m])=>m&&m.defn&&m.defn.n==='Region'&&/^\*lK36\*kW/.test(k)).map(([k,m])=>({k:k.slice(0,30),srcid:m.defn.srcid,tks:m.defn.tks})); // copy.tks==='' && copy.srcid===src.srcid && copy.tks!==src.tks  ==> preserved+no-leak
```

Why: Gives a model-state oracle for 5983/5982: distinct-persisted-key counting (/^\*lK36\*kW/) de-duplicates the mstrNNNN runtime aliases that linger in window.mstrmojo.all after Undo, so 'copy removed' is verifiable even though stale aliases persist. Confirms the C1 lone-selector born-un-targeted invariant gate (co_copied=false → no defect) and that Copy-to from an in-panel-stack child selector is panel-context-scoped to 'New Panel' only.
Evidence: On QA-BCED4819-TestBench page 1.2 Panel Auto, S1_2 (E/V FilterBox 'Region', mstr1403) lives inside a 2-child-panel DocPanelStack. Context Menu hover-button → Copy to → submenu offered exactly one destination: 'New Panel' (panel-context-scoped, no page/chapter entries). Clicking New Panel created a new child panel holding a copy. Read both selectors via window.mstrmojo.all: ORIGINAL kept srcid=8D679D4B... and tks=WB254FCCD9... (target preserved); COPY (kWBB7E0586...) had srcid=8D679D4B... (source preserved) and tks='' (born un-targeted, cleared, NOT leaked). leaked=false, srcidPreserved=true, both mounted inStack=true. No JS exceptions (window.error/unhandledrejection sentinel empty), no mojoAlert. Undo via .item.btn.undo restored to 1 persisted Region selector with original tks intact.
## Selector copy/move dispatch lives in mstrmojo.vi.models._UnitActions.getCopyMoveType(unitType); EnumRWUnitType.SELECTOR(111) maps to mstrmojo.global.$ENUM_COPY_MOVE_TYPES.SELECTOR(4).

```text
const UA=mstrmojo.vi.models._UnitActions, E=mstrmojo.EnumRWUnitType, V=mstrmojo.global.$ENUM_COPY_MOVE_TYPES; UA.getCopyMoveType(E.SELECTOR)===V.SELECTOR; // true. Source: function k(x){if(x===n.PANELSTACK)return v.PANELSTACK; if(x===n.SELECTOR)return v.SELECTOR; return G(x)?v.FIELD:v.VIS;} ; UA.isCopyTypeMatched({t:E.SELECTOR},V.SELECTOR,V.MIXED)===true
```

Why: Gives a model-layer oracle for selector copy/move type-dispatch assertions without driving the Copy To UI: $ENUM_COPY_MOVE_TYPES = {FIELD:0, VIS:1, PANELSTACK:2, MIXED:3, SELECTOR:4}. isCopyTypeMatched(unit, expectedType, MIXED) routes through getCopyMoveType, so a SELECTOR unit matches the SELECTOR member and a GRID unit does not.
Evidence: scenario-36 internal engine check on QA-BCED4819-TestBench (tec-l-1183620, 26.07). Read-only eval of mstrmojo client internals; no DOM mutation, no save.
## Copy engine routes selector units through the control-creation path (copyControlUnit/createNewControlNode, category SELECTOR=4), never the field path (copyFieldBox/createNewFieldNode, category FIELD)

```text
const w=window.mstrmojo.all[fb.mstrmojoId]; const proto=Object.getPrototypeOf(w.model); proto.copyControlUnit.toString(); // ...copyMoveUnitContainer(H,F,G,E,false,A.SELECTOR); proto.getCopyMoveType.call(w.model,111) === '4' (SELECTOR copy-move type); widget getUnitType()=this.defn.t=111
```

Why: Gives a model-layer oracle to prove selector Copy/Duplicate/Move dispatch through the control family (copyControlUnit/createNewControlNode) and never the field family (copyFieldBox/createNewFieldNode). Wrap proto.copyControlUnit + proto.copyFieldBox before a live Copy-To to assert path parity without saving.
Evidence: On QA-BCED4819-TestBench page 1.1 Page Auto, the document model (window.mstrmojo.all[fb.mstrmojoId].model) exposes TWO parallel copy/relocate dispatch families. getCopyMoveType(x): if x===n.SELECTOR returns v.SELECTOR(=4), else falls through to FIELD or VIS. addDupCopyMoveMenuItems switch routes case B.SELECTOR -> duplicateControlUnit, case B.FIELD -> duplicateFieldBox. copyControlUnit() = function(H,F,G,E){this.copyMoveUnitContainer(H,F,G,E,false,A.SELECTOR);}; copyFieldBox() preserves _preservedLayout then calls copyMoveUnitContainer(...,v.FIELD). createNewControlNode sets H.t=B.SELECTOR + H.ck/H.ckey (control-key context); createNewFieldNode sets AA.v (a value) + AA.nk. Instrumented all engine fns and triggered live Copy to -> New Page on S1_1: copyControlUnit=1, copyFieldBox=0, createNewControlNode=1, createNewFieldNode=0, copyMoveUnitContainerList category arg='4'(SELECTOR). Copied selector landed with t=111, ct='1', srcid preserved (8D679D4B...), tks='' (born un-targeted). No JS exception, no mojoAlert. Undo via .item.btn.undo removed the New Page copy.
## Copy-to-New-Page on a lone E/V selector mints a NEW control node: defn.t=111 (SELECTOR), a freshly composed record-separator-delimited defn.ck context (category 1 + nodeKey + controlKey) and a brand-new defn.ckey distinct from the source's; srcid preserved, tks cleared to empty string.

```text
const fb=[...document.querySelectorAll('[class*=mstrmojo-FilterBox]')].find(v=>v.offsetHeight>0); const d=window.mstrmojo.all[fb.mstrmojoId].defn; const segs=d.ck.split(String.fromCharCode(30)); // copy: d.t===111 && segs.length===3 && segs[2]===d.ckey && d.ckey!==SRC_CKEY && d.srcid===SRC_SRCID && d.tks===''
```

Why: Gives a model-layer oracle for the P1 'created control node carries SELECTOR type + composed key context + generated control key' invariant: defn.ck is a U+001E (record-separator, charCode 30) delimited triple whose 2nd and 3rd segments are regenerated per copy (so ckey is a NEW W-key equal to ck segment 3, not the source's), proving the engine MINTS a control key rather than cloning it. createNewControlNode (not createNewFieldNode) builds it. Pair with the copyControlUnit/copyFieldBox wrap to assert control-vs-field path parity without saving.
Evidence: scenario-41 P1 engine control on QA-BCED4819-TestBench (tec-l-1183620, 26.07), page 1.1 Page Auto. Read source S1_1 (E/V FilterBox, Region, mstr3523) defn then triggered Copy to -> New Page via the [aria-label='Context Menu'] hover-button (Copy to submenu correctly excluded current page 1.1; offered 1.2/1.3/1.4/New Page + cross-chapter). Wrapped model proto: createNewControlNode=1, copyControlUnit=1, createNewFieldNode=0, copyFieldBox=0 (control path only, never field path). Read the created control node (copy mstr4254 on the new Page 1): t=111 (SELECTOR), n=Region, srcid=8D679D4B... PRESERVED, tks='' (born un-targeted, no leak), hasSelectTarget=true. ck and ckey were FRESHLY minted, distinct from source. Source ck second/third segments WC8B5DC75967A439EA858013BDB851C15 / W6BE0D5D8E6E447B2B6E76C2CCB404770, ckey W6BE0D5D8E6E447B2B6E76C2CCB404770. Copy ck second/third segments W2C680C82CC4C4CEABA2A31165788677A / W1BC26E3586DD4C82808807F47C0D91C0, ckey W1BC26E3586DD4C82808807F47C0D91C0. No mojoAlert, no JS exception. Undo via .item.btn.undo removed the New Page (TOC back to 1.1-1.4, 26 pages); not saved.
## Selector Duplicate engine: model.duplicateControlUnit resolves the owning panel-stack via getOwningWidgetByType(PANELSTACK=8) then routes copyMoveUnitContainer(source, panelStack, panelStack.selectedKey, layout, false, SELECTOR=4) with current panel as both source and destination

```text
const m=window.mstrmojo.all[fb.mstrmojoId].model, E=mstrmojo.EnumRWUnitType; const L=m.getCurrentLayoutKey(); const ps=m.getOwningWidgetByType(E.PANELSTACK, w.boxContent.k, L); /* ps.k === visible PanelStackBox.k; ps.selectedKey === m.getOwningWidgetByType(E.PANEL, w.k, L).k => source==destination */
```

Why: Gives a model-layer oracle for the in-panel selector Duplicate routing assertion without driving the Context-Menu UI or mutating the doc: prove getOwningWidgetByType(PANELSTACK) resolution + that Duplicate's destination is the panel-stack's currently-selected panel (== source's owning panel), confirming container-scoped same-panel Duplicate. EnumRWUnitType.PANELSTACK=8/PANEL=9/SELECTOR=111; copy category SELECTOR=4.
Evidence: scenario-42 internal engine check on QA-BCED4819-TestBench (tec-l-1183620, 26.07), page 1.2 Panel Auto. Read-only eval of the document model prototype (window.mstrmojo.all[fb.mstrmojoId].model). S1_2 = E/V FilterBox 'Region' (mstr3591, defn.t=111 SELECTOR, key WB46BE5B97...). Owning PanelStackBox = mstr3536 (key W82CAAA22..., defn.t=8). EnumRWUnitType.PANELSTACK=8, PANEL=9, SELECTOR=111. duplicateControlUnit source: function C(G){var E=this.getCurrentLayoutKey(),F=this.getOwningWidgetByType(B.PANELSTACK,G.boxContent.k,E);this.copyMoveUnitContainer(G,F,F.selectedKey,E,false,A.SELECTOR);}. getOwningWidgetByType(t,key,layout) -> getOwningNodeByType walks the reversed node-path matching first ancestor with defn.t===t, returns mstrmojo.all[node.id]. Reproduced args read-only: getOwningWidgetByType(8, S1_2.boxContent.k) -> panelstack key W82CAAA22... (== visible mstr3536, sameKey=true); F.selectedKey = W02C02175... = the selector's own owning PANEL (defn.t=9) -> SOURCE_EQUALS_DESTINATION_PANEL=true; copy category A.SELECTOR = $ENUM_COPY_MOVE_TYPES.SELECTOR = 4. Selector node path: K36..W4AD7B647(layout) > W82CAAA22(PANELSTACK,t8) > W02C02175(PANEL,t9) > WB46BE5B9(SELECTOR S1_2). No DOM mutation, no Duplicate executed, no save; no mojoAlert; editor curtain is display:none/0x0 (non-blocking); zero uncaught exceptions.
## In a MIXED(3) Copy Group batch each unit's copy/move dispatch is selected by its OWN defn.t via getCopyMoveType(unit.defn.t); isCopyTypeMatched's z===MIXED branch delegates per-unit, so VIS/SELECTOR/FIELD units in one group route to their own families (no blanket batch routing).

```text
const UA=mstrmojo.vi.models._UnitActions,V=mstrmojo.global['$ENUM_COPY_MOVE_TYPES']; UA.isCopyTypeMatched({t:111},UA.getCopyMoveType(111),V.MIXED)===true && UA.getCopyMoveType(521)===V.VIS && UA.getCopyMoveType(111)===V.SELECTOR && UA.getCopyMoveType(102)===V.FIELD
```

Why: Confirms the P1 invariant that MIXED-batch Copy Group dispatch is per-unit (keyed on defn.t), not a single batch-wide type. Future engine checks of Copy Group / mixed-batch relocation can read getCopyMoveType per member and assert isCopyTypeMatched(unit,getCopyMoveType(unit.t),MIXED) without driving the UI or saving.
Evidence: scenario-39 internal engine check on QA-BCED4819-TestBench (tec-l-1183620, 26.07), page 7.1 Page Freeform Layout hosting mixed-type group G7_1. Read-only eval of mstrmojo client internals; no DOM mutation, no save. G7_1 members and defn.t: Visualization 1=521(GRID), Region=111(SELECTOR), Image 1=102(IMAGE), Text 1=106(TEXTFIELD), HTML Container 1=107(HTMLCONTAINER). Per-unit getCopyMoveType(): 521->1 VIS, 111->4 SELECTOR, 102/106/107->0 FIELD. isCopyTypeMatched({t},getCopyMoveType(t),MIXED)===true for every member. Source: getCopyMoveType k(x){if(x===n.PANELSTACK)return v.PANELSTACK; if(x===n.SELECTOR)return v.SELECTOR; return G(x)?v.FIELD:v.VIS;} ; isCopyTypeMatched S(AA,x,z){if(z===x)return true; else if(z===v.MIXED){if(this.getCopyMoveType(AA.t)===x)return true;} return false;}
## Group context menu uses class a.pcl-ui-Menu-item (not .mstrmojo-ui-Menu-item); opened by real right-click on the canvas group, not a dispatched contextmenu event nor the LAYERS-tree node.

```text
playwright-cli click "span.ant-tree-title:has-text('Group')"  # select via Layers tree first\nplaywright-cli click <group-on-canvas> right  # real right-click opens menu\n[...document.querySelectorAll('a.pcl-ui-Menu-item')].filter(e=>e.offsetHeight>0)  # menu items
```

Why: Future Group Copy To / Move / Duplicate runs must target a.pcl-ui-Menu-item and open via a real canvas right-click; the LAYERS-tree right-click and dispatched contextmenu events both no-op. Page-level group Copy-to has no New Panel destination.
Evidence: On page 7.1 Page Freeform Layout (Group Copy To chapter), right-clicked the freeform group G7_1 on the CANVAS (real Playwright right-click, button=right). Group context menu rendered with items in class a.pcl-ui-Menu-item (NOT .mstrmojo-ui-Menu-item): Bring to Front/Forward, Send to Back/Backward, Hide on Responsive/Default View, Hide on Excel Export, Duplicate, Copy to (has-submenu), Ungroup. Copy-to submenu for a PAGE-LEVEL group offers: 7.2 Panel (sibling page), New Page, chapter names, New Chapter — NO New Panel (New Panel only appears for in-panel groups).
## Copy Group target-remap is emitted PER TARGET as a separate removeControlTarget + addControlTarget pair (never a bulk replaceControlTarget); replaceControlTarget is reserved for the interactive changeAMSelectorTargets Edit-Targets UI.

```text
// copyMoveUnitContainerList remap loop (the Copy Group batch path):
// AB.forEach(sel => { if(!isCopyTypeMatched(sel.defn,SELECTOR)||!sel.defn.tks) return;
//   const oldTks = sel.defn.tks.split(SEP).filter(Boolean), copyCK = copiedSelectorNode.defn.ck;
//   oldTks.forEach(t => { Aw.addActions(ds.getRemoveCtrlTargetAction(copyCK, t, null, true));
//     if(AO.hasOwnProperty(t)) Aw.addActions(ds.getAddCtrlTargetAction(copyCK, AO[t], null, ...)); }); });
// getRemoveCtrlTargetAction -> {act:'removeControlTarget',...}; getAddCtrlTargetAction -> {act:'addControlTarget',...};
// getReplaceCtrlTargetAction -> {act:'replaceControlTarget',ctlType:8,...} is called ONLY by changeAMSelectorTargets.
// Caller map: copyMoveUnitContainerList -> getRemoveCtrlTargetAction (NO getReplaceCtrlTargetAction).
```

Why: Gives a model-layer oracle for the P1 'remap = per-target remove+add, not bulk replace' invariant on Copy Group/Move. Future runs can wrap the three dataService instance fns and assert replaceControlTarget==0 while remove/add pair-count == number of co-copied targets, without reading the UI. Also documents that the LAYERS-panel Group context menu uses .pcl-ui-Menu-item (right-click via `click <sel> right`), distinct from the FilterBox .mstrmojo-ui-Menu-item.
Evidence: scenario-57 internal engine check on QA-BCED4819-TestBench (tec-l-1183620, 26.07), page 7.1 Page Freeform Layout, mixed-type group G7_1. Wrapped INSTANCE copies (own-property shadows, prototype untouched) of dataService.getAddCtrlTargetAction / getRemoveCtrlTargetAction / getReplaceCtrlTargetAction, then triggered Copy Group -> New Page via the LAYERS-panel Group node right-click -> Copy to -> New Page (pcl-ui-Menu, not mstrmojo-ui-Menu). Recorded: removeControlTarget=1, addControlTarget=1, replaceControlTarget=0, emission order remove->add. G7_1's Region selector had exactly 1 co-copied target (Visualization 1 grid). Un-wrapped (deleted instance shadows; instance ds[fn]===proto[fn] verified true for all three); Undo via .item.btn.undo reverted the New Page (TOC back to 7.1, no Page 1); not saved; no mojoAlert.
## Group Copy To with ALL targets co-copied REMAPS the selector target correctly: copy.tks is rewritten from the source grid key to the co-copied grid key (old target removed, remapped target added); original binding untouched, no stale-ref leak. Defect-5982 (co_copied=true remap path) confirmed correct in 26.07.

```text
const fb=[...document.querySelectorAll('.mstrmojo-FilterBox')].find(v=>v.offsetHeight>0); const sw=window.mstrmojo.all[fb.mstrmojoId]; // copy.defn.tks === copiedGrid.boxContent.k && !JSON.stringify(sw.defn).includes(OLD_TKS) ==> REMAP_OK
```

Why: Model-state oracle for the C1 association-parity gate when co_copied=true (Group Copy): proves the remap rewrites tks to the co-copied grid rather than clearing it (lone-selector case) or leaking the source key. Distinguishes the Group-Copy remap path from the lone-selector born-un-targeted path documented in relocation.md.
Evidence: scenario-55 (defect-5982 silent state-diff, co_copied=true) on QA-BCED4819-TestBench page 7.1 Page Freeform Layout (Group Copy To chapter). Source group G7_1 holds S7_1 (E/V FilterBox 'Region', t=111) bound to V7_1 (Visualization 1 grid, t=521). Pre-copy: S7_1.defn.tks=K51F7C92CA8430A5A8B30758E55953568 === V7_1.boxContent.k (selector targets the grid). Triggered Group Copy to -> New Page (whole group co-copied, both selector AND target move). On the auto-navigated New Page: copied selector mstr1831 (ckey WE056EC376CEE462992838DB9714BB4DE) defn.tks=W0CCCAAE7DE89430BB51D291D18D3572E, which EXACTLY equals the copied grid mstr1650 boxContent.k. Copied selector defn contains NO reference to the OLD target key (referencesOLD=false) and references the NEW key (referencesNEW=true). Original S7_1 (ckey W4BD1C34F7A5740D796132CFF414DC231) tks unchanged = K51F7C92... (still bound to original V7_1, no silent retarget). srcid 8D679D4B... preserved on both. Zero JS exceptions (window.error/unhandledrejection sentinel empty), no mojoAlert. Undo via .item.btn.undo reverted to single Region selector on 7.1.
## Ungrouped multi-select Copy-to routes through copyMultiSelectFields (NOT copyGroupUnits): it calls copyMoveUnitContainerList(units,dest,destKey,layoutKey,false,MIXED) with NO 7th options arg, so isGroupCopy/copiedGroupName are unset and generateUniqueGroupName is never called -> no new group UUID/name minted. Confirms the P1 invariant 'when copied units do NOT share a single source group defn, no new group UUID is assigned.'

```text
const c=window.mstrmojo.all['mstr77']; const p=Object.getPrototypeOf(c); /* copyMultiSelectFields src: ...this.copyMoveUnitContainerList(Ae,Ad,Af,Ab,false,AI.MIXED); (6 args, no options) vs copyGroupUnits which passes {isGroupCopy:true,copiedGroupName:Ag} as 7th arg and Ag=(groupName||'Group')+' Copy'. generateUniqueGroupName is the unique-name minter (dedupes against c.dashboardGroups). Live result: callLog=['copyMultiSelectFields'], copyMoveUnitContainerList unitCount=2 copyType=3(MIXED) hasOptions=false isGroupCopy=false copiedGroupName=null; generateUniqueGroupName calls=0; dashboardGroups still null; dest New Page = 2 ungrouped VIBox, 0 GroupContainer. */
```

Why: Gives a model-layer oracle distinguishing the ungrouped-multi-select copy path (copyMultiSelectFields, 6-arg copyMoveUnitContainerList, no group identity) from the formed-group copy path (copyGroupUnits, 7-arg with isGroupCopy+copiedGroupName). Future runs can assert generateUniqueGroupName==0 and copyMoveUnitContainerList.options===undefined to guard against a regression that would erroneously wrap ungrouped copies in a new group. Symbols (AI.MIXED, Ae/Ad) are build-minified; the invariant is the missing 7th options arg + zero generateUniqueGroupName calls, not the literal names.
Evidence: scenario-59 internal engine check on QA-BCED4819-TestBench page 1.3 Page Freeform Layout (26.07, tec-l-1183620). Built two ungrouped Grid vizes (mstr3837 original + inserted mstr4361), multi-selected both, triggered the top-level multi-select 'Copy to -> New Page'. Instrumented mstr77 controller with instance-copy own-property shadows (proto untouched) on copyMultiSelectFields/copyGroupUnits/copyMoveUnitContainerList/generateUniqueGroupName.
## Selector Copy-to-New-Page wire protocol: client sends a SINGLE compact act:'copyControl' delta with createNode:true (the create flag) over XHR POST /servlet/taskProc (taskId=mojoRWManipulation); the server-side DssXmlRWManipulationAddNode + DssXMLRWManipulationCopyControl pair is the server consequence of createNode:true, NOT two separate client actions.

```text
ds.getCopyControlAction = function(...a){const d=proto.getCopyControlAction.apply(this,a); rec.push(d); return d;}; // d = {act:'copyControl', controlKey, newNodeKey, newControlKey, createNode:true, newNodeKeyParent}. Network: XHR POST /servlet/taskProc, body params=...{"actions":[...,{"act":"copyControl",...,"createNode":true,...}],...}
```

Why: Future P1 'server emits AddNode+CopyControl with create flag' checks must NOT look for literal Dss* manipulation class names on the wire (they are server-internal Java symbols, absent from both request and response). The observable create-flag is createNode:true on the single act:'copyControl' delta; AddNode is implied server-side. Editor manipulations travel over XHR (closed-over fetch wrap won't catch them) to /servlet/taskProc taskId=mojoRWManipulation; instrument via instance-shadow on dataService.getCopyControlAction (proto untouched) or passive XHR.prototype.send recorder.
Evidence: Wrapped dataService.getCopyControlAction (instance shadow) + passive XHR recorder during a live S1_1 (E/V FilterBox 'Region') Copy-to -> New Page on QA-BCED4819-TestBench 1.1 Page Auto (tec-l-1183620, 26.07). Engine emitted exactly one client action {act:'copyControl', controlKey, newNodeKey, newControlKey, createNode:true, newNodeKeyParent}. The POST went to /MicroStrategyLibrary/servlet/taskProc taskId=mojoRWManipulation as ONE XHR (not fetch); decoded params.actions sequence = [addPanel, copyUnit, format, copyControl, removeControlTarget, format, format, setCurrentPanel]. There is NO client-side act:'addNode' delta; getCopyControlAction is the ONLY dataService builder carrying createNode:true. Server returned 200 (no error) and the re-rendered document JSON contained BOTH the newNodeKey and newControlKey, proving the node was created + control copied server-side.
## List Box style (defn.style) and multi-select mode (defn.multi=true) are both preserved across E/V FilterBox Copy to New Page in Library 26.07

```text
const fb=[...document.querySelectorAll('.mstrmojo-FilterBox')].find(v=>v.offsetHeight>0); const defn=window.mstrmojo.all[fb.mstrmojoId].boxContent.defn; // After copy: defn.style===SRC_STYLE && defn.multi===SRC_MULTI (both preserved); defn.tks==='' (born un-targeted, correct lone-selector behavior)
```

Why: Confirms the P1 invariant that selector Display Style (subtype style number) and Allow Multiple Selections flag are preserved across Copy To, not just target binding. Scenario-82 PASS evidence.
Evidence: On QA-BCED4819-TestBench page 1.1 (26.07, tec-l-1183620), S1_1 (E/V FilterBox Region) was configured as List Box (defn.style=2) with multi-select enabled (defn.multi=true). After Copy to -> New Page, the copy (mstr1627) had defn.style=2 (List Box PRESERVED), defn.multi=true (multi-select PRESERVED), defn.tks='' (born un-targeted), srcid 8D679D4B preserved. Format pane UI confirmed Style=List Box and Allow multiple selections=checked on the copy page.
## E/V FilterBox on freeform-layout page (S1_3, 1.3 Page Freeform Layout) Copy to -> same-chapter destination lands copy on correct chosen page, born un-targeted - confirms same behavior as Auto layout page (S1_1)

```text
const fb = document.querySelector('.mstrmojo-FilterBox'); fb.querySelector(':scope > [aria-label="Context Menu"]').click(); // hover 'Copy to' -> submenu shows same-chapter pages excluding current; click destination -> editor navigates to destination with copy born un-targeted
```

Why: Confirms freeform-layout page-level E/V FilterBox Copy To same-chapter destination routing works correctly in 26.07 - consistent with Auto layout behavior (scenario-16 result). Destination page navigation is correct (no mis-routing to wrong page).
Evidence: scenario-95: Right-clicked S1_3 (E/V FilterBox, page-level, freeform layout, page 1.3 Page Freeform Layout) via [aria-label='Context Menu'] hover-button. Copy to submenu items: '1.1 Page Auto', '1.2 Panel Auto', '1.4 Panel Freeform Layout', 'New Page', cross-chapter destinations. Clicked '1.1 Page Auto'. Editor navigated to 1.1 Page Auto. Copy present born un-targeted (Select Target affordance). Original S1_1 untouched. Undo via .item.btn.undo restored to 1 FilterBox. No JS exceptions, no mojoAlert.
## Lone-selector Copy to an existing DIFFERENT CHAPTER clears every target reference (defn.tks='') exactly like Copy-to-New-Page; born un-targeted, srcid preserved, no leak — defect-5982 confirmed fixed for the cross-chapter destination too.

```text
const copy=window.mstrmojo.all['mstr1351'].defn; // copy.tks===''&&copy.dsTks===''&&copy.srcid===SRC_SRCID&&copy.tks!==SRC_TKS => born-un-targeted, no leak. Copy lands on the destination chapter's first page (e.g. 2.1 Page Auto) and AUTO-NAVIGATES there; the copy is the .mstrmojo-FilterBox carrying .btn-select-targets (n==='Region'), distinct from the chapter's pre-existing AM 'Selector 1' (tks=KB02AEBB..., untouched).
```

Why: Prior relocation.md C1 evidence covered Copy-to-New-Page (scenario-84) and Group Copy (co_copied=true). This confirms the lone-selector born-un-targeted invariant holds identically for an EXISTING-CHAPTER destination that already hosts an unrelated AM selector — no auto-remap onto the sibling selector's target, no stale source-target leak. Re-find by trait (id re-instantiates after Copy To + every probe that changes selection).
Evidence: scenario-87 (xverify-0613b) C1/defect-5982 cross-CHAPTER variant on QA-BCED4819-TestBench page 1.1 Page Auto, 26.07 tec-l-1183620
## A standalone (non-selector) GRID viz exposes its Duplicate/Copy to/Move to relocation menu via a [aria-label="Visualization Options"] hover-button on its .mstrmojo-VITitleBar (NOT a right-click). Right-clicking grid cells opens the data-cell menu (Keep Only/Exclude/Drill/Copy Rows); right-clicking the title bar opens only Format/Change-Viz. The full relocation menu (with Copy to) is the .mstrmojo-ui-Menu opened by clicking the hover button.

```text
const vb=[...document.querySelectorAll('.mstrmojo-VIBox')].find(v=>v.offsetHeight>0); vb.querySelector('[aria-label="Visualization Options"]').click(); /* then .mstrmojo-ui-Menu-item 'Copy to' (item pop) hover -> submenu 'New Page' framework .click() */
```

Why: relocation.md documented the FilterBox [aria-label="Context Menu"] hover-button and the group .pcl-ui-Menu, but NOT the standalone-viz relocation entry point. Future viz Copy/Duplicate/Move runs were sweeping right-click menus (which only yield data-cell or format menus) instead of the Visualization Options hover-button.
Evidence: scenario-114 (xverify-0613b) single-unit Copy-to on standalone freeform GRID V1_3 (SourceGrid, t=521) on QA-BCED4819-TestBench page 1.3 Page Freeform Layout, 26.07 tec-l-1183620
## A single-unit Copy-to on a NON-grouped viz does NOT enter group-copy logic: copyGroupUnits, copyMultiSelectFields and generateUniqueGroupName are NEVER called. The dispatch is the single-container path copyMoveUnitContainer(...,false,VIS=1) (6 args) which delegates to copyMoveUnitContainerList(...,false,VIS=1) (6 args, NO 7th options arg, so isGroupCopy is unset/false). The copy lands on the New Page as a bare VIBox with ZERO GroupContainer wrappers and dashboardGroups stays undefined.

```text
const c=window.mstrmojo.all['mstr77']; const proto=Object.getPrototypeOf(c); /* instance-shadow (proto untouched) copyGroupUnits/copyMultiSelectFields/copyMoveUnitContainerList/copyMoveUnitContainer/generateUniqueGroupName; record calls+argCount+last-arg-is-options. Live single-viz Copy-to->New Page: calls=[copyMoveUnitContainer, copyMoveUnitContainerList]; both argCount=6, hasOptions=false, copyType numeric=1(VIS); copyGroupUnits=0, copyMultiSelectFields=0, generateUniqueGroupName=0; new page groupContainers=0 */
```

Why: relocation.md scenario-59 documented the UNGROUPED MULTI-select path (copyMultiSelectFields, 6-arg, MIXED=3). This adds the SINGLE-unit non-grouped path: it skips copyMultiSelectFields too and goes straight through copyMoveUnitContainer->copyMoveUnitContainerList with copyType VIS=1 and no group identity. Guards against a regression that would wrap a lone viz copy in a new group. The 7th options arg (isGroupCopy:true, copiedGroupName) is exclusive to copyGroupUnits; its absence is the canonical no-group-copy oracle.
Evidence: scenario-114 (xverify-0613b) P1 engine check: single-unit Copy-to on standalone non-grouped GRID V1_3 on QA-BCED4819-TestBench page 1.3, 26.07 tec-l-1183620
## Both the single-unit copy path (copyMoveUnitContainer) and the ungrouped multi-select copy path (copyMultiSelectFields) call copyMoveUnitContainerList with NO 7th options/callback-bundle arg; only the formed-group path (copyGroupUnits) passes the 7th callback bundle. The per-widget Copy-to UI (Visualization Options button AND FilterBox Context Menu) always routes through the single-container path even when 2 units are multi-selected.

```text
const p=Object.getPrototypeOf(window.mstrmojo.all['mstr77']); /* copyMoveUnitContainer(z,AB,AC,AA,AD,x){return this.copyMoveUnitContainerList([z],AB,AC,AA,AD,x);} (no 7th); copyMultiSelectFields(Ad,Af,Ab){...this.copyMoveUnitContainerList(Ae,Ad,Af,Ab,false,AI.MIXED);} (6 args, no 7th); copyGroupUnits(Ac,Ai,Ab,Aj){...this.copyMoveUnitContainerList(Af,Ai,Ab,Aj,false,AI.MIXED,Al);} (7th=Al callback bundle). Runtime: live single-unit Copy-to->New Page on V1_3 logged copyMoveUnitContainer(argc6)->copyMoveUnitContainerList(argc6,copyType1 VIS, 7th=undefined). */
```

Why: Confirms the P1 invariant 'single-unit copy + unrelated multi-select copy pass a NULL/absent callback bundle; only group copy passes it'. Also documents a UI-routing trap: the per-widget Copy-to menu copies only the host widget (single-container path) even with a live 2-unit multi-selection, so the genuine copyMultiSelectFields path is NOT reachable from a per-widget menu for a grid+selector mix; getMultiSelectUnits() still reports both. Symbols (Al, AI.MIXED, Ae/Ad/Af/Ab) are build-minified; the invariant is the missing 7th options arg, not the literal names.
Evidence: scenario-122 (xverify-0613b) internal engine check on QA-BCED4819-TestBench page 1.3 Page Freeform Layout (grid V1_3 mstr854/t521 + unrelated standalone E/V FilterBox S1_3 'Region' t111), 26.07 tec-l-1183620. Live function bodies read from the running build + instance-shadow runtime trace.
## Lone single-target selector Copy-to-New-Page emits exactly ONE removeControlTarget and ZERO addControlTarget / ZERO replaceControlTarget — remap action count is O(n) with n=1 target (1 remove, born un-targeted); never a bulk replace.

```text
const w=window.mstrmojo.all[fb.mstrmojoId]; const ds=w.model.dataService; const proto=Object.getPrototypeOf(ds); ['getRemoveCtrlTargetAction','getAddCtrlTargetAction','getReplaceCtrlTargetAction'].forEach(fn=>{ds[fn]=function(){window.__rec[fn]++;return proto[fn].apply(this,arguments);};}); /* lone-selector Copy-to->New Page: remove=1, add=0, replace=0, copyControl=1, order=[copyControl,remove]. Un-wrap: delete ds[fn] (proto untouched). */
```

Why: Complements scenario-57 (Copy GROUP, co_copied target => 1 remove + 1 add per target). For the LONE selector to New Page there is no co-copied grid, so the per-target loop emits only the remove (clearing the source target => born un-targeted) and NO add — proving the O(n) per-target remove+add path scales down to 1 remove for n=1, and replaceControlTarget stays 0 (bulk-replace is reserved for the Edit-Targets UI). The 5-target case is unverifiable on this fixture (1 viz/page, max 1 target/selector).
Evidence: scenario-139 (xverify-0613b) engine instrumentation on QA-BCED4819-TestBench page 1.1 Page Auto, lone single-target E/V FilterBox Region selector, Library 26.07 tec-l-1183620
## Selector copy inside a whole-group Copy Group emits exactly ONE act:copyControl (createNode:true) per selector and a batch of format actions, ALL inside one /servlet/taskProc taskId=mojoRWManipulation POST (existing batch update) — never a separate copy-control batch.

```text
ds.getCopyControlAction -> {act:'copyControl', nodeKey, controlKey, newNodeKey, newControlKey, createNode:true, newNodeKeyParent}; one POST /servlet/taskProc params.actions = [addPanel, macroCopyUnit, format, copyControl, copyField x3, removeControlTarget, addControlTarget, format x16, setCurrentPanel]; copyControlCount===#selectors(1); copyOpsCount===groupedUnitCount(5)
```

Why: Confirms the BCED-4819 P2 invariant 'a selector copy adds one copy-control action per selector + format actions per grouped unit, all inside the existing batch update' on the wire layer. Future engine-verify runs can assert: exactly 1 taskProc POST (single batch), copyControl builder calls === selector count, copyField/macroCopyUnit/copyControl total === grouped-unit count, replaceControlTarget==0 (per-target remove+add remap). Format count (19) is richer than the literal 'one per unit' spec wording (per-unit + container/layout/save-box formats); the structural invariant holds (minified-symbol-rich-but-correct).
Evidence: Copy Group -> New Page on freeform group G7_1 (5 members incl. 1 Region E/V selector t=111) on QA-BCED4819-TestBench page 7.1 (Library 26.07, tec-l-1183620). Instance-shadowed dataService.getCopyControlAction + getAdd/Remove/ReplaceCtrlTargetAction and controller copyGroupUnits/copyMoveUnitContainerList (own-prop, proto untouched) + a passive XHR.prototype.send recorder decoding the /servlet/taskProc params.actions. Captured ONE XHR POST taskId=mojoRWManipulation with 28 actions: [addPanel, macroCopyUnit, format, copyControl(createNode:true), copyField x3, removeControlTarget, addControlTarget, format x16, setCurrentPanel]. copyGroupUnits fired once; copyMoveUnitContainerList argCount=7 isGroupCopy=true typeCode=3(MIXED) copiedGroupName='Group Copy' unitBoxesLen=5. getCopyControlAction builder fired exactly once (one act:copyControl, createNode:true) for the single selector. Per-unit copy ops = 5 (macroCopyUnit grid + copyControl selector + copyField x3 field members). Target remap = 1x removeControlTarget + 1x addControlTarget, 0x replaceControlTarget. Undo via .item.btn.undo restored 26 pages atomically (the undo POST is a single act:'undo'). Un-wrapped: all 4 ds builders === prototype, controller own-props deleted, XHR open/send restored to native ([native code]). No Save.
## Duplicate / Copy To / Move — all live on the `[aria-label="Context Menu"]` hover-button

Every selector subtype's relocation ops live on the FilterBox `[aria-label="Context Menu"]` hover-button menu (a direct child of the widget root) — the **same** button that carries `Delete`. The full menu carries `Duplicate`, `Copy to`, `Edit Targets…`, `Format`, `Copy Formatting`, `Paste Formatting`, `Delete`, z-order, plus subtype config items (`Display Style`, `Edit Target Panel Stack` for Panel Selectors, `Unset Selector` / `Allow Multiple Selections` for AM Selectors).

- The **body right-click** menu only ever shows `Format / Copy Formatting / Paste Formatting` — no Duplicate, Copy to, or Delete.
- **`Ctrl+D` / `Cmd+D` are confirmed no-ops** for every selector subtype.
- Some menu items (notably `Duplicate` and the `Copy to ▸ New Panel` submenu item, especially inside Information Windows) require a **framework `.click()`** — a pixel click at the item's center silently misses and leaves the menu open. Open the menu with `btn.click()`, then `.click()` the matched `.mstrmojo-ui-Menu-item`.

```bash
playwright-cli --raw eval '() => { const fb = document.querySelector(".mstrmojo-FilterBox"); fb.querySelector(":scope > [aria-label=\"Context Menu\"]").click(); }'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Duplicate").click()'
```

### Duplicate — born un-targeted, container-scoped, source preserved

A Duplicate lands in the **same container** as the source (page-level → same page; in-panel → same panel/stack; nested → same parent panel stack; in-Information-Window → same in-window panel stack) and is **born un-targeted** (`.btn-select-targets` present, renders `Select Target`). The **original keeps its committed target** (`.btn-select-targets` absent) — **no silent retarget** of the original or any neighbour viz was ever observed. Verify target-preservation on the **ORIGINAL**, not the copy.

> **Exception — page-level Parameter Selector:** its Duplicate **retains** the target binding on **both** copies (the duplicate is NOT born un-targeted), because a Value-param's binding is parameter-driven, not target-viz-driven. An in-panel Parameter Selector duplicate likewise keeps its param/source binding.

### Copy To — destinations and remap rule

The `Copy to` item is a `.pop` submenu (hover the parent `.item.pop` to expand a separate `.mstrmojo-ui-Menu-item` container — it anchors to the LEFT of the menu):

| Selector location | Copy-to destinations |
|---|---|
| Page-level | other pages in the current chapter (**current page excluded**) + `New Page` + other chapters by name + `New Chapter` |
| In-panel / nested | `New Panel` only (plus sibling panels if they exist) |
| In Information Window | the window's other panels (`Panel 2`, …) + `New Panel` — **NOT** pages/chapters |

There is **no literal "This Page" entry** — same-place copy is the separate `Duplicate` item; map any spec wording of "Copy to This Page" onto `Duplicate`. Clicking `New Page` / `New Chapter` / a page name **auto-navigates** the editor to the destination; **copy-to an existing page does NOT navigate** (title/URL stay stale — verify by the destination's content, not the URL).

**Target-remap rule** — Copy To carries the source/object binding but remaps the **target** only when a compatible grid already exists at the destination or is co-copied:
- **Cleared (born un-targeted)** on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible target co-copied) — this is the common case for a lone selector.
- **Remapped** when copying to an **existing page that already holds a compatible grid** (e.g. an AM Selector auto-renames `Selector 1 → Selector 2` and binds onto the destination grid), or when the whole group is co-copied (Group Copy To remaps to the copied grid).
- **Trap:** even when `Copy to ▸ New Panel` co-copies a structural grid into the new panel, a **single** selector's target still **clears** (the grid lands empty/unbound — no auto-remap). Only Group Copy remaps to a co-copied grid.

#### C1 invariant gate — lone-selector "born un-targeted" is intended behavior

The **Cleared (born un-targeted)** outcome on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible grid co-copied) is **documented-correct behavior** for a lone selector — it is **not a defect**.

The C1 association-parity invariant (`xf_association_type_parity_across_remapping_on_copy_or_move`) covers whether the association type is preserved when a selector is copied/moved and its target is remapped. This invariant must therefore be **gated on the runtime predicate `co_copied`**:

- **Assert association parity** ONLY when a compatible target was co-copied (`co_copied=true`): either an existing-grid destination (the selector lands on a page that already holds a compatible grid) or a Group Copy (the whole group is co-copied together).
- **Do not assert** when `co_copied=false` (the lone-selector born-un-targeted case) — the invariant is **intent-only** in that context. No defect is raised.

This is the design §10/§13 "0 false defects on the lone-selector control" guarantee. In the executor, `evaluateRuntimeGate('co_copied', {co_copied:false, group_vs_lone:'lone'})` returns `false`, preventing the assertion from firing.

`inv_id` for this invariant is minted from the article frontmatter as `sha1(pattern_id + ':' + invariant_index)` — stable across runs and independent of the auditor's per-run filled text. Cross-reference: `skills/qa-browser-test/scripts/lib/invariantOracle.mjs`.

### Format-preserve across Duplicate and Copy To

Where a selector has any authorable format, **both Duplicate and Copy To preserve it** (format-preserve and target-preserve are independent — copies inherit formatting but reset target binding). Two verification traps:

- **Format lands on inner nodes, not the FilterBox root.** Text colour/weight/font live on `.mstrmojo-DocSelector` / `.content` / option labels (`.item-wrapper`); container fill lives on the `.mstrmojo-TextBox` or FilterBox root. A `getComputedStyle(filterBox).color` check reads the default and falsely reports "format lost" — fingerprint the union of `[box, ...box.querySelectorAll('*')]` filtered to `offsetHeight>0`, or read the Format pane values.
- **Selection-state white-text false negative.** A freshly Duplicated/Copied selector renders all options in the `item selected` highlight (white-on-blue), masking the custom text colour at render time. Read text colour from a **non-selected** option, or trust the Format pane.
- **Read-back via the Format pane** when the copy is un-targeted (a born-un-targeted Panel Selector renders `Select Target` with no LinkBar labels to sample): open `Format` from the Context Menu, switch to the `Text and Form` sub-tab, and read the font dropdown / size input value.
- **Copy Formatting → Paste Formatting carries only the visual format layer, NOT `Display Style`** — a Button-Bar source pasted onto a Link-Bar target stays Link Bar. Duplicate (full clone) preserves Display Style; Copy/Paste Formatting does not. Tests must not treat Display Style as a "format" for Copy/Paste-Formatting verification.

The selector's Format pane has up to 3 sub-tabs (`[aria-label="Selector Options"]` = Style/Selections, `[aria-label="Text and Form"]` = General Font/B-I-U/size/text-colour/Border + Selection Fill, `[aria-label="Title and Container"]` = Container Fill/Border/Radius/Shadow). For AM and Panel Selectors the Format pane is reached via the FORMAT menubar `Format Selected Container` (they have no data EDITOR pane); for E/V and Parameter selectors via the Context Menu `Format` item. See [../../_shared/dashboard-formatting.md](../../_shared/dashboard-formatting.md) for the AntD font-size / color-picker gotchas.

### Re-find widgets by trait, never by cached id

Widget `mstrNNNN` ids **re-instantiate after every format edit, Duplicate, Copy To, Style change, and page navigation**. Never cache an id across an operation — re-find by class + trait (selected state, computed style, panel membership, has-targets).

### Has-targets check must be FilterBox-scoped

The committed-target signal is `.btn-select-targets` **removed** from the **real (non-overlay)** widget. While a selector is selected, the Format pane renders a **ghost** `.btn-select-targets` (parent `.mstrmojo-VIPanelContents` / `.overlay`) that inflates any global count. Scope to the non-overlay box via a `:scope` query:

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-AMSelectorBox")).filter(v => v.offsetHeight>0 && !v.className.includes("overlay")).map(s => ({ targeted: !s.querySelector(".btn-select-targets") }))'
```

> **Value-param Parameter Selectors have NO functional `.btn-select-targets`** (one exists at rect 0,0 doing nothing). For this subtype the has-targets indicator does not apply — check **value-input presence** (`!!fb.querySelector("input")`) + parameter source binding instead.

### Layout mode governs duplicate placement, not a literal 20px offset

On **free-form** pages a duplicate lands at a free-form offset (observed +16 to +468px across runs, not a flat 20px) on the same page/panel; on **Auto (responsive)** pages it **reflows/stacks** into the auto-flow (offsets like -54px, or auto-positioned above the original). Same-container placement and target-preservation invariants hold regardless of layout mode — the spec's "20px" is a label nuance.

### Transient server errors during Copy/Duplicate — dismiss and retry once

- A `Copy to <page>` can surface a transient `An error has occurred … no healthy upstream` mojoAlert (Envoy/Istio gateway, NOT a Copy-To defect). Its `.mstrmojo-Editor-curtain` then **intercepts all pointer events** (including page nav) until OK is clicked — dismiss the `[id^=mojoAlert]` OK button first, then retry.
- **Parameter Selector Duplicate** is occasionally intermittent (generic `An error has occurred` dialog on first attempt) — dismiss OK, sleep ~4s, retry once; it duplicates cleanly.

See [../../../interaction-skills/waits.md](../../../interaction-skills/waits.md) for the editor-pacing rule and the "session may have timed out" transient.

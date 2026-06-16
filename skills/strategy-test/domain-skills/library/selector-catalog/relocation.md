**Purpose:** Library 26.07 — relocating and copying any selector subtype: Duplicate / Copy To / Move (all on the `[aria-label="Context Menu"]` hover-button), the target- and format-preservation rules, re-find-by-trait, the FilterBox-scoped has-targets check, layout-mode placement, and transient-error retry.
**Related:** [../selector-catalog.md](../selector-catalog.md), [./advanced-subtypes.md](./advanced-subtypes.md), [../dashboard-authoring/panel-stack.md](../dashboard-authoring/panel-stack.md), [../dashboard-authoring/information-window.md](../dashboard-authoring/information-window.md)

## Engine internals — model-state oracles (26.07, defects 5982/5983/5986 FIXED)

**Model-layer target oracle:** `defn.tks` is the canonical committed-target key (a single W-key string; multi via `SEP`-split). `''` ⇒ born un-targeted; `=== source W-key` ⇒ TARGET_LEAK. `defn.srcid` is the source-object id (preserved on copies). `defn.dsTks` parallels for datasets.

```text
const fb=[...document.querySelectorAll('.mstrmojo-FilterBox')].find(v=>v.offsetHeight>0); const w=window.mstrmojo.all[fb.mstrmojoId]; const tks=w.defn.tks; // ''=>cleared; ===src=>LEAK
```

- **5986 FIXED:** Copy-to existing different chapter (E/V FilterBox page-level) completes cleanly, no server invalid-argument error; copy born un-targeted. Undo button is `.item.btn.undo` (NOT `.mstr-nav-icon[aria-label=Undo]`); **Ctrl+Z is a no-op** in this editor.
- **5982 FIXED (lone, Copy-to-New-Page):** copy `defn.tks=''` + `defn.dsTks=''`, `srcid` preserved, no leak. C1 gate must NOT fire when `co_copied=false`.
- **5982 FIXED (cross-chapter, lone):** Copy to an existing DIFFERENT chapter clears every target (`tks=''`) identically; no auto-remap onto a sibling AM selector, no leak. Copy lands on the destination chapter's first page and auto-navigates; copy is the `.mstrmojo-FilterBox` carrying `.btn-select-targets`.
- **5982 FIXED (Group Copy, `co_copied=true`):** whole-group Copy To REMAPS `copy.defn.tks` from source-grid key to the co-copied grid's `boxContent.k` (old removed, new added); original binding untouched, no leak. Oracle: `copy.defn.tks===copiedGrid.boxContent.k && !JSON.stringify(copy.defn).includes(OLD_TKS)`.
- **5983 FIXED (Copy-to into panel-stack child panel):** copy lands in correct container, `srcid` preserved, `tks=''` (no leak), original untouched. In-panel-stack child Copy-to submenu offers exactly `New Panel` (panel-context-scoped, no page/chapter). Distinct-persisted-key count via `/^\*lK36\*kW/` de-dupes stale `mstrNNNN` aliases that linger in `window.mstrmojo.all` after Undo.

**Copy/move type-dispatch:** `$ENUM_COPY_MOVE_TYPES = {FIELD:0, VIS:1, PANELSTACK:2, MIXED:3, SELECTOR:4}`. `EnumRWUnitType`: SELECTOR=111, GRID=521, IMAGE=102, TEXTFIELD=106, HTMLCONTAINER=107, PANELSTACK=8, PANEL=9.

```text
const UA=mstrmojo.vi.models._UnitActions, E=mstrmojo.EnumRWUnitType, V=mstrmojo.global.$ENUM_COPY_MOVE_TYPES; UA.getCopyMoveType(E.SELECTOR)===V.SELECTOR; UA.isCopyTypeMatched({t:111},UA.getCopyMoveType(111),V.MIXED)===true; UA.getCopyMoveType(521)===V.VIS; UA.getCopyMoveType(102/106/107)===V.FIELD
```

- `getCopyMoveType(x)`: `if(x===SELECTOR)return SELECTOR; if(x===PANELSTACK)return PANELSTACK; return isField?FIELD:VIS;`. **Selectors route through the CONTROL family**, never the field family: `copyControlUnit`/`createNewControlNode`/`duplicateControlUnit` (category SELECTOR=4), NOT `copyFieldBox`/`createNewFieldNode`/`duplicateFieldBox`. Wrap `proto.copyControlUnit` + `proto.copyFieldBox` to assert path parity (copyControlUnit=1, copyFieldBox=0).
- **New control node minted** on Copy-to-New-Page: `defn.t=111`, `defn.ck` is a `String.fromCharCode(30)` (U+001E record-separator) delimited triple whose 2nd/3rd segments are freshly regenerated per copy (`segs[2]===d.ckey`, `d.ckey!==SRC_CKEY`); `srcid` preserved, `tks=''`. Engine MINTS the control key, never clones it.
- **MIXED(3) batch dispatch is PER-UNIT** keyed on each unit's `defn.t` via `getCopyMoveType(unit.defn.t)`; `isCopyTypeMatched`'s `z===MIXED` branch delegates per-unit. VIS/SELECTOR/FIELD units in one group each route to their own family.
- **Duplicate routing (in-panel):** `duplicateControlUnit` resolves owning panel-stack via `getOwningWidgetByType(PANELSTACK=8, w.boxContent.k, layoutKey)` then `copyMoveUnitContainer(source, panelStack, panelStack.selectedKey, layout, false, SELECTOR=4)` — destination = currently-selected panel = source's owning PANEL (source==destination, container-scoped same-panel).

**Group-copy vs no-group oracle (controller `mstr77`):** the 7th options arg (`{isGroupCopy:true, copiedGroupName}`) on `copyMoveUnitContainerList` is the ONLY group-copy signal.

```text
// copyMoveUnitContainer(z,AB,AC,AA,AD,x){return this.copyMoveUnitContainerList([z],AB,AC,AA,AD,x);} // single, 6-arg, no options
// copyMultiSelectFields(...){...copyMoveUnitContainerList(units,dest,destKey,layout,false,MIXED);} // ungrouped multi, 6-arg, no options
// copyGroupUnits(...){...copyMoveUnitContainerList(...,false,MIXED, optionsBundle);} // formed group, 7-arg, copiedGroupName=(name||'Group')+' Copy'
```

- **Single-unit non-grouped Copy-to** → `copyMoveUnitContainer`→`copyMoveUnitContainerList` (6-arg, copyType=1 VIS), 0 GroupContainer, `dashboardGroups` undefined. **Ungrouped multi-select** → `copyMultiSelectFields` (6-arg, MIXED=3), no group UUID. Both: `copyGroupUnits`=0, `generateUniqueGroupName`=0.
- **UI-routing trap:** the per-widget Copy-to menu (Visualization Options button OR FilterBox Context Menu) ALWAYS routes single-container path even with a live 2-unit multi-selection — the genuine `copyMultiSelectFields` path is NOT reachable from a per-widget menu (`getMultiSelectUnits()` still reports both). Assert no-group via missing 7th arg + `generateUniqueGroupName==0` (symbols build-minified).

**Target-remap is PER-TARGET remove+add, never bulk replace:**

```text
const ds=w.model.dataService, proto=Object.getPrototypeOf(ds); ['getRemoveCtrlTargetAction','getAddCtrlTargetAction','getReplaceCtrlTargetAction'].forEach(fn=>{ds[fn]=function(){window.__rec[fn]++;return proto[fn].apply(this,arguments);};}); // un-wrap: delete ds[fn] (proto untouched)
```

- `getRemoveCtrlTargetAction`→`{act:'removeControlTarget'}`, `getAddCtrlTargetAction`→`{act:'addControlTarget'}`, `getReplaceCtrlTargetAction`→`{act:'replaceControlTarget',ctlType:8}` (called ONLY by interactive `changeAMSelectorTargets` Edit-Targets UI — `replaceControlTarget` stays 0 on copy/move).
- **Lone selector → New Page (1 target):** remove=1, add=0, replace=0, copyControl=1, order `[copyControl, remove]` (O(n) per-target; 1 remove for n=1). **Group Copy with co-copied target:** 1 remove + 1 add per co-copied target, replace=0.

**Wire protocol (Copy-to via XHR, NOT fetch):** one `XHR POST /MicroStrategyLibrary/servlet/taskProc` `taskId=mojoRWManipulation`. Closed-over `fetch` wraps won't catch it; instrument via instance-shadow on `dataService.getCopyControlAction` or passive `XHR.prototype.send`.

```text
ds.getCopyControlAction -> {act:'copyControl', controlKey, newNodeKey, newControlKey, createNode:true, newNodeKeyParent}; // createNode:true IS the create flag — there is NO client act:'addNode'
```

- The server-side `DssXmlRWManipulationAddNode` + `DssXMLRWManipulationCopyControl` pair is the consequence of `createNode:true` — Java symbols absent from request AND response; do NOT look for them on the wire. Lone Copy-to-New-Page `params.actions` = `[addPanel, copyUnit, format, copyControl, removeControlTarget, format, format, setCurrentPanel]`.
- **Whole-group Copy Group → New Page:** exactly ONE `copyControl` (createNode:true) per selector + format batch, ALL in ONE taskProc POST. e.g. G7_1 (5 members, 1 selector): `[addPanel, macroCopyUnit, format, copyControl, copyField x3, removeControlTarget, addControlTarget, format x16, setCurrentPanel]`; `copyControlCount===#selectors`; per-unit copy ops (`macroCopyUnit`+`copyControl`+`copyField`)===grouped-unit count; replace=0. Undo POST is a single `act:'undo'` (atomic, restores all pages).

**Preserved across Copy To New Page:** List Box style `defn.style` (e.g. 2) AND multi-select `defn.multi=true` both carry over; `tks=''`. Freeform-layout page-level E/V FilterBox Copy-to same-chapter routes correctly (consistent with Auto layout); destination nav is correct.

**Group canvas context menu** uses class `a.pcl-ui-Menu-item` (NOT `.mstrmojo-ui-Menu-item`); opened by a **real right-click on the canvas group**, not a dispatched `contextmenu` event nor the LAYERS-tree node (both no-op).

```text
playwright-cli click "span.ant-tree-title:has-text('Group')"   # select via Layers tree first
playwright-cli click <group-on-canvas> right                   # real right-click opens menu
[...document.querySelectorAll('a.pcl-ui-Menu-item')].filter(e=>e.offsetHeight>0)  # menu items
```

Page-level group Copy-to has NO `New Panel` destination (offers sibling page, `New Page`, chapter names, `New Chapter`); `New Panel` only for in-panel groups. Items: Bring to Front/Forward, Send to Back/Backward, Hide on Responsive/Default View, Hide on Excel Export, Duplicate, Copy to, Ungroup.

**Standalone (non-selector) GRID viz** exposes Duplicate/Copy to/Move via a `[aria-label="Visualization Options"]` hover-button on its `.mstrmojo-VITitleBar` (NOT right-click — right-clicking cells gives the data-cell menu Keep Only/Exclude/Drill/Copy Rows; right-clicking the title bar gives only Format/Change-Viz). Open the `.mstrmojo-ui-Menu`, hover `Copy to`, framework-`.click()` the submenu item:

```text
const vb=[...document.querySelectorAll('.mstrmojo-VIBox')].find(v=>v.offsetHeight>0); vb.querySelector('[aria-label="Visualization Options"]').click(); // then .mstrmojo-ui-Menu-item 'Copy to' hover -> 'New Page'
```

## Duplicate / Copy To / Move — all live on the `[aria-label="Context Menu"]` hover-button

Every selector subtype's relocation ops live on the FilterBox `[aria-label="Context Menu"]` hover-button menu (a direct child of the widget root) — the **same** button that carries `Delete`. The full menu carries `Duplicate`, `Copy to`, `Edit Targets…`, `Format`, `Copy Formatting`, `Paste Formatting`, `Delete`, z-order, plus subtype config items (`Display Style`, `Edit Target Panel Stack` for Panel Selectors, `Unset Selector` / `Allow Multiple Selections` for AM Selectors).

- The **body right-click** menu only ever shows `Format / Copy Formatting / Paste Formatting` — no Duplicate, Copy to, or Delete.
- **`Ctrl+D` / `Cmd+D` are confirmed no-ops** for every selector subtype.
- Some items (notably `Duplicate` and the `Copy to ▸ New Panel` submenu item, especially inside Information Windows) require a **framework `.click()`** — a pixel click at the item's center silently misses and leaves the menu open. Open the menu with `btn.click()`, then `.click()` the matched `.mstrmojo-ui-Menu-item`.

```bash
playwright-cli --raw eval '() => { const fb = document.querySelector(".mstrmojo-FilterBox"); fb.querySelector(":scope > [aria-label=\"Context Menu\"]").click(); }'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Duplicate").click()'
```

### Duplicate — born un-targeted, container-scoped, source preserved

A Duplicate lands in the **same container** as the source (page-level → same page; in-panel → same panel/stack; nested → same parent panel stack; in-Information-Window → same in-window panel stack) and is **born un-targeted** (`.btn-select-targets` present, renders `Select Target`). The **original keeps its committed target** (`.btn-select-targets` absent) — **no silent retarget** of the original or any neighbour viz was ever observed. Verify target-preservation on the **ORIGINAL**, not the copy.

> **Exception — page-level Parameter Selector:** its Duplicate **retains** the target binding on **both** copies (NOT born un-targeted), because a Value-param's binding is parameter-driven, not target-viz-driven. An in-panel Parameter Selector duplicate likewise keeps its param/source binding.

### Copy To — destinations and remap rule

The `Copy to` item is a `.pop` submenu (hover the parent `.item.pop` to expand a separate `.mstrmojo-ui-Menu-item` container — it anchors to the LEFT of the menu):

| Selector location | Copy-to destinations |
|---|---|
| Page-level | other pages in the current chapter (**current page excluded**) + `New Page` + other chapters by name + `New Chapter` |
| In-panel / nested | `New Panel` only (plus sibling panels if they exist) |
| In Information Window | the window's other panels (`Panel 2`, …) + `New Panel` — **NOT** pages/chapters |

There is **no literal "This Page" entry** — same-place copy is the separate `Duplicate` item; map any spec wording of "Copy to This Page" onto `Duplicate`. Clicking `New Page` / `New Chapter` / a page name **auto-navigates** to the destination; **copy-to an existing page does NOT navigate** (title/URL stay stale — verify by the destination's content, not the URL).

**Target-remap rule** — Copy To carries the source/object binding but remaps the **target** only when a compatible grid already exists at the destination or is co-copied:
- **Cleared (born un-targeted)** on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible target co-copied) — common case for a lone selector.
- **Remapped** when copying to an **existing page that already holds a compatible grid** (e.g. an AM Selector auto-renames `Selector 1 → Selector 2` and binds onto the destination grid), or when the whole group is co-copied (Group Copy To remaps to the copied grid).
- **Trap:** even when `Copy to ▸ New Panel` co-copies a structural grid into the new panel, a **single** selector's target still **clears** (the grid lands empty/unbound — no auto-remap). Only Group Copy remaps to a co-copied grid.

#### C1 invariant gate — lone-selector "born un-targeted" is intended behavior

The **Cleared (born un-targeted)** outcome on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible grid co-copied) is **documented-correct behavior** for a lone selector — **not a defect**.

The C1 association-parity invariant (`xf_association_type_parity_across_remapping_on_copy_or_move`) covers whether association type is preserved when a selector is copied/moved and its target is remapped. Gate it on runtime predicate `co_copied`: **assert parity ONLY when `co_copied=true`** (existing-grid destination or Group Copy); **do not assert when `co_copied=false`** (lone-selector born-un-targeted) — invariant is intent-only, no defect raised. This is the design §10/§13 "0 false defects on the lone-selector control" guarantee. In the executor, `evaluateRuntimeGate('co_copied', {co_copied:false, group_vs_lone:'lone'})` returns `false`. `inv_id` = `sha1(pattern_id + ':' + invariant_index)` (stable across runs). Cross-reference: `skills/qa-browser-test/scripts/lib/invariantOracle.mjs`.

### Format-preserve across Duplicate and Copy To

Where a selector has any authorable format, **both Duplicate and Copy To preserve it** (format-preserve and target-preserve are independent — copies inherit formatting but reset target binding). Verification traps:

- **Format lands on inner nodes, not the FilterBox root.** Text colour/weight/font live on `.mstrmojo-DocSelector` / `.content` / option labels (`.item-wrapper`); container fill lives on the `.mstrmojo-TextBox` or FilterBox root. `getComputedStyle(filterBox).color` reads the default and falsely reports "format lost" — fingerprint the union of `[box, ...box.querySelectorAll('*')]` filtered to `offsetHeight>0`, or read the Format pane.
- **Selection-state white-text false negative.** A freshly Duplicated/Copied selector renders all options in the `item selected` highlight (white-on-blue), masking custom text colour. Read text colour from a **non-selected** option, or trust the Format pane. When the copy is un-targeted (a born-un-targeted Panel Selector renders `Select Target` with no LinkBar labels), **read-back via the Format pane**: open `Format`, switch to the `Text and Form` sub-tab, read the font dropdown / size input.
- **Copy Formatting → Paste Formatting carries only the visual format layer, NOT `Display Style`** — a Button-Bar source pasted onto a Link-Bar target stays Link Bar. Duplicate (full clone) preserves Display Style; Copy/Paste Formatting does not. Do not treat Display Style as a "format" for Copy/Paste-Formatting verification.

The selector's Format pane has up to 3 sub-tabs (`[aria-label="Selector Options"]` = Style/Selections, `[aria-label="Text and Form"]` = General Font/B-I-U/size/text-colour/Border + Selection Fill, `[aria-label="Title and Container"]` = Container Fill/Border/Radius/Shadow). For AM and Panel Selectors the Format pane is reached via the FORMAT menubar `Format Selected Container` (no data EDITOR pane); for E/V and Parameter selectors via the Context Menu `Format` item. See [../../_shared/dashboard-formatting.md](../../_shared/dashboard-formatting.md) for AntD font-size / color-picker gotchas.

### Re-find widgets by trait, never by cached id

Widget `mstrNNNN` ids **re-instantiate after every format edit, Duplicate, Copy To, Style change, page navigation, and every probe that changes selection**. Never cache an id across an operation — re-find by class + trait (selected state, computed style, panel membership, has-targets).

### Has-targets check must be FilterBox-scoped

The committed-target signal is `.btn-select-targets` **removed** from the **real (non-overlay)** widget. While a selector is selected, the Format pane renders a **ghost** `.btn-select-targets` (parent `.mstrmojo-VIPanelContents` / `.overlay`) that inflates any global count. Scope to the non-overlay box:

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-AMSelectorBox")).filter(v => v.offsetHeight>0 && !v.className.includes("overlay")).map(s => ({ targeted: !s.querySelector(".btn-select-targets") }))'
```

> **Value-param Parameter Selectors have NO functional `.btn-select-targets`** (one exists at rect 0,0 doing nothing). For this subtype check **value-input presence** (`!!fb.querySelector("input")`) + parameter source binding instead.

### Layout mode governs duplicate placement, not a literal 20px offset

On **free-form** pages a duplicate lands at a free-form offset (observed +16 to +468px across runs, not a flat 20px) on the same page/panel; on **Auto (responsive)** pages it **reflows/stacks** into the auto-flow (offsets like -54px, or auto-positioned above the original). Same-container placement and target-preservation invariants hold regardless of layout mode — the spec's "20px" is a label nuance.

### Transient server errors during Copy/Duplicate — dismiss and retry once

- A `Copy to <page>` can surface a transient `An error has occurred … no healthy upstream` mojoAlert (Envoy/Istio gateway, NOT a Copy-To defect). Its `.mstrmojo-Editor-curtain` then **intercepts all pointer events** (including page nav) until OK is clicked — dismiss the `[id^=mojoAlert]` OK button first, then retry.
- **Parameter Selector Duplicate** is occasionally intermittent (generic `An error has occurred` dialog on first attempt) — dismiss OK, sleep ~4s, retry once; it duplicates cleanly.

See [../../../interaction-skills/waits.md](../../../interaction-skills/waits.md) for the editor-pacing rule and the "session may have timed out" transient.

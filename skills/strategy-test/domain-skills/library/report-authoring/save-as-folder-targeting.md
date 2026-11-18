**Purpose:** The **folder-targeting** half of the report Save Report (Save As) dialog — reading and asserting the session-sticky **Save in** folder, retargeting through the `.mstrmojo-OBNavigatorPopup` tree, the clip/curtain and hidden-level traps that make a retarget silently no-op, and proving where a saved copy actually landed (browser-only, no REST). The **commit mechanics** (two-click Save vs one-click Save-As, `.okBtn` vs `.okButton`, the name/description fields, Confirm Overwrite, the Save-As dirty-flag defect) live in [./save-and-save-as.md](./save-and-save-as.md) — cross-reference it rather than re-deriving them here.
**Related:** [./save-and-save-as.md](./save-and-save-as.md), [./save-commit-oracle.md](./save-commit-oracle.md), [./object-browser.md](./object-browser.md), [./template-and-certify.md](./template-and-certify.md), [./README.md](./README.md), [../report-editor.md](../report-editor.md)
## After the first Save As of a never-saved blank report into a Shared Reports subfolder, reopening File > Save As does NOT default Save in to that object's own folder. Name prefills 'New Report' and Save in stays Shared Reports (the parent). Placement proof (A) in save-as-folder-targeting.md therefore fails on this path. Reliable oracle: Browse Folders deep link /app/<projId>/folder/<folderId>?type=8 and read ol.mstrd-folderPath plus the ag-grid name/type row.

```text
playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<projId>/folder/<folderId>?type=8'
# poll ol.mstrd-folderPath === 'MicroStrategy Tutorial > Shared Reports > an earlier run'
# row-id 'row-id-<objId>_<projId>'; .ag-cell[col-id=name]/objectType === RPT_ReportShortcutSrc_001 / Report
# do NOT treat a post-save File>Save As Save-in of Shared Reports as the object's folder
```

Evidence: an earlier run object unit RPT_ReportShortcutSrc_001; screenshots 009-save-in-an earlier run.png 011-reopen-save-as-folder-proof.png 012-live-folder-listing.png. Pre-commit Save in leaves were ['Save in:','an earlier run']; immediate File>Save As reopen showed Name 'New Report' and Save in Shared Reports.
## In .mstrmojo-SaveAsEditor, .mstrmojo-DropDownButton-iconNode is NOT unique to Save in. The Save as type combo (value Grid) is also a DropDownButton and wins querySelector, so a naive iconNode.textContent read returns 'Grid' while Save in is a different combo. Read Save in from visible .mstrmojo-OB-titleTable leaves (['Save in:', '<folder>']).

```text
const vis = e => { const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0 && r.height>0 && s.visibility!=='hidden' && s.display!=='none'; };
const tt = document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e => e.children.length===0 && (e.textContent||'').trim() && vis(e)).map(e => e.textContent.trim());
# => ['Save in:', 'an earlier run']  — do NOT use querySelector('.mstrmojo-DropDownButton-iconNode').textContent
```

Evidence: an earlier run object unit RPT_ReportShortcutSrc_001; screenshot 008-save-as-dialog.png. querySelector('.mstrmojo-DropDownButton-iconNode').textContent was 'Grid' while the visible Save in combo showed Shared Reports.
## Double-clicking a target folder in .mstrmojo-SaveAsEditor's lower OBList to set Save in also type-ahead-selects an existing child object and copies that child's name into input.mstrmojo-SaveAsEditor-nameInput. After entering an earlier run, Save in correctly became an earlier run but Name flipped from RPT_StandaloneFilter_001 to RPT_MultiQual_001. A blind .okButton at that point would overwrite the sibling. Re-fill the intended name AFTER folder retarget, then re-assert both Name and Save in immediately before Save.

```text
# after dblclick of target folder in .mstrmojo-itemwrap:
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'RPT_StandaloneFilter_001'
# MANDATORY pre-Save assert (Name AND Save in):
const vis=e=>e&&e.offsetHeight>0; const tt=[...document.querySelectorAll('.mstrmojo-OB-titleTable')].filter(vis)[0];
({ name: document.querySelector('.mstrmojo-SaveAsEditor-nameInput').value,
  saveIn: [...tt.querySelectorAll('*')].filter(e=>vis(e)&&e.children.length===0).map(e=>e.textContent.trim()).filter(Boolean) })
# expect name==='RPT_StandaloneFilter_001' AND saveIn===['Save in:','an earlier run'] THEN .okButton
```

Evidence: an earlier run object unit RPT_StandaloneFilter_001; screenshot 013-save-in-an earlier run.png. Name was filled RPT_StandaloneFilter_001; after double-clicking folder an earlier run the nameInput became RPT_MultiQual_001 (a sibling already in that folder).
## Report Save As cannot walk up from Shared Reports into Public Filters, but the dialog Search box can match folder name FLD_Dest_001 and double-click enters it.

```text
playwright-cli fill '.mstrmojo-SaveAsEditor .mstrmojo-SearchBox-input' 'FLD_Dest_001'
playwright-cli press Enter
# visible .mstrmojo-itemwrap text FLD_Dest_001; real dblclick (two mousedown/mouseup, no sleep) sets Save in to FLD_Dest_001
# then re-fill name and assert ['Save in:','FLD_Dest_001'] before .okButton
```

Evidence: Report File>Save As tree only listed Shared Reports / an earlier run / My Reports; Up One Level was disabled at Shared Reports so Public Objects>Filters was not walkable. Filling .mstrmojo-SearchBox-input with FLD_Dest_001 and Enter listed the folder row; double-click entered it (Save in FLD_Dest_001, children (Empty) then later the saved report).
## Report File>Save As search for FLD_Dest_001 returns (Empty) while Save in is a Shared Reports subfolder; Up One Level to Shared Reports first, then search.

```text
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-OBListItemIcon.up'
# wait Save in Shared Reports
playwright-cli fill '.mstrmojo-SaveAsEditor .mstrmojo-SearchBox-input' 'FLD_Dest_001'
playwright-cli press Enter
# then real dblclick the FLD_Dest_001 itemwrap
```

Evidence: File > Save As on RPT_MultiQual_001 with Save in an earlier run. Filling .mstrmojo-SaveAsEditor .mstrmojo-SearchBox-input FLD_Dest_001 + Enter listed only (Empty). After Up One Level to Shared Reports, the same search listed FLD_Dest_001; real dblclick set Save in to FLD_Dest_001.
## Save as a Filter Save in must be read from visible .mstrmojo-OB-titleTable leaves; the first .mstrmojo-DropDownButton-iconNode is the hidden Grid type combo, and the Save Filter label is 'Save in' without a colon.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const d=document.querySelector('.mstrmojo-SaveAsEditor');
const tt=d.querySelector('.mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>(e.textContent||'').replace(/ /g,' ').trim());
# Save Filter => ['Save in','Shared Filters']
# File>Save As => ['Save in:','<folder>']
# Cancel: [...d.querySelectorAll('.mstrmojo-Button-text')].find(e=>e.textContent.trim()==='Cancel'&&vis(e))
```

Evidence: an earlier run scenario-59 Save Filter dialog. querySelector('.mstrmojo-SaveAsEditor .mstrmojo-DropDownButton-iconNode').textContent was 'Grid' (vis false, 0x0). Two iconNodes: [{text:'Grid',vis:false},{text:'Shared Filters',vis:true,w:232,h:22}]. Visible .mstrmojo-OB-titleTable leaves were ['Save in','Shared Filters'] without a colon (File > Save As uses ['Save in:', '<folder>']). [role=dialog]=0. Cancel is .mstrmojo-Button-text Cancel; .cancelButton absent; native button count 0.
## Save Filter navigator has no Public Filters root; reseed from Shared Filters (Public Objects > Filters alias) then dblclick FLD_DupName_001.

```text
const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;}; const nodes=[...document.querySelectorAll('.mstrmojo-OBNavigatorPopup .mstrmojo-TreeNode-text')].filter(vis).map(e=>(e.textContent||'').replace(/ /g,' ').trim()); // => ['Shared Filters','Shared Reports','My Reports','My Objects'] — no Public Filters. Click Shared Filters centre, then scrollIntoView + two mousedown/mouseup on .mstrmojo-itemwrap text FLD_DupName_001. Assert visible .mstrmojo-OB-titleTable leaves ['Save in','FLD_DupName_001'] before .okButton.
```

Evidence: Save as a Filter .mstrmojo-SaveAsEditor on RPT_MultiQual_001. Opening .mstrmojo-DropDownButton mounted .mstrmojo-OBNavigatorPopup with four TreeNode-text roots: Shared Filters, Shared Reports, My Reports, My Objects (U+00A0 between words). Zero nodes named Public Filters. Clicking Shared Filters then double-clicking FLD_DupName_001 in visible .mstrmojo-itemwrap set Save in to FLD_DupName_001. Screenshot 007-save-in-tree.png.
## Save-in TreeNode-text uses U+00A0; a bash-escaped \\s match for Shared Filters returns MISSING. Dump char codes then click coords, or replace(/\u00a0/g,' ').

```text
const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;}; const nodes=[...document.querySelectorAll('.mstrmojo-OBNavigatorPopup .mstrmojo-TreeNode-text')].filter(vis).map(e=>({t:(e.textContent||'').replace(/\u00a0/g,' ').trim(), codes:[...e.textContent].map(c=>c.charCodeAt(0)), cx:Math.round(e.getBoundingClientRect().x+e.getBoundingClientRect().width/2), cy:Math.round(e.getBoundingClientRect().y+e.getBoundingClientRect().height/2)})); // do NOT CX=$(eval ... return MISSING) into mousemove
```

Evidence: After opening Save-in dropdown, eval matching TreeNode-text with replace(/\s+/g,' ') === 'Shared Filters' returned MISSING and playwright-cli mousemove crashed (x argument expected number, received MISSING). Immediate dump of visible .mstrmojo-TreeNode-text char codes was [83,104,97,114,101,100,160,70,...] (U+00A0). Clicking dumped centre 883,452 hit SPAN.mstrmojo-TreeNode-text Shared Filters and closed the popup with Save in Shared Filters.
## The Save-As dialog is a legacy mstrmojo editor invisible to `[role=dialog]`; its folder-targeting widget map

`File > Save As...` opens `.mstrmojo-SaveAsEditor` — NOT an ant-modal and NOT exposed as `[role=dialog]`. A `[role=dialog]` / `.ant-modal` probe returns 0 while the dialog is fully visible (~452x632, `display:block`), which reads as "the dialog never opened" and sends agents down a false path. Locate it by class, and read the target folder from the `Save in:` dropdown button.

```text
# Save As dialog is NOT [role=dialog] / .ant-modal -- locate via .mstrmojo-SaveAsEditor
playwright-cli --raw eval '() => { const r=document.querySelector(".mstrmojo-SaveAsEditor"); return { open: !!r && r.offsetHeight>0, name: r.querySelector(".mstrmojo-SaveAsEditor-nameInput").value, saveIn: r.querySelector(".mstrmojo-DropDownButton-iconNode").textContent }; }'
# widget map (folder-targeting only; fields/commit -> save-and-save-as.md):
#   name        = input.mstrmojo-SaveAsEditor-nameInput
#   'Save in:'  = .mstrmojo-DropDownButton-iconNode (a.k.a. -boxNode) textContent  -> LEAF folder name only
#   folder tree = .mstrmojo-OBNavigatorPopup (mounts on opening the Save-in dropdown)
#   browse list = .mstrmojo-itemwrap / .mstrmojo-OBListItemText / .mstrmojo-OBListItem rows (dblclick to enter)
#   commit      = .okButton (label 'Save')   |   Cancel = .mstrmojo-Button leaf text 'Cancel' (no class alias)
```

## `Save in` is session-sticky across objects, units, and tickets on 11.6.0800-era builds (11.6.1200 falls back to the source folder instead; see [./save-commit-oracle.md](./save-commit-oracle.md)) — assert it before every commit

The `Save in` folder is NOT derived from the source object's own parent folder. It retains the last folder saved into by ANY prior report in the shared browser session — across objects, across units, and even across tickets. It has been observed opening on the foreign folder `BCDA-9155` (a different ticket's folder left by an earlier unit) and on unrelated residue like `bxu`. A blind commit silently misfiles the copy: the save succeeds, the editor rebinds to the copy, the title looks right, and the error only surfaces much later when a downstream scenario cannot find its fixture. Reading `Save in` costs one eval and prevents a whole misfiled run — so gate every `.okButton` click on it.

```text
# ASSERT the sticky target BEFORE every commit
playwright-cli --raw eval '() => document.querySelector(".mstrmojo-SaveAsEditor .mstrmojo-DropDownButton-iconNode").textContent.trim()'
#   -> returns e.g. 'BCDA-9155' (foreign, from a prior unit) when you intended <TARGET>
```

Reading the target from the `.mstrmojo-OB-titleTable` title row is more robust, but ONLY if you filter to VISIBLE leaves: the closed navigator tree's nodes persist in that table as hidden leaves, so a naive `textContent` read returns `['Save in:','Shared Reports','BCDA-9155','My Reports']` and a folder assertion built on it will pass on the wrong folder.

```text
// visible-only leaf read == ['Save in:', '<folder>']  (hidden closed-tree nodes pollute a naive read)
const vis = e => { const r=e.getBoundingClientRect(); const s=getComputedStyle(e);
  return r.width>0 && r.height>0 && s.visibility!=='hidden' && s.display!=='none'; };
const tt = document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e => e.children.length===0 && (e.textContent||'').trim() && vis(e))
  .map(e => e.textContent.trim());   // => ['Save in:', '<TARGET>']  -- assert this immediately before .okButton
```

## Retarget by reseeding from a root node, then double-click the target in the lower browse list

The `Save in` navigator tree (`.mstrmojo-OBNavigatorPopup`) lazily renders ONLY the ancestor path of the sticky folder — sibling target folders are absent, so there is nothing to click directly. Reseed the browse list from a root: open the `Save in` dropdown, click the **`Shared Reports` ROOT** `.mstrmojo-TreeNode-text` node, which loads all its child folders into the dialog's lower list. Retarget is **two-stage** — clicking a tree node only selects-and-closes the popup (it does NOT drill in); the subfolder must then be **double-clicked** in the lower list, which repopulates with that node's children. The target row is often below the fold, so `scrollIntoView` it first. A `title='Up One Level'` control (`.mstrmojo-OBListItemIcon.up`) walks toward the parent one step at a time.

```text
# 1. open the Save-in dropdown (real-pointer click on the .mstrmojo-DropDownButton combo)
# 2. reseed: click the 'Shared Reports' ROOT node -> lower list now lists ALL sibling folders
playwright-cli --raw eval '() => { const norm=s=>(s||"").replace(/\s+/g," ").trim();  // \s matches U+00A0 in tree labels
  const t=[...document.querySelectorAll(".mstrmojo-OBNavigatorPopup .mstrmojo-TreeNode-text")].find(e=>norm(e.textContent)==="Shared Reports");
  const r=t.getBoundingClientRect(); return {cx:Math.round(r.x+r.width/2), cy:Math.round(r.y+r.height/2)}; }'
# 3. scroll the target row into view, then DOUBLE-click it to ENTER the folder (single click only selects):
playwright-cli --raw eval '() => { const rows=[...document.querySelector(".mstrmojo-SaveAsEditor").querySelectorAll(".mstrmojo-itemwrap")].filter(e=>e.offsetHeight>0);
  const t=rows.find(e=>e.textContent.trim()==="<TARGET>"); t.scrollIntoView({block:"center"});
  const r=t.getBoundingClientRect(); return {cx:Math.round(r.x+r.width/2), cy:Math.round(r.y+r.height/2)}; }'
# dblclick = two back-to-back mousedown/mouseup pairs (playwright-cli dblclick can crash the CLI on this dialog)
# 4. re-assert Save in === <TARGET>, THEN click .okButton
```

Note: `Save in` sticky is NOT always wrong — it carries over from the previous unit, so it is correct when the prior unit already targeted the same folder. Assert, do not blindly retarget.

## Some builds mount the folder tree only while the dropdown is open, with a stale second listing

A dialog variant exposes NO persistent tree at all: the tree mounts inside `.mstrmojo-OBNavigatorPopup` ONLY while the `Save in:` `.mstrmojo-DropDownButton` (`#mstr233`) popup is open. Querying `.mstrmojo-TreeNode-text` while it is closed returns `[]`, which looks like the control is missing — an agent that greps for it concludes retarget is impossible and saves into whatever sticky folder it inherited. Two extra traps: (1) the object browser mounts **two** `.mstrmojo-BookletPage` listings and the STALE one keeps the previous folder's items — filter by `getComputedStyle(p).display !== 'none'` or you read the old folder; (2) tree labels contain `U+00A0`, so normalize with `/\s+/` (a literal NBSP inside a shell-quoted `replace` silently becomes a plain space and matches nothing).

```text
# open the path dropdown (real-pointer mousedown/mouseup on #mstr233 .mstrmojo-DropDownButton-boxNode) -> tree mounts NOW
# read ONLY the visible booklet page (the stale one keeps the previous folder's items):
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrmojo-SaveAsEditor");
  const page=[...d.querySelectorAll(".mstrmojo-BookletPage")].find(p=>getComputedStyle(p).display!=="none");
  return [...page.querySelectorAll(".mstrmojo-OBListItemText")].map(e=>e.textContent.trim()); }'
# ancestor click selects-and-closes; then double-click the target folder in that visible list. Commit = .okButton.
```

## Folder rows below the dialog fold hit the modal curtain, so clicks silently no-op

The folder list (`.mstrmojo-ListBase2.mstrmojo-OBList`) renders TALLER than the dialog (e.g. OBList 414x1450 inside a 452x662 dialog) and is clipped by the dialog's overflow. Rows below the dialog bottom still report `offsetParent!==null` and a positive `getBoundingClientRect`, so every "is it visible" heuristic says yes — but `document.elementFromPoint` at their centre returns `.mstrmojo-Editor-curtain` (the modal backdrop, z-index 1). Clicks land on the curtain and do nothing, indistinguishable from a missed React handler. This is what makes a folder retarget appear impossible. Fix: `scrollIntoView`, RE-READ the rect, and assert the hit target is the row itself before clicking. The same clipping bites the 13-row **Show Subtotals** dialog (`.mstr-rc-dialog`, ~550x428) whose lower Applied-Level selects sit past the dialog bottom.

```text
// Never trust offsetParent/rect alone inside mstrmojo dialogs - assert the real hit target:
const el = [...document.querySelectorAll('.mstrmojo-OBListItemText')].find(e => e.textContent.trim() === '<TARGET>');
el.scrollIntoView({ block: 'center' });
const r = el.getBoundingClientRect();
const cx = Math.round(r.x + r.width / 2), cy = Math.round(r.y + r.height / 2);
const top = document.elementFromPoint(cx, cy);
const clickable = el.contains(top) || el === top;  // false => still behind .mstrmojo-Editor-curtain, do NOT click yet
// only then: mousemove cx cy; mousedown; mouseup; mousedown; mouseup   (dblclick to drill into the folder)
```

Related trap: a naive `.mstrmojo-OBList .mstrmojo-OBListItem` query returns the UNION of every browse level visited, because prior levels stay mounted as hidden sibling `.mstrmojo-OBList` nodes (e.g. 80 items across two levels). Only one OBList has a non-zero rect — filter to it before counting/listing folder contents, or an assertion passes against a stale level.

## The dialog's Search box matches object names, not folder names; a new folder is cached until reopen

Two folder-browse surprises: (1) the folder-browser `Search...` box matches **object** names, NOT folder names — searching for a brand-new EMPTY folder returns `(Empty)`; browse the paginated list instead. (2) A folder created via the dialog's `New Folder` button (Create Folder → Name → OK) IS persisted immediately, but the dialog's folder list is cached and does NOT show it until the dialog is **Cancelled and reopened** (`File > Save As` again). After reopen the new folder appears and can be double-clicked to set `Save in`.

```text
# to see a folder you just created in-dialog: Cancel -> reopen File > Save As -> browse-up to the parent -> the new folder is now listed -> dblclick to enter.
# the Search box will NOT find an empty folder (it matches object names) -- browse, don't search.
```

## Prove where an object landed without REST: reopen Save-As, or browse Public Objects > Reports

Stage placement proofs must confirm an object landed in the requested folder, but the obvious signals both lie: the Save-As `Save in` is session-sticky (it can read the intended folder even if the object went elsewhere), and the report editor's `.report-footer` / `.object-path` breadcrumb renders **empty** after a Save-As rebind. Two browser-only proofs work:

**(A) Reopen Save-As on the SAVED object.** The dialog defaults `Save in` to that object's OWN folder and lists that folder's children, so both the path and a growing count prove placement. Then Cancel without saving. Note the Library HOME search (`input[data-feature-id=navbar-search-input]` + Enter) does NOT find reports saved into Shared Reports folders — home only indexes library-added items, so a zero-result search there is NOT evidence the object is missing.

```text
# reopen Save As on the object, read Save-in + children, then Cancel (never commit)
playwright-cli --raw eval '() => { const r=document.querySelector(".mstrmojo-SaveAsEditor");
  return { saveIn: r.querySelector(".mstrmojo-DropDownButton-iconNode").textContent,
           children: [...r.querySelectorAll(".mstrmojo-itemwrap")].filter(e=>e.offsetHeight>0).map(e=>e.textContent.trim()) }; }'
# => { saveIn: '<TARGET>', children: [... 'RPT_MyNewObject' ...] }  -- count grows by exactly 1 vs pre-commit
```

**(B) Browse the ALL OBJECTS tree.** Trap: the Library-facing folder `Shared Reports` has **no node by that name** in the ALL OBJECTS tree — it maps to the underlying `Public Objects > Reports` folder, so a search for a literal `Shared Reports` node returns `[]`. Expand `Public Objects > Reports > <folder>` and read the child-indent nodes; a second entry per created name means a duplicate Save-As committed.

```text
// mount the tree: click '[aria-label="Toggle Tree Mode"]' ; expand by tagging each node's switcher then real-clicking it
// (a JS .click() on the node BROWSES INTO it instead of expanding)
// 'Shared Reports' IS 'Public Objects > Reports'; read contents at the child indent depth:
[...document.querySelectorAll('.ant-tree-treenode')]
  .filter(n => n.querySelectorAll('.ant-tree-indent-unit').length === 3)
  .map(n => n.querySelector('.ant-tree-title').textContent.trim());
```

## Dismiss the read-only reopen with Cancel-by-text — there is no `.cancelButton` alias

The reopen-to-prove flow REQUIRES dismissing the dialog without committing. But the `.mstrmojo-SaveAsEditor` contains ZERO native `<button>` elements (`querySelectorAll('.mstrmojo-SaveAsEditor button')` returns `[]`), and while the commit path has a class alias (`.okButton`), the dismiss path has NONE — a `.cancelButton` lookup silently finds nothing and the modal stays open, blocking every later step in a shared session (worst case, a re-clicked Save commits a duplicate). Locate Cancel by exact leaf text on `.mstrmojo-Button-text`, then click its `.mstrmojo-Button` ancestor.

```text
// WRONG: querySelector('.mstrmojo-SaveAsEditor button') -> null ; '.cancelButton' -> null (no alias)
const d = document.querySelector('.mstrmojo-SaveAsEditor');
const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
const leaf = [...d.querySelectorAll('.mstrmojo-Button-text')].find(e => e.textContent.trim() === 'Cancel' && vis(e));
(leaf.closest('.mstrmojo-Button') || leaf).setAttribute('data-qa-cancel', '1');
// then: playwright-cli click '[data-qa-cancel="1"]'   (real click on the tagged selector)
```

Seen across the report editor on Library 26.07 / 26.08 (tec-l-1183620, MicroStrategy Tutorial) building Save-As copies of `BaseReport` / `product sales report` into `Public Objects > Reports` subfolders, with `BCDA-9155` recurring as the sticky foreign folder.

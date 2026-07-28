**Purpose:** Verified workflows for creating and configuring Documents in Library — template selection, dataset addition, prompt handling, and Save As to a specific folder.
**Related:** [./report-authoring.md](./report-authoring.md), [./report-editor.md](./report-editor.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md)
## In the Library RWD document Save dialog (mstrmojo SaveAsEditor, widget key 'mstr-rwd-save-as-editor'), typing the Name via playwright-cli fill/type + Tab does NOT commit to the widget's own name model: the input DOM value shows the typed name but the widget saves under the default 'New Document', producing a Confirm Overwrite for the wrong object. Set the widget's name property directly (mstrmojo.all['mstr-rwd-save-as-editor'].name) then click Save. Also: RWD Document Save/Save As shows only a Confirm Overwrite dialog on a name collision and NO user-comment / change-journal dialog after confirming - so Document objects are not wired to the Save comment prompt.

```text
playwright-cli --raw eval '() => { const o=mstrmojo.all["mstr-rwd-save-as-editor"]; o.name="DOC_Editable"; const i=document.getElementById(o.editorNode?o.editorNode.id:"mstr95"); return o.name; }'
# then click the dialog Save button; on collision a 'Confirm Overwrite' appears (Yes/No), NO comment dialog follows.
```

Evidence: an earlier run unit DOC_Editable; Library 26.07 RWD document editor
## In the RWD (mstrWeb) document editor inside iframe[title=RWD-edit], the ribbon tab labels are UPPERCASED BY CSS text-transform. textContent is Title Case ('Insert'), innerText is 'INSERT'. A querySelectorAll('*') scan filtered on textContent==='INSERT' therefore returns ZERO matches even though document.body.innerText clearly shows 'INSERT' - which reads as 'the menu is not in this frame' and sends you hunting through nested iframes. Match on innerText, or match the Title Case string; playwright-cli snapshot accessible names are also Title Case ('Insert', 'Grid').

```text
# WRONG - 0 matches (textContent is 'Insert', not 'INSERT')
# [...d.querySelectorAll('*')].filter(e => (e.textContent||'').trim()==='INSERT')

# RIGHT - innerText reflects the CSS text-transform
playwright-cli --raw eval '() => { const d=document.querySelector("iframe[title=RWD-edit]").contentDocument; const tb=d.getElementById("mstrWebT1"); return [...tb.querySelectorAll("*")].filter(e=>(e.innerText||"").trim()==="INSERT").length; }'
# and the snapshot ref is under the Title Case name:
playwright-cli snapshot | grep '"Insert"'
```

Evidence: run 20260728T100433Z-e4466533, unit DOC_Subscribable, Library 26.08 RWD document editor on tec-l-1183620; iframe[title=RWD-edit]
## Insert > Grid in the Library RWD document editor is a RUBBER-BAND tool, not a one-click insert. Selecting Category + Revenue in DATASET OBJECTS and clicking the Grid ribbon tool inserts NOTHING and raises no error (the panel still reads 'Add Content'); the tool arms the cursor and you must then drag a rectangle on the panel. The dataset selection is NOT carried into the new grid either - the grid lands empty with three drop zones ('Drop objects here to add rows/columns', 'Drop Metrics here to add data') that each need their own pixel drag from the DATASET OBJECTS tree. Gate on the panel innerText flipping from 'Add Content' to the drop-zone strings.

```text
# 1. arm the tool (snapshot ref of the Insert-ribbon 'Grid' generic), then RUBBER-BAND on the panel
playwright-cli click <grid-tool-ref>
playwright-cli mousemove 400 320; sleep 1; playwright-cli mousedown; sleep 1
playwright-cli mousemove 600 420; sleep 1; playwright-cli mousemove 900 560; sleep 1
playwright-cli mouseup
# => panel innerText now contains 'Drop objects here to add rows'

# 2. drag each object from the tree into its drop zone; compute the target from the iframe offset
playwright-cli --raw eval '() => { const d=document.querySelector("iframe[title=RWD-edit]").contentDocument; const ns=[...d.querySelectorAll("*")].filter(e=>/Drop Metrics here to add data/.test(e.textContent||"")); const n=ns[ns.length-1]; const r=n.getBoundingClientRect(); const f=document.querySelector("iframe[title=RWD-edit]").getBoundingClientRect(); return {cx:Math.round(f.x+r.x+r.width/2), cy:Math.round(f.y+r.y+r.height/2)}; }'
# => then mousemove/mousedown/(4-5 intermediate mousemoves)/mouseup onto cx,cy
```

Evidence: run 20260728T100433Z-e4466533, unit DOC_Subscribable, document 3C5825571B40942EDF5E1CA344B12CBE; Library 26.08 RWD editor, template '01 Blank Interactive Document'
## Targeting a deep folder in the RWD 'Save Document' dialog: the Save-in object browser paginates at 5 ITEMS PER PAGE (Shared Reports was '1 2 3 4 5 of 5 pages'), so the target folder is usually not on screen - and a coordinate computed for an off-page row lands outside the clipped list. The location dropdown is a mstrmojo-DropDownButton whose tree holds only the two roots (My Reports / Shared Reports); pick the root there, then narrow with the dialog's OWN .mstrmojo-SearchBox-input (Enter commits), then enter the folder with a synthesized double-click. `playwright-cli dblclick` still crashes, so use two back-to-back mousedown/mouseup pairs with no sleep between them. Success oracle: the Save-in button label itself changes to the folder name.

```text
playwright-cli click '#mstr70 .mstrmojo-DropDownButton-iconNode'      # open the Save-in tree (roots only)
playwright-cli click '#mstr136 .mstrmojo-TreeNode-div'                # 'Shared Reports'
playwright-cli fill '.mstrmojo-SaveAs-OB .mstrmojo-SearchBox-input' 'an earlier run'
playwright-cli press Enter; sleep 6
# two separate evals for the two coords (zsh does not word-split a single 'X Y' variable)
CX=$(playwright-cli --raw eval '() => { const n=[...document.querySelector(".mstrmojo-SaveAs-OB").querySelectorAll("*")].filter(e=>e.children.length===0 && e.textContent.trim()==="an earlier run" && e.offsetHeight>0)[0]; const r=n.getBoundingClientRect(); return Math.round(r.x+r.width/2); }' | tail -1 | tr -d '"')
CY=$(playwright-cli --raw eval '() => { const n=[...document.querySelector(".mstrmojo-SaveAs-OB").querySelectorAll("*")].filter(e=>e.children.length===0 && e.textContent.trim()==="an earlier run" && e.offsetHeight>0)[0]; const r=n.getBoundingClientRect(); return Math.round(r.y+r.height/2); }' | tail -1 | tr -d '"')
playwright-cli mousemove "$CX" "$CY"; sleep 1
playwright-cli mousedown; playwright-cli mouseup
playwright-cli mousedown; playwright-cli mouseup      # no sleep between the pairs
# oracle: #mstr70 .mstrmojo-DropDownButton-iconNode now reads 'an earlier run'
playwright-cli --raw eval '() => { const o=mstrmojo.all["mstr-rwd-save-as-editor"]; o.name="DOC_Subscribable"; return o.name; }'
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
```

Evidence: run 20260728T100433Z-e4466533, unit DOC_Subscribable; mstrmojo SaveAsEditor widget key 'mstr-rwd-save-as-editor', Library 26.08 tec-l-1183620
## Create a new document

From Library home: Create New → Document → Select Project dialog → template picker iframe.

```bash
playwright-cli click e<create-new-ref>         # button "Create New"
playwright-cli click e<document-menuitem-ref>  # menuitem "Document"
# Select Project dialog appears — project is often pre-selected
playwright-cli click e<ok-button-ref>          # button "OK"
# Template picker opens inside the RWD-edit iframe
playwright-cli click f3e<blank-interactive-ref>  # "01 Blank Interactive Document" (1st template)
```

**Gotcha:** The template picker runs inside an `iframe[title="RWD-edit"]` — all refs use the `f3e` prefix. Clicking a template item (not double-click) is enough to select it and open the editor.

## Add a dataset to the document

After the template loads, the blank canvas shows an "Add a dataset" button (inside the same iframe).

```bash
playwright-cli click f3e<add-dataset-ref>      # button "Add a dataset"

# Dataset browser opens — navigate via single-click links (NOT double-click)
playwright-cli click f3e<strategy-test-link>   # link "_strategy-test"
playwright-cli click f3e<report-subfolder>     # link "report"
playwright-cli click f3e<report-name-ref>      # generic with report name — click to select
playwright-cli click f3e<ok-ref>               # button "OK"
```

**Gotcha:** The dataset browser uses **single-click links** for folder navigation. This is different from the Save As dialog, where double-clicking a folder generic navigates into it.

## Handle prompts when adding a prompted dataset

If the selected report has prompts, a Prompt dialog appears in the **outer document** (not the iframe) immediately after clicking OK. The dataset does not load until the prompt is answered.

```bash
# Prompt dialog appears in outer page context (e-prefixed refs):
playwright-cli click e<add-button-ref>    # button "Add" — moves highlighted attribute to Selected
playwright-cli click e<apply-button-ref>  # button "Apply" — confirms answers and loads dataset
# Success: URL changes to .../K36/edit and Dataset Objects panel shows the report's objects
```

**Gotcha:** At least one item must be in the "Selected:" list or Apply stays enabled but the prompt validation error fires. The Prompt dialog is the same UI as the viewer prompt — Available/Selected dual listbox with Add/Remove buttons.

## Save to a specific folder (Save As)

Use **File menu → Save As...** from the outer navigation (not the toolbar Save inside the iframe, which saves in-place without a folder picker).

```bash
playwright-cli click e<file-menu-ref>       # generic "File" in outer menubar
playwright-cli click e<save-as-menuitem>    # menuitem "Save As..."

playwright-cli fill e<name-textbox-ref> "my-document-name"   # 1st textbox in dialog (Name row)

# Change "Save in:" location by clicking the current-location text
playwright-cli click e<save-in-value-ref>   # generic showing current location (e.g., "My Reports")
playwright-cli click e<shared-reports-opt>  # generic "Shared Reports" in the quick-nav dropdown

# Navigate into subfolders by double-clicking the folder generic
# Tooltip format: "MicroStrategy Tutorial > Public Objects > Shared Reports > <folder>"
playwright-cli dblclick e<strategy-test-generic>  # navigate into _strategy-test
playwright-cli dblclick e<document-generic>       # navigate into document

playwright-cli click e<save-btn-ref>        # button "Save" — confirms save
# Success: URL changes from ?isNew=true to stable document-ID path
```

**Gotcha:** The `&nbsp;` button next to the "Save in:" row does NOT navigate up a level. The dropdown is opened by clicking the current location text itself. Recent navigation targets (e.g., "document", "dashboard", "report") appear as shortcuts in the dropdown alongside "My Reports" and "Shared Reports".

## Evidence

session 2026-04-25 — document `strategy-test prompted revenue document` (ID: 3B4FF153D146DAD5F82037A9680977E2) saved to MicroStrategy Tutorial > Shared Reports > _strategy-test > document.

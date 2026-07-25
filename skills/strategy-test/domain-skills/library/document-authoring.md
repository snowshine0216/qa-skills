**Purpose:** Verified workflows for creating and configuring Documents in Library — template selection, dataset addition, prompt handling, and Save As to a specific folder.
**Related:** [./report-authoring.md](./report-authoring.md), [./report-editor.md](./report-editor.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md)
## In the Library RWD document Save dialog (mstrmojo SaveAsEditor, widget key 'mstr-rwd-save-as-editor'), typing the Name via playwright-cli fill/type + Tab does NOT commit to the widget's own name model: the input DOM value shows the typed name but the widget saves under the default 'New Document', producing a Confirm Overwrite for the wrong object. Set the widget's name property directly (mstrmojo.all['mstr-rwd-save-as-editor'].name) then click Save. Also: RWD Document Save/Save As shows only a Confirm Overwrite dialog on a name collision and NO user-comment / change-journal dialog after confirming - so Document objects are not wired to the Save comment prompt.

```text
playwright-cli --raw eval '() => { const o=mstrmojo.all["mstr-rwd-save-as-editor"]; o.name="DOC_Editable"; const i=document.getElementById(o.editorNode?o.editorNode.id:"mstr95"); return o.name; }'
# then click the dialog Save button; on collision a 'Confirm Overwrite' appears (Yes/No), NO comment dialog follows.
```

Evidence: an earlier run unit DOC_Editable; Library 26.07 RWD document editor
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

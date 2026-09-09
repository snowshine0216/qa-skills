**Purpose:** Drive the Library workstation attribute editor (`/apps/workstation/#/objects` → right-click attribute → Edit) — duplicate / rename / set Element display / save. This is the only browser-reachable surface that can change an attribute's Element display (BI Web 2021 cannot).
**Related:** [./README.md](./README.md), [./schema-lock.md](./schema-lock.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)
## Workstation #attributeEditor Name is not dirtied by a DOM/native setter (Save stays disabled; breadcrumb still shows Category (1)). playwright-cli fill on the snapshot Name textbox works, but later snapshots collapse #attributeEditor to an empty iframe [active] whose children are unreachable via click or CSS. Reliable rename: playwright-cli run-code with page.frameLocator('#attributeEditor').getByRole('textbox', { name: 'Name' }).fill(...) then .blur(). run-code that uses document.getElementById fails with 'document is not defined' (node context). After changeset commit, close with Cancel, not Save and Close. Save control is a button labelled Show that contains Save / Save and Close / Save and New.

```text
playwright-cli run-code "async page => { const f = page.frameLocator('#attributeEditor'); const n = f.getByRole('textbox', { name: 'Name' }); await n.fill('Object Category'); await n.blur(); }"
# then click Save (button text Show wrapping Save) and wait changeset commit 201; then Cancel to close
```

Evidence: an earlier run object unit RPT_MultiQual_001; screenshots 007-attr-editor-name.png 008-after-type-name.png 009-cat2-renamed.png
## Iframe structure

`/MicroStrategyLibrary/apps/workstation/#/objects` hosts two iframes:

| Frame id | Plugin | Purpose |
|---|---|---|
| `globalSearch` | `workstation-global-search` | Top-bar search |
| `objectsBlade` | `workstation-analysis-objects` | Project picker + objects grid |

Opening the editor (`right-click attribute → Edit`) injects a third iframe:

| Frame id | Plugin |
|---|---|
| `attributeEditor` | `workstation-attribute-editor` |

```javascript
// Reach into the objects grid
document.getElementById("objectsBlade").contentDocument
// Reach into the attribute editor (only after Edit is clicked)
document.getElementById("attributeEditor").contentDocument
```

## Editor URL pattern

```
/MicroStrategyLibrary/apps/workstation/#/objects/<attributeId>?windowId=attributeEditor&editorCtx=<base64-json>
```

`editorCtx` is base64 of `{"objectType":"Attribute","projectId":"<projectId>","objectServerType":12}`. **Direct navigation to this URL does NOT mount the editor iframe** — the SPA only constructs the editor when the route is triggered by a UI action. Always enter via right-click → Edit.

## Duplicate an attribute

The right-click context menu on an attribute row exposes (in order): Edit · Preview · Share · Duplicate · Move To · Rename · Delete. Use **Duplicate** to create a same-folder copy.

```bash
# 1. Right-click the source attribute row
playwright-cli click <row-ref> right

# 2. Click Duplicate in the context menu
playwright-cli click <duplicate-treeitem-ref>

# 3. Folder-picker dialog opens. Expand MicroStrategy Tutorial → Schema Objects → Attributes → <subfolder>
#    and click Save. The dialog rejects the OK click while a tree node is selected — dblclick to descend.

# 4. Network: POST /api/objects/<srcId>/copy?type=12 → 201 Created. New object ID returned.
```

**Naming:** duplicates land as `<OrigName> (1)`, `<OrigName> (2)`, etc. — even if `Copy of <OrigName>` already exists in the same folder. The grid does NOT auto-refresh; use the search box (top header `[ref=e19]` in current Library builds) and search by `<OrigName>` to find the new copy.

**Schema lock required:** duplicate is a schema operation. If the schema is locked by a stale session you get HTTP 500 with `Schema object 'Schema' ... cannot be modified because it is in use`. See [./schema-lock.md](./schema-lock.md).

## Edit flow — rename + change Element display

```bash
# 1. Open the duplicate via right-click → Edit
playwright-cli click <row-ref> right
playwright-cli click <edit-treeitem-ref>

# 2. The attributeEditor iframe mounts. If you don't already hold the schema lock,
#    the editor renders a yellow banner: "<user> has locked the schema for '<project>'. ..."
#    Do NOT click "Enable Editing" — it does not work. Release via Schemas page first.
#    See ./schema-lock.md.

# 3. Tabs row (inside iframe): Forms | Relationships | Display & Sort | Options
playwright-cli click <Options-tab-ref>

# 4. Options panel exposes: Element display (combobox), Apply security filters to element browsing (toggle),
#    Enable element caching (toggle), Advanced Properties... (link).

# 5. Rename via the Name textbox at the top of the editor:
playwright-cli fill <Name-textbox-ref> "QA-NewName"

# 6. Change Element display:
playwright-cli click <element-display-combobox-ref>   # opens listbox with 3 options
playwright-cli click <option-ref>                     # Unlocked | Locked | Limit
```

## Element display — three values

The `Element display` dropdown is the only Options-tab control that affects User Hierarchy browse behavior.

| Value | Semantics |
|---|---|
| `Unlocked` | Default. Element list is fully browsable; attribute is fully drillable in a User Hierarchy. |
| `Locked` | Element list is suppressed; attribute is non-drillable in a User Hierarchy. |
| `Limit` | Element list is bounded (capped count of elements visible per browse). The cap itself is set in Advanced Properties / VLDB; the dropdown switch alone is enough for fixture creation. |

Use Locked / Limit fixtures to test Library hierarchy browse rendering. Note BI Web 2021 cannot change this — it's workstation-only.

## Save → User Comments modal

Save / Save and Close opens a **User Comments** modal rendered in the **parent document** (NOT inside the editor iframe). Same parent-document-modal rule as User authoring; see [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md).

```bash
# Inside the editor iframe
playwright-cli click <Save-and-Close-ref>

# After save, locate the parent-document dialog
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("[role=dialog]")).map(d => ({h: d.querySelector("h1") && d.querySelector("h1").innerText}))'
# → [{ h: "User Comments" }]

# Comment field is optional. OK is enabled with an empty comment.
playwright-cli fill <comment-textbox-ref> "fixture: element display = Locked"
playwright-cli click <OK-ref>
```

Save and Close also releases the schema lock that the editor implicitly acquired on mount. Cancel / closing the editor without Save also releases the lock.

## Full workflow (copy-paste pattern)

```bash
# 0. Schema lock prereq — release any stale lock first
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/schemas"
# Click Unlock on the target project row, accept confirm dialog.
# See ./schema-lock.md for details.

# 1. Open Objects, select project
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/#/objects"
# Project picker → MicroStrategy Tutorial → Apply

# 2. Search the source attribute by name (header search box)
playwright-cli fill <header-search-ref> "Manager"
playwright-cli press Enter

# 3. Duplicate → folder picker → /Schema Objects/Attributes/<folder> → Save
playwright-cli click <Manager-row-ref> right
playwright-cli click <Duplicate-treeitem-ref>
playwright-cli click <Toggle-Tutorial-button-ref>     # expand project root
playwright-cli click <Toggle-SchemaObjects-button>    # expand Schema Objects
playwright-cli click <Toggle-Attributes-button>       # expand Attributes
playwright-cli dblclick <gridcell-Geography-ref>      # descend into subfolder
playwright-cli click <Save-button-ref>

# 4. Open the new duplicate via Edit
playwright-cli fill <header-search-ref> "Manager (1)"
playwright-cli press Enter
playwright-cli click <new-row-ref> right
playwright-cli click <Edit-treeitem-ref>

# 5. Rename + Options + Element display
playwright-cli fill <Name-textbox-ref> "QA-<feature>-LockedAttr"
playwright-cli click <Options-tab-ref>
playwright-cli click <element-display-combobox-ref>
playwright-cli click <Locked-option-ref>              # or Limit / Unlocked

# 6. Save and Close + dismiss User Comments modal
playwright-cli click <Save-and-Close-ref>
playwright-cli fill <comment-textbox-ref> "fixture for hierarchy browse tests"
playwright-cli click <OK-ref>

# 7. Verify
playwright-cli fill <header-search-ref> "QA-<feature>"
playwright-cli press Enter
# Confirm the renamed attribute appears at the expected location.
```

## Network signals to confirm success

| Endpoint | Status | Meaning |
|---|---|---|
| `POST /api/objects/<srcId>/copy?type=12` | `201` | Duplicate saved. Response body contains the new attribute ID. |
| `GET /api/objects/<newId>?type=12` | `200` | Editor fetched the new attribute for display. |
| `POST /api/model/changesets?schemaEdit=true` | `201` | Schema-edit changeset created (your session now holds the lock). |
| `POST /api/model/changesets?schemaEdit=true` | `400` | Lock takeover attempt rejected — the lock is held elsewhere. Release via Schemas page. |
| `POST /api/model/changesets/<changesetId>` | `204` | Save committed. |

Pipe `playwright-cli network` after the save to confirm `201` on the copy and `204` on the changeset commit.

## Gotchas

- **Folder-picker Save stays disabled until you descend into a leaf folder.** Single-clicking a folder row only selects it; dblclick descends. Save is enabled when the current pwd is a valid leaf for the object type.
- **Grid does NOT auto-refresh after Save.** Search to re-find the renamed attribute.
- **Editor "Enable Editing" button is misleading.** It does NOT release a stale schema lock in this Library build. Go through the Schemas page (`#/schemas`) instead. See [./schema-lock.md](./schema-lock.md).
- **`playwright-cli goto <attribute-editor-URL>` does NOT mount the editor iframe.** The SPA only constructs `attributeEditor` when the route is triggered by a UI action (right-click → Edit). Direct deep-link navigation drops you back to the empty objects view.

## Evidence

BCIN-7624 Stage 5 fixture creation (2026-05-12): created `QA-BCIN7624-LockedAttr` (Element display = Locked) and `QA-BCIN7624-LimitAttr` (Element display = Limit) by duplicating the OOB `Manager` attribute, after discovering BI Web 2021 cannot toggle Element display.

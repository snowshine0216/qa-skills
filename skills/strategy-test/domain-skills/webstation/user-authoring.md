**Purpose:** Create and edit MicroStrategy users via the Webstation workstation user editor (`#/create-user`). Covers iframe access, React input filling, required-field quirks, and the Save → User Comments modal pattern.
**Related:** [./README.md](./README.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)
## The Save -> User Comments modal on this build is NOT the documented 'click OK' pattern. It renders in the PARENT document with a MANDATORY comment textarea (placeholder 'Mandatory description of changes') and buttons Cancel / Save - there is no OK button, and the Save button is inert until the textarea holds text set through the native value setter + input event. Clicking Save with an empty textarea silently does nothing (the editor's own Save spinner keeps spinning), so a unit that follows the OK recipe concludes the user was created when nothing was committed. Two other selectors also changed: the create-user Full Name / login / password inputs are reachable as document.querySelector('#userEditorWindow').contentDocument.querySelectorAll('input')[0,3,4,5] with the email address at index 2 (index 1 is the 'Generic email' type select), and the user list lives in a SEPARATE iframe #userList whose 'Add New User' button must be clicked through contentDocument.

```text
# after clicking Save inside #userEditorWindow:
playwright-cli --raw eval '() => { const t=document.querySelector("[role=dialog] textarea"); const s=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,"value").set; s.call(t,"an earlier run QA fixture"); t.dispatchEvent(new Event("input",{bubbles:true})); return t.value; }'
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=dialog] button")].filter(b=>b.textContent.trim()==="Save")[0].click()'
```

Evidence: an earlier run Stage 5 unit USR_Sharer on Strategy ONE July 2026: the first Save click on the empty modal left the dialog open ([role=dialog] innerText 'User Comments|The comment should describe changes made to the object|Cancel|Save'); after filling the textarea the Save button reported disabled:false and the commit closed both the modal and the #userEditorWindow iframe, and USR_Sharer appeared in the list with id 3BFD6C8B094B480AFC13DBBE90D6BB6C.
## In the create-user editor's User Groups > Manage User Group ag-grid, nested groups are NOT rendered until their parent group row is expanded. 'AI Consumer Users' (the group that lets an account sign in to Library) lives under 'MicroStrategy Groups', so a direct query for its row-id '511A307646C419C8E36F389B59456D35/3D0F5EF8978D4AE086012C196BF01EBA' returns null on first paint and reads as 'group missing'. Expand the parent row 3D0F5EF8978D4AE086012C196BF01EBA via its .ag-group-contracted expander first. Note the child row-id is the compound '<groupId>/<parentGroupId>', not a bare guid. After checking the box and clicking Update, the assigned-groups grid re-renders the selection with row-id '0' (a positional index, not the guid), so verify the assignment by row TEXT, not by row-id.

```text
# expand the parent group row, then check the nested group
playwright-cli --raw eval '() => { const d=document.querySelector("#userEditorWindow").contentDocument; const p=d.querySelector(".ag-row[row-id=\"3D0F5EF8978D4AE086012C196BF01EBA\"]"); const exp=p.querySelector(".ag-group-contracted, [ref=eContracted], .ag-icon-tree-closed"); exp.click(); return {expanded:true}; }'
sleep 3
playwright-cli --raw eval '() => { const d=document.querySelector("#userEditorWindow").contentDocument; const t=d.querySelector(".ag-row[row-id=\"511A307646C419C8E36F389B59456D35/3D0F5EF8978D4AE086012C196BF01EBA\"]"); const cb=t.querySelector("input[type=checkbox]"); cb.click(); return {checked:cb.checked}; }'
# then click the Update button inside #userEditorWindow; the assigned grid shows the group at row-id "0"
```

Evidence: an earlier run Stage 5 unit USR_NoFolderPerm, Workstation user editor #/users on Strategy ONE July 2026
## The Workstation Add-New-User editor makes the EMAIL ADDRESS field mandatory: `input[name=address]` (index 2 of the editor's inputs) carries aria-invalid="true" and renders 'This field is required' until filled. Save is blocked while it is invalid, and the only visual cue is a small warning triangle on the 'Account and Credentials' panel-item in the left rail - if you have navigated to another panel (e.g. Roles and Privileges) the error text is not in the DOM at all, so a Save that does nothing looks like a broken button. Check `[...doc.querySelectorAll('input')].map(i=>i.getAttribute('aria-invalid'))` before every Save.

```text
playwright-cli --raw eval '() => { const d=document.querySelector("#userEditorWindow").contentDocument; const i=[...d.querySelectorAll("input")][2]; const s=Object.getOwnPropertyDescriptor(i.ownerDocument.defaultView.HTMLInputElement.prototype,"value").set; s.call(i,"user@qa.local"); i.dispatchEvent(new Event("input",{bubbles:true})); i.dispatchEvent(new Event("change",{bubbles:true})); return {inv:i.getAttribute("aria-invalid")}; }'
# pre-Save gate:
playwright-cli --raw eval '() => [...document.querySelector("#userEditorWindow").contentDocument.querySelectorAll("input")].map((i,ix)=>({ix,name:i.name,inv:i.getAttribute("aria-invalid")})).filter(x=>x.inv==="true")'
```

Evidence: an earlier run Stage 5, unit USR_NoProjectAccess. After filling fullName/username/password/confirm, input[2] (name=address) reported aria-invalid=true and the document contained 'This field is required'; filling it with usr_noprojectaccess@qa.local cleared both and Save then succeeded (user 669043A8644DD9CCE8A0B08913C4EDC4). Screenshot 003-account-filled.png.
## Workstation's user editor grants PER-PROJECT access via the 'Roles and Privileges' panel: each active project gets its own security-role combobox (placeholder 'Inherited Access'). Assigning e.g. 'Consumer' on ONE project and leaving the others at 'Inherited Access' produces an account that authenticates to Library but has zero access to the other projects - the canonical 'no project access' fixture, with no group membership and no ACL edits needed. Two traps: (a) the combobox list items are CHECKBOXES - a real-pointer click on the option LABEL only highlights the row (a pencil icon appears) and silently does NOT select; you must click the checkbox itself, ~112px to the left of the label's centre; (b) an in-iframe `.click()` on `.mstr-rc-3-dropdown__option` does nothing at all, so a real mousemove/mousedown/mouseup is mandatory. After save+reopen the assigned project's combobox renders an EMPTY chip with an EMPTY placeholder (the unassigned ones still read 'Inherited Access') - that placeholder difference is the only reliable read-back signal; do not conclude the role was lost.

```text
# columns: col-id 2 = Platform Analytics, 4 = MicroStrategy Tutorial, 6 = the 3rd project
# 1. open the project's role combobox (combo index follows header order)
playwright-cli --raw eval '() => { const d=document.querySelector("#userEditorWindow").contentDocument; [...d.querySelectorAll(".mstr-rc-3-tags-input")][0].click(); }'
# 2. compute WINDOW coords of the option, then shift LEFT to the checkbox
playwright-cli --raw eval '() => { const f=document.querySelector("#userEditorWindow"), fr=f.getBoundingClientRect(); const o=[...f.contentDocument.querySelectorAll(".mstr-rc-3-dropdown__option")].filter(e=>/^Consumer$/.test((e.innerText||"").trim()))[0]; const r=o.getBoundingClientRect(); return {labelX:Math.round(fr.x+r.x+r.width/2), boxX:Math.round(fr.x+r.x+14), y:Math.round(fr.y+r.y+r.height/2)}; }'
playwright-cli mousemove <boxX> <y>; playwright-cli mousedown; playwright-cli mouseup
# 3. verify: the combo's parent innerText becomes the role name
playwright-cli --raw eval '() => [...document.querySelector("#userEditorWindow").contentDocument.querySelectorAll(".mstr-rc-3-tags-input")].map(c=>({ph:c.placeholder, tag:c.parentElement.innerText.trim()}))'
# => [{ph:"",tag:"Consumer"},{ph:"Inherited Access",tag:""},{ph:"Inherited Access",tag:""}]
```

Evidence: an earlier run Stage 5, unit USR_NoProjectAccess. Created user 669043A8644DD9CCE8A0B08913C4EDC4 with Consumer on 'Platform Analytics' only. Verified at runtime: Library login succeeded; the Browse-Folders project picker (.mstrd-searchComboBoxSelect-option) returned exactly 1 option, 'Platform Analytics'; the MicroStrategy Tutorial deep link raised 'No Access'. Screenshots 002-role-dropdown-open.png, 007-no-access-useLibrary-details.png, 010-saved-config-roles.png.
## Iframe structure

The user editor runs inside the iframe with `id="userEditorWindow"`:

```
#userEditorWindow → src: .../plugins/workstation-user-editor/index.html#/create-user
```

All form inputs live in `document.querySelector("#userEditorWindow").contentDocument`.  
`playwright-cli fill "iframe >> ..."` does NOT work — access via `contentDocument` instead.

## User list vs create-user route

```javascript
// Navigate to user list
// The iframe's src changes automatically when you click "Users" in the sidebar.
// To navigate programmatically, reload the iframe src:
document.querySelector("#userEditorWindow").src = ".../plugins/workstation-user-editor/index.html#/users";

// Create new user — click the "+ New User" button in the user list iframe, or:
document.querySelector("#userEditorWindow").src = ".../plugins/workstation-user-editor/index.html#/create-user";
```

Preferred: click the **+ New User** button via `playwright-cli click` using a snapshot ref.

## Required fields

| Field | Selector pattern | Notes |
|-------|-----------------|-------|
| Full Name | `iframeDoc.querySelectorAll("input.mstr-rc-3-input")[0]` | Display name |
| Email address | `iframeDoc.querySelectorAll("input[class*=user-account__]")[1]` | Required — use `<username>@example.com` as dummy |
| Login (username) | `iframeDoc.querySelectorAll("input.mstr-rc-3-input")[3]` | 4th text input |
| Password | `iframeDoc.querySelectorAll("input[type=password]")[0]` | |
| Confirm password | `iframeDoc.querySelectorAll("input[type=password]")[1]` | |

**Email gotcha:** There are two `input[class*=user-account__]` elements:
- Index 0 — email type dropdown (pre-filled with `"Generic email"`)
- Index 1 — actual email address field (empty, must be filled)

Fill index 1, not index 0.

## Filling React-controlled inputs inside the iframe

Normal `.value = "..."` assignment does NOT trigger React's synthetic event. Use the iframe's own `HTMLInputElement.prototype` native setter:

```javascript
// Single-line IIFE (required — multi-line eval with var/const throws SyntaxError)
playwright-cli eval '(function(){var d=document.querySelector("#userEditorWindow").contentDocument;var inp=d.querySelectorAll("input[class*=user-account__]")[1];var s=Object.getOwnPropertyDescriptor(inp.ownerDocument.defaultView.HTMLInputElement.prototype,"value").set;s.call(inp,"user@example.com");inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}));return inp.value})()'
```

**Rule:** Always get the native setter from `inp.ownerDocument.defaultView.HTMLInputElement.prototype` — NOT from the parent frame's `window.HTMLInputElement.prototype`. They are different objects across the iframe boundary.

## playwright-cli eval syntax rules (critical)

- `var`, `const`, `let` at the top level of an eval string throw `SyntaxError: Unexpected token 'var'`
- Use IIFE `(function(){...})()` wrapping for any multi-statement logic
- Semicolons inside single-quoted shell arguments can cause `Unexpected token ';'` — chain separate `eval` calls instead
- `playwright-cli fill`, `playwright-cli click` use CSS selectors on the PARENT frame only — they cannot cross the iframe boundary

## Sidebar navigation

```javascript
// List available nav sections:
iframeDoc.querySelectorAll("a.panel-item")
// → "Account and Credentials", "User Groups", "Roles and Privileges", "Authentication", ...

// Selected section has class: "panel-item selected-item"

// Click a section:
iframeDoc.querySelectorAll("a.panel-item")[0].click()  // Account and Credentials
```

## User Groups tab — ag-grid

The User Groups section renders an ag-grid. Rows have `row-id` set to the group GUID.

```javascript
// Find a group row by name text:
var rows = Array.from(iframeDoc.querySelectorAll(".ag-row")).filter(function(r){return r.textContent.includes("Everyone")});
// rows[0].getAttribute("row-id") → "C82C6B1011D2894CC0009D9F29718E4F"

// Check the checkbox:
iframeDoc.querySelector("[row-id=\"C82C6B1011D2894CC0009D9F29718E4F\"] input[type=checkbox]").click()
```

**Everyone group:** GUID `C82C6B1011D2894CC0009D9F29718E4F`. Note: all MicroStrategy users are automatically members of Everyone — no need to explicitly check it.

## Roles and Privileges tab

After clicking the "Roles and Privileges" panel item, the roles list also renders as ag-grid. Find and check the desired role row by name (e.g. "Web Analyst").

A custom privilege-restricted role must still carry the baseline Library privileges (`Web user` 18, `Use Library Web` 267) or its user is logged out with "No Access". Role privileges can be edited over REST; assigning the role to a user is done here. See [../library/api-patterns.md](../library/api-patterns.md#security-roles-privilege-restricted-fixtures).

## Save flow

1. Click the **Save** button inside the iframe:
   ```javascript
   Array.from(iframeDoc.querySelectorAll("button")).filter(function(b){return b.textContent.trim()==="Save"})[0].click()
   ```

2. The **User Comments** modal renders in the **PARENT** document (not inside the iframe):
   ```javascript
   // From the parent frame — find OK button:
   document.querySelector('[role="dialog"] button')
   // Or by text:
   Array.from(document.querySelectorAll('[role="dialog"] button')).filter(function(b){return b.textContent.trim()==="OK"})[0].click()
   ```

3. After OK, the user list iframe (`#userList`) refreshes. Take a screenshot to confirm.

## Full creation workflow (copy-paste pattern)

```bash
# Step 1: Navigate to create-user (use snapshot ref or button click)
playwright-cli click "+ New User"   # via snapshot ref

# Step 2: Fill Full Name
playwright-cli eval '(function(){var d=document.querySelector("#userEditorWindow").contentDocument;var inp=d.querySelectorAll("input.mstr-rc-3-input")[0];var s=Object.getOwnPropertyDescriptor(inp.ownerDocument.defaultView.HTMLInputElement.prototype,"value").set;s.call(inp,"<DISPLAY_NAME>");inp.dispatchEvent(new Event("input",{bubbles:true}));return inp.value})()'

# Step 3: Fill Email (index 1 of user-account__ inputs)
playwright-cli eval '(function(){var d=document.querySelector("#userEditorWindow").contentDocument;var inp=d.querySelectorAll("input[class*=user-account__]")[1];var s=Object.getOwnPropertyDescriptor(inp.ownerDocument.defaultView.HTMLInputElement.prototype,"value").set;s.call(inp,"<USERNAME>@example.com");inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}));return inp.value})()'

# Step 4: Fill Login username (index 3)
playwright-cli eval '(function(){var d=document.querySelector("#userEditorWindow").contentDocument;var inp=d.querySelectorAll("input.mstr-rc-3-input")[3];var s=Object.getOwnPropertyDescriptor(inp.ownerDocument.defaultView.HTMLInputElement.prototype,"value").set;s.call(inp,"<USERNAME>");inp.dispatchEvent(new Event("input",{bubbles:true}));return inp.value})()'

# Step 5: Fill passwords
playwright-cli eval '(function(){var d=document.querySelector("#userEditorWindow").contentDocument;var s=Object.getOwnPropertyDescriptor(d.defaultView.HTMLInputElement.prototype,"value").set;var p1=d.querySelectorAll("input[type=password]")[0];var p2=d.querySelectorAll("input[type=password]")[1];s.call(p1,"Test1234!");p1.dispatchEvent(new Event("input",{bubbles:true}));s.call(p2,"Test1234!");p2.dispatchEvent(new Event("input",{bubbles:true}));return "passwords set"})()'

# Step 6: Save
playwright-cli eval 'Array.from(document.querySelector("#userEditorWindow").contentDocument.querySelectorAll("button")).filter(function(b){return b.textContent.trim()==="Save"})[0].click()'

# Step 7: Dismiss User Comments modal (renders in PARENT document)
playwright-cli eval 'Array.from(document.querySelectorAll("[role=dialog] button")).filter(function(b){return b.textContent.trim()==="OK"})[0].click()'

# Step 8: Screenshot to confirm
playwright-cli screenshot
```

## Evidence

BCFR-3695 Stage 5 object creation (2026-04-26): discovered all selector patterns above while creating QA-PromptN-FullAccess-User and QA-PromptN-EvenAccess-User.

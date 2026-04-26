**Purpose:** Create and edit MicroStrategy users via the Webstation admin-modeling user editor (`#/create-user`). Covers iframe access, React input filling, required-field quirks, and the Save → User Comments modal pattern.
**Related:** [./README.md](./README.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)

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

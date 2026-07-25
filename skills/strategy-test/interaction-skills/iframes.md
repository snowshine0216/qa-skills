**Purpose:** Cross-origin/iframe isolation in MicroStrategy SPAs — the workstation editor runs inside its own iframe, which breaks naive assumptions about locale inheritance, modal parentage, and `contentDocument` access.
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [../domain-skills/webstation/attribute-editor.md](../domain-skills/webstation/attribute-editor.md), [../domain-skills/webstation/schema-lock.md](../domain-skills/webstation/schema-lock.md), [./dialogs.md](./dialogs.md), [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md)
## In the Workstation user editor's ag-Grid pickers (User Groups > Manage User Group), clicking the row's .ag-group-checkbox / .ag-selection-checkbox WRAPPER is a silent no-op - the element exists, the click throws nothing, and aria-selected stays "false". Only the real <input class="ag-input-field-input ag-checkbox-input"> nested two divs deeper actuates selection. Click the input, then read back row aria-selected==="true".

```text
// WRONG - resolves, clicks, returns {clicked:true}, but aria-selected stays "false"
row.querySelector(".ag-group-checkbox").click();

// RIGHT - the real input is nested: .ag-group-checkbox > .ag-selection-checkbox > .ag-checkbox > .ag-wrapper > input.ag-checkbox-input
playwright-cli --raw eval '() => { const d=document.querySelector("#userEditorWindow").contentDocument; const r=d.querySelector(".ag-row[row-id=\"<ROW_ID>\"]"); r.querySelector("input.ag-checkbox-input").click(); }'
// ALWAYS read back - this is the only signal the click landed:
playwright-cli --raw eval '() => { const d=document.querySelector("#userEditorWindow").contentDocument; const r=d.querySelector(".ag-row[row-id=\"<ROW_ID>\"]"); return {sel:r.getAttribute("aria-selected"), checked:r.querySelector("input.ag-checkbox-input").checked}; }'
// => {"sel":"true","checked":true}
```

Evidence: an earlier run unit USR_FreshSession, Workstation web /apps/workstation/#/users, iframe #userEditorWindow. Clicking .ag-group-checkbox on row-id 511A307646C419C8E36F389B59456D35/3D0F5EF8978D4AE086012C196BF01EBA (AI Consumer Users) returned {clicked:true, tag:"SPAN", cls:"ag-group-checkbox "} but the row read back aria-selected="false". Clicking input.ag-checkbox-input on the same row gave aria-selected="true", checked=true; after Update the assigned grid rendered 'AI Consumer Users' at row-id 0.
## The boundary

The workstation SPA at `/MicroStrategyLibrary/apps/workstation` renders each editor UI **inside its own iframe**. The Library shell wraps them but does not share JS execution context, locale state, or event listeners. Iframe ids are stable and route-dependent:

| Route | Iframe ids present |
|---|---|
| `#/objects` | `globalSearch`, `objectsBlade` (+ `attributeEditor` after right-click → Edit on an attribute) |
| `#/schemas` | `globalSearch`, `sfModelingView` |
| `#/application/<id>?windowId=...` | application editor iframe |
| `#/create-user` / `#/users` | `userEditorWindow` |

Reach into a specific editor by id: `document.getElementById("<id>").contentDocument`. Direct deep-link navigation to an editor route does NOT mount its iframe — the SPA only constructs editor iframes when the route is triggered by a UI action (right-click → Edit, click + New, etc.). See [../domain-skills/webstation/attribute-editor.md](../domain-skills/webstation/attribute-editor.md) for the attribute-editor case.

## Locale does NOT inherit

Locale formatting inside the workstation editor runs in its own iframe and does **NOT** pick up the Library shell's locale (BCIN-2681 sc-21 FAIL). Date/time display inside the picker can disagree with the same value rendered on the banner in the parent Library surface. This is by design of the iframe boundary.

**Rule:** don't assert cross-frame locale equality. If a test needs to verify the banner's displayed date format, read from the banner DOM (parent frame), not from the picker inside the editor.

## Modal dialogs can render in the PARENT document

Not every modal triggered from inside the iframe lives inside the iframe. The **User Comments save modal** in the application editor renders in the **parent document**:

```javascript
// Correct: query the parent document
document.querySelectorAll('[role="dialog"]');

// WRONG — the modal is NOT inside the iframe
document.querySelector('iframe').contentDocument.querySelectorAll('[role="dialog"]');
```

See [./dialogs.md](./dialogs.md) for the full pattern.

## Accessing the iframe from the parent

```javascript
const ifr = document.querySelector('iframe'); // adjust selector per page
const idoc = ifr.contentDocument;
idoc.querySelector('<your-selector>');
```

**Gotcha — same-origin only.** If the iframe is cross-origin, `contentDocument` access is blocked by the browser. For same-origin iframes (Library + workstation are same-origin), this works. Coordinate-level clicks via `playwright-cli` pass through regardless of origin; prefer those when the target is visually reachable.

## When to reach into the iframe vs use coordinate clicks

- **Coordinate clicks** (refs from `playwright-cli snapshot` that include iframe content, or `playwright-cli click <ref>`) — default, pass through the compositor.
- **Reach into `contentDocument`** — only when you need to query hidden state (e.g., inspecting a readonly input's attributes) that coordinate clicks can't get at.

## TODO

- [ ] BI Web iframe structure (if it differs from Library).
- [ ] Cross-origin iframe scenarios (none observed so far).

## Evidence

BCIN-2681 sc-21 (locale iframe isolation), sc-01 (User Comments modal in parent doc). BCIN-7624 (workstation iframe map across `#/objects`, `#/schemas` routes; direct-URL navigation does not mount the attribute editor iframe).

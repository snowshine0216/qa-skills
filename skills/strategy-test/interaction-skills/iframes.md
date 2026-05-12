**Purpose:** Cross-origin/iframe isolation in MicroStrategy SPAs — the admin-modeling editor runs inside its own iframe, which breaks naive assumptions about locale inheritance, modal parentage, and `contentDocument` access.
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [../domain-skills/webstation/attribute-editor.md](../domain-skills/webstation/attribute-editor.md), [../domain-skills/webstation/schema-lock.md](../domain-skills/webstation/schema-lock.md), [./dialogs.md](./dialogs.md), [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md)

## The boundary

The admin-modeling SPA at `/MicroStrategyLibrary/apps/admin-modeling` renders each editor UI **inside its own iframe**. The Library shell wraps them but does not share JS execution context, locale state, or event listeners. Iframe ids are stable and route-dependent:

| Route | Iframe ids present |
|---|---|
| `#/objects` | `globalSearch`, `objectsBlade` (+ `attributeEditor` after right-click → Edit on an attribute) |
| `#/schemas` | `globalSearch`, `sfModelingView` |
| `#/application/<id>?windowId=...` | application editor iframe |
| `#/create-user` / `#/users` | `userEditorWindow` |

Reach into a specific editor by id: `document.getElementById("<id>").contentDocument`. Direct deep-link navigation to an editor route does NOT mount its iframe — the SPA only constructs editor iframes when the route is triggered by a UI action (right-click → Edit, click + New, etc.). See [../domain-skills/webstation/attribute-editor.md](../domain-skills/webstation/attribute-editor.md) for the attribute-editor case.

## Locale does NOT inherit

Locale formatting inside the admin-modeling editor runs in its own iframe and does **NOT** pick up the Library shell's locale (BCIN-2681 sc-21 FAIL). Date/time display inside the picker can disagree with the same value rendered on the banner in the parent Library surface. This is by design of the iframe boundary.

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

**Gotcha — same-origin only.** If the iframe is cross-origin, `contentDocument` access is blocked by the browser. For same-origin iframes (Library + admin-modeling are same-origin), this works. Coordinate-level clicks via `playwright-cli` pass through regardless of origin; prefer those when the target is visually reachable.

## When to reach into the iframe vs use coordinate clicks

- **Coordinate clicks** (refs from `playwright-cli snapshot` that include iframe content, or `playwright-cli click <ref>`) — default, pass through the compositor.
- **Reach into `contentDocument`** — only when you need to query hidden state (e.g., inspecting a readonly input's attributes) that coordinate clicks can't get at.

## TODO

- [ ] BI Web iframe structure (if it differs from Library).
- [ ] Cross-origin iframe scenarios (none observed so far).

## Evidence

BCIN-2681 sc-21 (locale iframe isolation), sc-01 (User Comments modal in parent doc). BCIN-7624 (admin-modeling iframe map across `#/objects`, `#/schemas` routes; direct-URL navigation does not mount the attribute editor iframe).

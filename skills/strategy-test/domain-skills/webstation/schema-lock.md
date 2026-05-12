**Purpose:** Diagnose and release the project-level schema lock that the admin-modeling SPA requires before duplicating or editing any schema object (attribute, fact, hierarchy, table, transformation). The in-editor "Enable Editing" button does NOT release a stale lock — the Schemas page (`#/schemas`) is the only browser-reachable surface that works.
**Related:** [./README.md](./README.md), [./attribute-editor.md](./attribute-editor.md)

## Symptoms

Both surfaces below indicate a stale schema lock on the target project:

- **Duplicate / edit returns HTTP 500.** Network shows `POST /api/objects/<id>/copy?type=12 → 500` with response body:
  ```
  Schema object 'Schema' with ID '<schema-guid>' cannot be modified
  because it is in use by '<sessionId>' on '<iserver-host>' since <timestamp>
  ```
- **Attribute (or other schema) editor renders a yellow lock banner** reading `<user> has locked the schema for "<project>". You cannot make changes at this time.` along with a `Details` link and an `Enable Editing` button. Clicking Enable Editing fires `POST /api/model/changesets?schemaEdit=true` which returns **HTTP 400** in this Library build — the in-editor takeover does NOT work.

Note the message will name a user — often it is the SAME user as the current session (a stale earlier session of yours is holding the lock).

## Release the lock via the Schemas page

```bash
# 1. Navigate to the Schemas page
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/admin-modeling/#/schemas"

# 2. Page hosts one iframe: id="sfModelingView" (workstation-modeling-view plugin).
#    Inside, a grid lists every project with columns:
#      Project | Lock Status | Attributes | Facts | Hierarchies | Transformations | Tables
#    Lock Status shows either "Lock" (available — you can lock it) or "Unlock" (already locked — you can release it).

# 3. Click the "Unlock" button on the target project row.
playwright-cli click <Unlock-button-ref>

# 4. A confirm dialog renders in the PARENT document:
#    "Do you want to remove user '<user>'s schema lock?"
playwright-cli click <Yes-button-ref>

# 5. After release, the Lock Status column flips to "Lock". The project schema is now
#    free for your next attribute/fact/hierarchy/etc. edit.
```

## Verifying release before retry

```bash
# Read the row text directly to confirm
playwright-cli --raw eval '() => {
  const idoc = document.getElementById("sfModelingView").contentDocument;
  const lines = idoc.body.innerText.split("\n");
  const i = lines.findIndex(l => l.includes("<ProjectName>"));
  return lines.slice(i, i + 2);  // ["MicroStrategy Tutorial", "Lock"] when released
}'
```

The Schemas grid also surfaces a `Reload Schema` button per project. Reload is unrelated to lock release — do NOT click it expecting to release a lock.

## After release — implicit lock acquisition

Once you re-enter an attribute editor via right-click → Edit, the editor immediately POSTs `/api/model/changesets?schemaEdit=true` to acquire a fresh lock for your session. The banner changes to:

```
You have locked the schema for "<project>". Close this editor to unlock.
```

That's the success state — you can now edit, save, and the lock releases on Save and Close (or on Cancel / closing the editor without saving).

## Misleading affordances — do not waste time on these

| Affordance | Looks like it would | Actually does | Workaround |
|---|---|---|---|
| `Enable Editing` button inside the editor lock banner | Take over a stale lock | POSTs `/api/model/changesets?schemaEdit=true`, server replies 400. No state change. | Use Schemas-page Unlock |
| `Details` link next to the lock banner | Show which session is holding the lock | No-op in this build | Read the 500-response message instead |
| `Reload Schema` button on Schemas page | Release the lock | Triggers an iServer schema reload (unrelated) | Use Unlock |
| `playwright-cli goto <editor-URL>` | Re-mount the editor | The SPA does NOT mount `attributeEditor` from direct deep-links | Right-click → Edit |

## Always check Schemas FIRST when

- `POST /api/objects/<id>/copy?type=12` returns 500
- `POST /api/model/changesets?schemaEdit=true` returns 400
- An attribute editor renders the `... has locked the schema ...` banner
- A folder-picker `Save` button stays disabled despite a valid leaf folder being selected

## Evidence

BCIN-7624 Stage 5 (2026-05-12): a stale mstr1 session held the MicroStrategy Tutorial schema lock; in-editor `Enable Editing` returned 400 ten+ times. Releasing via Schemas page → Unlock → confirm Yes immediately unblocked the duplicate flow.

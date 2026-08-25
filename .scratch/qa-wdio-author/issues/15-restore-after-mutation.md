# How does a Tracer TC restore a mutated description?

Type: grilling
Status: resolved
Blocked by: 07, 08, 13

## Question

Each description TC restores the object description in `afterEach` ([Which BCED-5250 scenarios form the Tracer suite?](07-tracer-suite-scenarios.md), [What does automation_plan.md look like?](14-automation-plan-shape.md)). The skill never creates objects. Bind-map ids exist so a later PUT can use them ([Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md)). [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md) may add a helper beside `api/renameObject.js` only if restore-by-API is chosen.

How does `afterEach` restore on the Automation environment — Library UI (re-open item-info, set the prior text), REST PUT, snapshot-and-restore, or leave the mutated description (and accept cross-TC pollution as local-red)?

Shared Home/Folder objects are reused across TCs and later features. Privilege `_05` must not mutate. Do not copy or recreate objects.

## Comments

### Round 1 (agreed)

Operator: **agree** (all recommended answers).

- **Q1 A** — REST PUT, sibling of `api/renameObject.js`. Specs do not re-open item-info to restore.
- **Q2 A** — Capture the text on the object when the mutating TC starts; restore that exact string (including empty).
- **Q3 A** — No restore hook in `ItemInfo_Description_Privilege.spec.js`.
- **Q4 A** — Restore failure fails the TC. Do not swallow.

### Round 2 (agreed)

Operator: **agree** (all recommended answers).

- **Q5 A** — Capture via REST GET of the same object URL; `description` if present, else `""`. Do not extend `getObjectAcl.js`.
- **Q6 A** — `author` script bakes `type` onto each role in `objects.js` (`homeReport` / `folderReport` → `3`; `homeDashboard` / `folderDocument` → `55`). Bind-map schema unchanged.
- **Q7 A** — Fresh API login as the eligible Automation user via `browsers.params.credentials`; then logout. Not the browser session. Not hardcoded users.
- **Q8 A** — Nested `describe` per mutating TC (`_01`–`_04`): `beforeEach` GET, `afterEach` PUT. PUT only if capture returned a string.

### Round 3 (agreed)

Operator: **agree** (recommended answer).

- **Q9 A** — One new file `api/objectDescription.js` with `getObjectDescription` + `updateObjectDescription`. Credential-taking; specs import this file only. Do not change `renameObject.js` or `getObjectAcl.js`.

## Answer

[[Description restore]] is REST capture-and-PUT of the bound object's pre-TC description. Not Library UI, not WDIO `api/snapshot/*` (dossier bookmarks), not leave-mutated. See [ADR 0034](../../../docs/adr/0034-description-restore-is-rest-not-item-info-ui.md).

**Who.** `[BCED-5250_01]`–`_04` in `ItemInfo_Description.spec.js`. `ItemInfo_Description_Privilege.spec.js` (`_05`) has **no** restore hook — privilege must not mutate, and an ineligible PUT would hide an accidental write.

**Helper.** Additive to [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md): the `author` implementer writes `tests/wdio/api/objectDescription.js` (beside `renameObject.js`):

```js
getObjectDescription({ credentials, object }) // → string
updateObjectDescription({ credentials, object, description })
```

Each export authenticates (`authMode: 1`), GET or PUT `api/objects/${object.id}?type=${object.type}`, then logs out. Specs import this file only and pass `browsers.params.credentials` (eligible Automation user from CLI, empty password). Not `getSessionFromCurrentBrowser()`. Not hardcoded users. Password never in artifacts.

- PUT body is `{ description }`. Send `""` to restore empty; **do not omit** the key (omitting would leave the mutation).
- GET: use `description` if it is a string, otherwise `""` (`null` / missing).
- Do not change `api/renameObject.js` or `api/getObjectAcl.js` (ACL-only).
- Failures **throw** (afterEach / beforeEach error → not `👉✅` → local-red / CI-red). Do not swallow (Git Integration `afterAll` is the anti-pattern: shared objects + CI `RETRY=2`).

**`type` on `objects.js`.** Additive to [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md): the `author` **script** (not the implementer, not the bind-map) bakes `type` onto each role:

| Role | `type` |
|---|---|
| `homeReport`, `folderReport` | `3` |
| `homeDashboard`, `folderDocument` | `55` |

Bind-map schema is unchanged (no `type`, no extras). Specs still open item-info by name.

**Hooks.** Nested `describe` per mutating TC:

1. `beforeEach` — `getObjectDescription` → `prior` (string).
2. `it('[BCED-5250_NN] …')` — mutate via item-info UI.
3. `afterEach` — `updateObjectDescription` with that describe's object and `prior` **only if** capture returned a string. If GET threw, `it()` did not run and the object is untouched.

Leftover open item-info after PUT is spec hygiene: close with existing PO getters (`infoWindow.close` / `listView.clickCloseIcon`). Not part of restore.

**Standing for later features.** Mutating description TCs copy this helper + nested describes. Privilege specs that must not mutate omit restore.

No JSON sidecar. Automation plan still has one sentence ([What does automation_plan.md look like?](14-automation-plan-shape.md)); this ticket owns the protocol.

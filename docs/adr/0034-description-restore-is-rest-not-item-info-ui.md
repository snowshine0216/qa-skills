# Description restore is REST, not the item-info UI

Mutating Tracer TCs return a bound object's description to its pre-TC text via GET then PUT `/api/objects/{id}?type={type}`. They do not re-open item-info to type the prior text. Privilege TCs do not restore. See [How does a Tracer TC restore a mutated description?](../../.scratch/qa-wdio-author/issues/15-restore-after-mutation.md).

## Considered Options

- Library UI (re-open item-info, set the prior text) — rejected: re-exercises the feature under test; a restore bug can hide or invent a product bug; after a failed `it()` the panel may already be broken.
- Leave the mutated description — rejected: Home/Folder objects are shared across TCs and later features; `_01` and `_05` share `homeDashboard`; CI `RETRY=2` would retry a dirty object.
- WDIO `api/snapshot/*` — rejected: dossier bookmarks, not object metadata.
- REST capture-and-PUT of the pre-TC description — accepted. Product save already uses that URL (`updateObjectDescription`); `renameObject.js` is the name-only sibling.

## Consequences

- Implementer writes `tests/wdio/api/objectDescription.js`. Do not extend `renameObject.js` or `getObjectAcl.js`.
- `author` script bakes `type` onto suite-local `objects.js` from the role (Report `3`, Dashboard/Document `55`). Bind-map schema is unchanged.
- Fresh API login as the eligible Automation user (`browsers.params.credentials`). Restore failure fails the TC.

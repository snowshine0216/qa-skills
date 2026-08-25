# How does the skill author WDIO files?

Type: grilling
Status: resolved
Blocked by: 03

## Question

When an approved Automation plan says "write these TCs", what writes the spec, page object, `pageBuilder.js` registration, and `*.config.xml`?

Options to decide among: a `SPAWN_MANIFEST` implementer/subagent with a practice prompt; deterministic templates filled from the plan; a mix (script for XML/mapping, agent for spec+PO). What is in qa-skills vs written directly into the web-dossier checkout at `~/Documents/Repository/web-dossier/tests/wdio`?

Follow existing WDIO practice. Do not invent a parallel test tree. Do not add `featureMapping.json` for the pilot.

## Answer

**Mix.** `author` is one reserved stage (A5). A deterministic script writes the XML. An `implementer` spawn writes spec + page-object getters. Parent stays orchestrator (`SPAWN_MANIFEST:` → dispatch `implementer` → `--resume`). Cost stays open (`spawn_pause`). No new POM class, no new `pageBuilder.js` key, no `featureMapping.json`.

**Script (XML + `objects.js` + `users.js`).** From the approved Automation plan, emit `tests/wdio/specs/regression/config/ItemInfo_Description.config.xml` with two `<TestSuite>` blocks (`selectTC.ts` iterates every `TestSuite`). TC ids are `[BCED-5250_01]` … `_05` (XML text without brackets, matching Explorer). From the persisted bind-map, also emit `tests/wdio/specs/regression/itemInfoDescription/objects.js` ([Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md)). When Selected TCs include `User=ineligible`, also emit `…/itemInfoDescription/users.js` from first-wins `--ineligible-user` ([Where does the privilege spec get the ineligible Automation user?](16-ineligible-user-in-authored-wdio.md)). Update a root/aggregator XML only if one already exists. Never invent a parallel XML tree under `output/`.

**Implementer (spec + PO).** Task prompt includes CLAUDE.md contracts (`since()`, no `$`/`pause` in specs, poll loops in POs, throw on failed actions) and ticket 03 locators. It:

- Adds description + inline-edit getters on existing `pageObjects/library/InfoWindow.js` and `ListView.js` (Folder Description column uses existing `listViewAGGrid` where it already exists).
- Writes `tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description.spec.js` (`[BCED-5250_01]`–`_04`, eligible Automation user), importing suite-local `objects.js` (does not type GUIDs).
- Writes `…/ItemInfo_Description_Privilege.spec.js` (`[BCED-5250_05]`, Automation ineligible user), importing `objects.js` and `users.js`; `libraryPage.switchUser` from `ineligibleUser.username` (does not type the username).
- Writes `tests/wdio/api/objectDescription.js` ([How does a Tracer TC restore a mutated description?](15-restore-after-mutation.md)). Do not extend `renameObject.js` or `getObjectAcl.js`.

**Where.** Bytes go in `~/Documents/Repository/web-dossier/tests/wdio` (or the worktree [What is the multi-repo branch and PR convention?](09-multi-repo-branch-and-pr.md) names). The qa-wdio-author run directory keeps spawn prompt, receipts, and a credential-free diff — not the specs. Re-author updates in place.

Standing pattern for later features: `specs/regression/<feature>/`, one XML ConfigFile, split a privilege spec when a second user is required; `author` script writes suite-local `users.js` only when Selected TCs include `User=ineligible`.

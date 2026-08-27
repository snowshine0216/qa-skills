# Where does the privilege spec get the ineligible Automation user?

Type: grilling
Status: resolved
Blocked by: 08, 10

## Question

[What does local-green mean for the Tracer suite?](10-local-green-definition.md) — one WDIO process; CLI username is the eligible Automation user; `[BCED-5250_05]` logs in as the Automation ineligible user from constants (standing WDIO practice). The username is already first-wins from `--ineligible-user` ([What is the halt taxonomy and resume contract?](12-halt-taxonomy.md)). The Automation plan names that username and does not decide the WDIO home ([What does automation_plan.md look like?](14-automation-plan-shape.md)).

Where do authored bytes put that username — `constants/users.json`, a suite-local module next to `objects.js`, `loginPage.login({ username, password: '' })` inline in the privilege spec, or another standing pattern? Username only, or also a Library user id (fog had `users.json` recording an id)?

Eligible user stays CLI `--params.credentials.username`. Password is empty; never in artifacts. Skill never creates users. Look up how existing privilege specs log in a second user before grilling.

## Comments

### Standing WDIO second-user login (looked up before grilling)

Inspected `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio` (Documents `m2021`). Did not run tests.

There is **no** `constants/users.json`. Two nearby files are different jobs:

| File | Shape | Used for login? |
|---|---|---|
| `constants/*.js` (`index.js`, `bot.js`, `report.js`, `snapshot.js`) | `{ username, password: '' }`, sometimes also `id` | **Yes** — fleet standing accounts (`noExportPriv`, `snapshot_nvh`, `re_nfe`, …) |
| `testData/users.json` | `{ id, name }` keyed by username | **No** — Library user GUID for share/search APIs. Research [10-local-wdio-invocation.md](../research/10-local-wdio-invocation.md): second users are hardcoded in the spec (or `switchUser`), not looked up as login from this file |

Privilege / second-user specs (four standing patterns):

1. **Fleet constants import** — `SnapshotPrivilege.spec.js` → `constants/snapshot.js`; `AutoDash2_Privilege.spec.js` → `constants/bot2.js`. Hardcoded fleet usernames.
2. **Spec-local const** — `gitIntegrationPrivilege.spec.js` `{ username: 'test_no_git_priv', password: 'mstr123#' }`; `FolderManagement_Security.spec.js` in-spec `users.noPrivilegeUser`.
3. **Inline login** — `CI_ExportPrivilege.spec.js` `loginPage.login({username: 'NoExportPrivilege', password: ''})`.
4. **`customCredentials(suffix)`** — `constants/index.js` derives `${CLI username}${suffix}`. Does not match a separately typed `--ineligible-user`.

`LoginPage.login({ username, password })` is the login API. `libraryPage.switchUser(credentials)` logs out first if a session is already open — relevant because [What does local-green mean for the Tracer suite?](10-local-green-definition.md) is **one WDIO process** for both specs, so `[BCED-5250_05]` may start already logged in as the eligible CLI user.

Ticket 10’s “from constants (standing WDIO practice)” means “not CLI `Tester` / `params.credentials`” — it does not lock `constants/index.js`. [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md) already kept tracer literals out of `constants/library.js`. Bind-map schema **rejects** `username` / `password` / `token`. [What does automation_plan.md look like?](14-automation-plan-shape.md) names the ineligible username and lists `users.json` / user ids as **not** in that file.

No `id` is required to open item-info or assert hide; restore on `_01`–`_04` uses the eligible CLI user ([How does a Tracer TC restore a mutated description?](15-restore-after-mutation.md)). Jenkins `Tester` is the eligible user; there is no second-user job parameter.

### Round 1 (agreed)

Operator: **agree** (both recommended answers).

- **Q1 C** — Suite-local `users.js` next to `objects.js`, written by the `author` script from first-wins `--ineligible-user`. Privilege spec imports it and `libraryPage.switchUser({ username: ineligibleUser.username, password: '' })`. Eligible spec does not import this file. Not fleet `constants/`, not `testData/users.json`, not `objects.js`, not inline in the spec.
- **Q2 A** — Username only. No Library user id in authored WDIO, bind-map, or the Automation plan.

## Answer

The [[Automation ineligible user]] username is transcribed into suite-local `users.js` on the [[WDIO branch]], analog of `objects.js` for objects. Specs never read `--ineligible-user`, the run dir, fleet `constants/`, or `testData/users.json`. See [ADR 0035](../../../docs/adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).

**Skill-side (`inputs`).** Unchanged: first-wins `--ineligible-user` in `task.json` when the QA plan requires it ([What is the halt taxonomy and resume contract?](12-halt-taxonomy.md)). No extra run-dir receipt (do not write a `users.json` next to `bind_map.json` — that name is `testData/users.json` in WDIO). Username only; skill never looks up a Library user id.

**WDIO-side (`author`).** Additive to [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md): the deterministic script writes ConfigFile XML + `objects.js` **and**, when the approved Selected TCs table has at least one `User=ineligible` row, `tests/wdio/specs/regression/itemInfoDescription/users.js` from the persisted `--ineligible-user`. Then the implementer spawn writes spec bodies. Implementer does not type the username. `users.js` is committed on the WDIO branch. Re-author overwrites it in place from `task.json`. Tracer always has `[BCED-5250_05]`, so the proving run always writes this file. Later feature with no ineligible row: skip `users.js` and skip the privilege spec; a typed name may sit unused.

```js
export const ineligibleUser = { username: '<from --ineligible-user>' };
```

No `password` key. No `id`. No eligible-user export (CLI `--params.credentials.username` / Jenkins `Tester`).

**Privilege spec.** `ItemInfo_Description_Privilege.spec.js` imports `./users.js` **and** `./objects.js`. At the start of the spec (before `_05`), because local-green is **one WDIO process** ([What does local-green mean for the Tracer suite?](10-local-green-definition.md)):

```js
await libraryPage.switchUser({ username: ineligibleUser.username, password: '' });
```

`switchUser` logs out first if the eligible spec left a session. Empty password at the call site only — never stored. Eligible spec does not import `users.js`; it logs in as `browsers.params.credentials`.

**Not:** `constants/index.js` / `constants/itemInfoDescription.js` / `constants/library.js`; `testData/users.json`; `ineligibleUser` on `objects.js`; inline `login({ username: '…' })` in the spec; `customCredentials(suffix)`; a second Jenkins user parameter; a Library user id.

Ticket 10’s “from constants” means “not CLI `Tester`.” This ticket is the home.

Standing for later features: when Selected TCs include `User=ineligible`, the `author` script writes suite-local `users.js` and the privilege spec `switchUser`s from it.

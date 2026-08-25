# Ineligible username is transcribed into suite-local users.js

qa-wdio-author takes the [[Automation ineligible user]] from `--ineligible-user` at `inputs`. `author` transcribes the username into suite-local `users.js` on the [[WDIO branch]]. The privilege spec imports it and `switchUser`s; it does not read the run dir, fleet `constants/`, or `testData/users.json`. Eligible [[Automation user]] stays CLI `Tester` / `--params.credentials.username`. Username only — no Library user id, no password in the module. See [Where does the privilege spec get the ineligible Automation user?](../../.scratch/qa-wdio-author/issues/16-ineligible-user-in-authored-wdio.md).

## Considered Options

- Fleet `constants/` (`index.js` / a new feature constants file) — rejected: those hold shared fleet accounts (`NoExportPrivilege`, `snapshot_nvh`). The proving-run user is typed per run, not a WDIO default. [ADR 0033](0033-bind-map-is-transcribed-into-authored-wdio.md) already kept tracer literals out of `constants/`.
- `testData/users.json` — rejected: `{ id, name }` for share/search APIs. Specs do not log in from this file.
- Export `ineligibleUser` from `objects.js` — rejected: that module is bind-map transcription; bind-map schema rejects `username`.
- Inline / spec-local const in the privilege spec — rejected: the implementer must not type the operator username (same rule as GUIDs); re-author would be a spawn rewrite.
- `customCredentials(suffix)` — rejected: derives from the CLI eligible username; does not match a separately typed `--ineligible-user`.
- Suite-local `users.js` written by the `author` script from first-wins `--ineligible-user` — accepted.

## Consequences

- Privilege spec logs in with `libraryPage.switchUser({ username: ineligibleUser.username, password: '' })` because one WDIO process may still be the eligible user. Empty password at the call site; never in `users.js` or run-dir artifacts.
- If Selected TCs have no `User=ineligible` row, do not write `users.js` or a privilege spec. The typed name may sit unused in `task.json`.
- Jenkins has no second-user parameter. Do not add one.

# Spec-source fixtures

`7989aecb/` mirrors `evidence/_spec/<sha8>/` for web-dossier commit
`7989aecb4670f49ea5afc42c7b54cf20c2dbc9d4` (branch `m2021`), read from the working tree at that
commit on 2026-11-18. Files are trimmed to the parts the resolver tests need; line numbers inside a
trimmed file are the fixture's own.

Spec files are stored as `*.spec.js.txt` so vitest does not collect them; the loader drops `.txt`.

Sanitized: real passwords are `***`; personal accounts are removed. `TC99679_03` in
`ReportEditor_UICheck_authoring_dnd.spec.js` is a synthetic block (a constant that the module does
not export), added to test the unresolved path.

`m2021-customapp/` (F1, 2026-11-20) holds the custom-app shapes read from web-dossier branch `m2021`
with `git show m2021:<path>`: `BasePage.openCustomAppById` (the `new URL('app/config/' + id, …)`
concatenation), `CustomApp_perBuild.spec.js` (ids as members of a spec-level `config` object),
`CustomAppShowToolBar.spec.js` / `CustomApp_Others.spec.js` (ids returned by `createCustomApp`),
`constants/customApp/info.js` and `customAppBody.js` (`getCustomAppBody`). Trimmed to the parts
the tests need, same sanitizing rules: passwords `***`, the default e-mail address replaced.
`TC82385_99` in `CustomApp_perBuild.spec.js` is synthetic (an id computed at runtime).
`CustomApp_PPT_AddsIn.spec.js` (F1h decision 2) is TC89557_01 from commit `bfcf6335` (a body changed by literal
assignments before its create call), trimmed; its `LibraryAsHomeCustomAppObj` in `info.js` uses `version: 'v1'` (the
real one is `v4`, which the trimmed `customAppBody.js` lacks). `TC89557_91`–`_95` in it are synthetic refusals.

`m2021-library/` (F1h, 2026-11-21) holds library shapes from web-dossier `m2021` at commit `7a3df0ed`, copied
from a live run's saved `evidence/_spec/7a3df0ed/`: `MainPage.spec.js` (TC23913, login with
`{ ...customCredentials('_home') }.credentials`), `Reset.spec.js` (TC84221, an it block that runs a local
function through `runWithCleanState(state, runTC84221)`) and `constants/index.js` (`customCredentials`).
Trimmed, passwords `***`. Synthetic: `TC23913_98` (an inline body passed to a wrapper),
`Synthetic_credentials.spec.js` (a given password; a helper with two returns), `branchyCredentials` and
`Synthetic_libraryHome.spec.js` (F1h decision 3: Library home open paths that do and do not apply).

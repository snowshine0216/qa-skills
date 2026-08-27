# Proving-run blockers (BCED-5250 Tracer)

Live facts from the CI-green proving run. Check them at the stage that hits them.
Skill already does the trigger and buffer parts marked **skill**.

## `ci_job` / `ci_run`

### ExtraArgs Binding

`libraryTest/Jenkinsfile_web.groovy` reads bare `ExtraArgs`, not `params.ExtraArgs`.
`buildWithParameters` with a subset omits unspecified empty defaults from the build Binding.

- Trigger POST includes `ExtraArgs: ""` (**skill**).
- Trigger does not pass `ConfigFile` or `tcList`.

### Jenkinsfile `properties {}` resets stored ConfigFile

After the pipeline starts, the leaf's stored `ConfigFile` reverts to the Jenkinsfile
default (`CustomApp.config.xml`).

- `ci_job` must-match and the first POST need stored `ConfigFile=ItemInfo_Description.config.xml` **at trigger time**.
- Identity is this build's ParametersAction, not the job after the run.
- After CI-red, restore stored ConfigFile (and confirm ExtraArgs still posts) before a new POST. Skill still does not pass ConfigFile.

### Live `job --job` JSON omits `definition.scriptPath`

`jenkins.mjs` fills `scriptPath` from the first `<scriptPath>` in `config.xml`.
Must-match uses that filled value.

## `local_run`

### WDIO stdout exceeds Node's 1MB `maxBuffer`

`runWdio` uses `maxBuffer: 64 * 1024 * 1024`. Keep that buffer.

### Cwd and roots

Cwd is the skill worktree `tests/wdio`. From a Grok/Codex/Claude managed clone, set
`QA_SKILLS_MAIN_ROOT` to the primary Documents checkout (`MAIN_ROOT_MANAGED_CHECKOUT`
otherwise). `QA_WDIO_WORKTREE` is the WDIO dest.

## `author` (Library surfaces)

### Folder item-info Add/Edit is in the More overflow

Folder `_03`/`_04` open More (`.icon-group_options`) and click
`[data-feature-id="library-item-info-edit-description"]` in
`.mstrd-ExtraButtonsDropdown-popover` when the inline control is hidden.
Home `_01`/`_02` still use the inline InfoWindow getter.

### Folder tree only scrolls down

After `_03` opens Dossiers, Shared Reports sits above the viewport. Isolated
`--tcList=_04` can pass while `_03` then `_04` fail. If the leaf folder is already
displayed, click only the leaf; else `scrollElement(tree, 0)` then walk the path.

### Privilege skip (operator override only)

If the operator excluded no-privilege, `_05` is a documented no-op
(`since().expect(true).toBe(true)`), no `switchUser`, no `users.js`. XML still lists
`_05` because local-green requires five `👉✅`. Default implementer-task still writes
the real privilege spec.

### Bind-map uses object ids

Bind-map ids are object ids, not Library shortcut ids.

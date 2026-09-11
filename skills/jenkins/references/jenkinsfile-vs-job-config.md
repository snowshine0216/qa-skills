# Jenkinsfile vs job config

**pipeline-owned** belongs in the Jenkinsfile. **job-owned** lives on the Jenkins job. Classify every name before you edit.

## pipeline-owned

Keep these in the Jenkinsfile:

- `agent` / `label`, `tools`
- stages, checkout, test command *shape*
- Reading job params (`params.Email`, `$Owner`, `$ConfigFile`, …)
- Shared post: Allure, archive, `cleanWs`
- Env-locked facts on a dedicated adapter Jenkinsfile (`testUrl` and credential id in `libraryTest/Jenkinsfile_web_54nav.groovy` — not a `parameters {}` entry)
- Runtime-only parent-forwarded inputs (`MSTR_PLATFORM_VERSION`)

Read `params.Email` / `$Owner` in stages and post. That is pipeline-owned *use*.

## job-owned

Declare these on the Jenkins job. Do **not add** them to a shared Jenkinsfile's Declarative `parameters {}`:

| Kind | Examples | Why |
|---|---|---|
| Job identity | Email, Owner, Team | Shared file must not stamp one person onto every consumer |
| Per-job test selection | ConfigFile, ExtraArgs | LibraryHome rule already |
| Job policy | triggers, `buildDiscarder`, `disableConcurrentBuilds`, quiet period | Declarative `options {}` / `triggers {}` overwrite the job |

Secrets live in Credentials Store. Bind them. Do not add password string defaults in the Jenkinsfile or as plaintext job parameters.

Env-locked URL and credential id on a dedicated adapter (`libraryTest/Jenkinsfile_web_54nav.groovy`) are pipeline-owned as adapter arguments. Leave existing `TestURL`, `envID`, `Password`, `webServerPassword`, and `DBUrl` declarations on the shared `libraryTest/Jenkinsfile_web.groovy` until a dedicated migration of **every** consumer.

## DeclarativeJobPropertyTrackerAction

Names listed in Declarative `parameters {}` are tracked. Next run overwrites those job defaults from the Jenkinsfile. Names in the tracker but missing from the Jenkinsfile are deleted from the job. Names on the job and absent from both the Jenkinsfile **and** the tracker are preserved.

Declarative has `parameters {}`, `options {}`, and `triggers {}`. It has no `properties {}` directive. Scripted `properties()` replaces **all** job properties — do not use it to set one job-owned name.

## Moving a name to job-owned

This file classifies names. Email and Owner on libraryTest already moved. Do not strip any other name from a shared Jenkinsfile as a drive-by.

A new move is a dedicated migration. Fail closed: if any step fails, leave the Jenkinsfile unchanged.

1. List consumers with Script Console `Jenkins.instance.getAllItems(WorkflowJob)` filtered by `definition.scriptPath`. `jenkins.mjs jobs` does not return `scriptPath` and misses folder jobs. Abort if the list is empty.
2. Refuse if any matching job is building or queued. Re-check immediately before the Jenkinsfile change.
3. Confirm each job already has the `ParameterDefinition`. Preserve current defaults. Do not regenerate jobs. Do not call scripted `properties()`.
4. Remove the name from `DeclarativeJobPropertyTrackerAction` on **every** listed job via `jenkins.mjs … groovy` (not curl). Treat HTTP 200 with a stacktrace as failure. Require a `SUMMARY` line with `remainingTrackerOwned=0`. Abort if any edit fails.
5. Only then remove the name from the Jenkinsfile.

On `web_dossier_ci` (`tec-l-1081462.labs.microstrategy.com:8080`), libraryTest jobs keep Email and Owner as job parameters. `libraryTest/Jenkinsfile_web.groovy` is shared; identity cannot live there. Leave that file's remaining `parameters {}` in place.

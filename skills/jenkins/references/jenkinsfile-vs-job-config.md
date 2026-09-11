# Jenkinsfile vs job config

**pipeline-owned** belongs in the Jenkinsfile. **job-owned** lives on the Jenkins job. Classify every name before you edit.

## pipeline-owned

Keep these in the Jenkinsfile:

- `agent` / `label`, `tools`
- stages, checkout, test command *shape*
- Reading job params (`params.Email`, `$Owner`, `$ConfigFile`, …)
- Shared post: Allure, archive, `cleanWs`
- Env-locked facts on a dedicated adapter Jenkinsfile (54nav URL, credential id in `libraryTest/Jenkinsfile_web_54nav.groovy`)
- Runtime-only parent-forwarded inputs (`MSTR_PLATFORM_VERSION`)

Read `params.Email` / `$Owner` in stages and post. That is pipeline-owned *use*. Keep those names off Declarative `parameters {}` — a `parameters {}` entry makes Jenkins take ownership and overwrite or delete the job value on the next run.

## job-owned

Declare Email, Owner, Team, ConfigFile, ExtraArgs, TestURL, envID, passwords, triggers, buildDiscarder, disableConcurrentBuilds, and quiet period on the Jenkins job. Keep those names off Declarative `parameters {}` and `properties {}` — listing a job-owned name there makes Jenkins take ownership and overwrite or delete the job value on the next run.

| Kind | Examples | Why |
|---|---|---|
| Job identity | Email, Owner, Team | Shared file must not stamp one person onto every consumer |
| Per-job test selection | ConfigFile, ExtraArgs | LibraryHome rule already |
| Per-job env/secrets | TestURL, envID, passwords | Credentials store + job defaults |
| Job policy | triggers, buildDiscarder, disableConcurrentBuilds, quiet period | properties/parameters overwrite the job |

Env-locked TestURL and credential id on a dedicated adapter (`libraryTest/Jenkinsfile_web_54nav.groovy`) are pipeline-owned. The same names on a shared Jenkinsfile are job-owned.

## DeclarativeJobPropertyTrackerAction

Names listed in Declarative `parameters {}` are tracked on `DeclarativeJobPropertyTrackerAction`. Next run overwrites those job defaults from the Jenkinsfile. Names in the tracker but missing from the Jenkinsfile are deleted from the job. Names on the job and absent from both the Jenkinsfile and the tracker are preserved (external / job-owned).

The same tracker covers `properties {}` / `options {}` / `triggers {}` for job-owned policy.

## Moving a name to job-owned

Keep the existing job; edit parameters and `DeclarativeJobPropertyTrackerAction` in place. Do not regenerate jobs.

On `web_dossier_ci` (`tec-l-1081462.labs.microstrategy.com:8080`), libraryTest jobs keep Email and Owner as job parameters. `libraryTest/Jenkinsfile_web.groovy` is shared by many jobs; identity cannot live there.

When moving a name from Jenkinsfile to job-owned, remove it from `DeclarativeJobPropertyTrackerAction` in the same quiet window as the Jenkinsfile change. A Jenkinsfile-only change leaves the name in the tracker, and the next run deletes the job parameter.
